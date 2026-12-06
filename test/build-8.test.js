import test from "node:test";
import assert from "node:assert/strict";
import { createClock } from "../src/lib/clock.js";
import { calculateRefund } from "../src/domain/refundPolicy.js";
import { createMemoryRepository } from "../src/repositories/memory.js";
import { openDatabase } from "../src/db/connection.js";
import { createSqliteRepository } from "../src/repositories/sqlite.js";
import { createMockPaymentGateway } from "../src/lib/mockPaymentGateway.js";
import {
  bookTickets,
  cancelBooking,
  payForBooking
} from "../src/services/bookingService.js";
import {
  acceptWaitlistOffer,
  joinWaitlist
} from "../src/services/waitlistService.js";
import { WAITLIST_OFFER_DURATION_MS } from "../src/services/seatService.js";
import { runMaintenance } from "../src/jobs/maintenance.js";
import { createApp } from "../src/http/app.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const HOLD_MS = 10 * 60 * 1000;

async function createFixture(repository, clock, capacity = 1) {
  const startsAt = new Date(clock.now().getTime() + 10 * DAY_MS).toISOString();
  await repository.createEvent({
    id: "event-1",
    organizerId: "organizer-1",
    title: "Test event",
    city: "Lagos",
    venue: "Test venue",
    date: startsAt,
    status: "published"
  });
  await repository.createTier({
    id: "tier-1",
    eventId: "event-1",
    name: "General",
    priceCents: 101,
    capacity,
    sold: 0
  });
  return { eventId: "event-1", tierId: "tier-1" };
}

async function withRepositories(action) {
  const database = openDatabase(":memory:");
  try {
    await action(createMemoryRepository(), "memory");
    await action(createSqliteRepository(database), "sqlite");
  } finally {
    database.close();
  }
}

test("controllable clock can be set and advanced without mutating returned dates", () => {
  const clock = createClock("2026-01-01T00:00:00.000Z");
  const first = clock.now();
  clock.advance(1500);
  assert.equal(first.toISOString(), "2026-01-01T00:00:00.000Z");
  assert.equal(clock.now().toISOString(), "2026-01-01T00:00:01.500Z");
  clock.set("2026-02-01T00:00:00.000Z");
  assert.equal(clock.now().toISOString(), "2026-02-01T00:00:00.000Z");
});

test("refund policy uses exact day boundaries and floors whole cents", () => {
  const now = new Date("2026-01-01T00:00:00.000Z");
  const quote = (days, hours = 0, amountCents = 101) => calculateRefund({
    amountCents,
    startsAt: new Date(now.getTime() + days * DAY_MS + hours * 60 * 60 * 1000),
    now
  });

  assert.equal(quote(7), 101);
  assert.equal(quote(6, 23), 50);
  assert.equal(quote(2), 50);
  assert.equal(quote(1, 23), 0);
  assert.equal(quote(2, 0, 100), 50);
});

test("refund policy rejects started events and invalid amounts or dates", () => {
  const now = new Date("2026-01-01T00:00:00.000Z");
  assert.throws(
    () => calculateRefund({ amountCents: 500, startsAt: now, now }),
    { code: "EVENT_STARTED" }
  );
  assert.throws(
    () => calculateRefund({ amountCents: 1.5, startsAt: now.getTime() + DAY_MS, now }),
    { code: "VALIDATION" }
  );
  assert.throws(
    () => calculateRefund({ amountCents: 500, startsAt: "invalid", now }),
    { code: "VALIDATION" }
  );
});

test("cancellation releases a paid booking once and offers the seat FIFO", async () => {
  await withRepositories(async (repository, name) => {
    const clock = createClock("2026-01-01T00:00:00.000Z");
    const gateway = createMockPaymentGateway();
    const { eventId, tierId } = await createFixture(repository, clock);
    const booking = await bookTickets(repository, "buyer", {
      eventId, tierId, quantity: 1
    }, { clock });
    await payForBooking(repository, gateway, "buyer", booking.reference, {}, clock);

    const first = await joinWaitlist(repository, "first", { eventId, tierId }, { clock });
    const second = await joinWaitlist(repository, "second", { eventId, tierId }, { clock });
    const third = await joinWaitlist(repository, "third", { eventId, tierId }, { clock });
    await assert.rejects(
      joinWaitlist(repository, "first", { eventId, tierId }, { clock }),
      { code: "ALREADY_ON_WAITLIST" }
    );

    const cancelled = await cancelBooking(
      repository, "buyer", booking.reference, gateway, clock
    );
    assert.equal(cancelled.status, "refunded", name);
    assert.equal(cancelled.refundCents, booking.totalCents, name);
    assert.equal((await repository.getTier(tierId)).sold, 1, name);
    assert.equal((await repository.getWaitlistEntry(first.id)).status, "offered", name);
    assert.equal((await repository.getWaitlistEntry(second.id)).status, "waiting", name);
    assert.equal((await repository.getWaitlistEntry(third.id)).status, "waiting", name);

    await assert.rejects(
      cancelBooking(repository, "buyer", booking.reference, gateway, clock),
      { code: "INVALID_TRANSITION" }
    );
    assert.equal((await repository.getTier(tierId)).sold, 1, name);

    clock.advance(WAITLIST_OFFER_DURATION_MS);
    await runMaintenance({ repository, clock });
    assert.equal((await repository.getWaitlistEntry(first.id)).status, "expired", name);
    assert.equal((await repository.getWaitlistEntry(second.id)).status, "offered", name);
    assert.equal((await repository.getWaitlistEntry(third.id)).status, "waiting", name);
    await assert.rejects(
      acceptWaitlistOffer(repository, "first", first.id, { clock }),
      { code: "OFFER_EXPIRED" }
    );

    const acceptedBooking = await acceptWaitlistOffer(repository, "second", second.id, { clock });
    assert.equal(acceptedBooking.status, "pending", name);
    assert.equal((await repository.getTier(tierId)).sold, 1, name);
  });
});

test("waitlists reject joining before sellout and pending holds expire only once", async () => {
  await withRepositories(async (repository, name) => {
    const clock = createClock("2026-01-01T00:00:00.000Z");
    const gateway = createMockPaymentGateway();
    const { eventId, tierId } = await createFixture(repository, clock, 2);
    await assert.rejects(joinWaitlist(repository, "waiter", { eventId, tierId }, { clock }), {
      code: "NOT_SOLD_OUT"
    });

    const pending = await bookTickets(repository, "pending-buyer", {
      eventId, tierId, quantity: 1
    }, { clock, holdDurationMs: 1000 });
    const paid = await bookTickets(repository, "paid-buyer", {
      eventId, tierId, quantity: 1
    }, { clock });
    await payForBooking(repository, gateway, "paid-buyer", paid.reference, {}, clock);
    clock.advance(1001);

    const result = await runMaintenance({ repository, clock, holdDurationMs: 1000 });
    assert.equal(result.expiredBookings, 1, name);
    assert.equal((await repository.getBookingByReference(pending.reference)).status, "cancelled", name);
    assert.equal((await repository.getBookingByReference(paid.reference)).status, "paid", name);
    assert.equal((await repository.getTier(tierId)).sold, 1, name);
    await assert.rejects(
      payForBooking(repository, gateway, "pending-buyer", pending.reference, {}, clock),
      { code: "BOOKING_EXPIRED" }
    );
    const secondRun = await runMaintenance({ repository, clock });
    assert.equal(secondRun.expiredBookings, 0, name);
    assert.equal((await repository.getTier(tierId)).sold, 1, name);
  });
});

test("waitlist API serves the FIFO offer and rejects an expired acceptance", async () => {
  const repository = createMemoryRepository();
  const clock = createClock("2026-01-01T00:00:00.000Z");
  const { eventId, tierId } = await createFixture(repository, clock);
  const server = createApp({ repository, clock });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });

  async function request(route, { method = "GET", token, body } = {}) {
    const headers = {};
    if (token) headers.authorization = `Bearer ${token}`;
    if (body !== undefined) headers["content-type"] = "application/json";
    const response = await fetch(`http://127.0.0.1:${server.address().port}${route}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    return { status: response.status, body: await response.json() };
  }

  async function createAttendee(email) {
    const response = await request("/api/auth/signup", {
      method: "POST",
      body: { email, password: "password123", role: "attendee" }
    });
    assert.equal(response.status, 201);
    return response.body.token;
  }

  try {
    const buyerToken = await createAttendee("buyer@example.com");
    const firstToken = await createAttendee("first@example.com");
    const secondToken = await createAttendee("second@example.com");

    const booking = await request("/api/bookings", {
      method: "POST",
      token: buyerToken,
      body: { eventId, tierId, quantity: 1 }
    });
    assert.equal(booking.status, 201);

    const firstJoin = await request("/api/waitlist", {
      method: "POST",
      token: firstToken,
      body: { eventId, tierId }
    });
    const secondJoin = await request("/api/waitlist", {
      method: "POST",
      token: secondToken,
      body: { eventId, tierId }
    });
    assert.equal(firstJoin.status, 201);
    assert.equal(secondJoin.status, 201);

    const cancelled = await request(`/api/bookings/${booking.body.reference}/cancel`, {
      method: "POST",
      token: buyerToken
    });
    assert.equal(cancelled.status, 200);

    const firstOffers = await request("/api/waitlist/offers", { token: firstToken });
    const secondOffers = await request("/api/waitlist/offers", { token: secondToken });
    assert.equal(firstOffers.body.length, 1);
    assert.equal(firstOffers.body[0].status, "offered");
    assert.ok(firstOffers.body[0].offerExpiresAt > clock.now().getTime());
    assert.equal(secondOffers.body.length, 0);

    clock.advance(WAITLIST_OFFER_DURATION_MS);
    const expiredFirstOffers = await request("/api/waitlist/offers", { token: firstToken });
    assert.equal(expiredFirstOffers.body.length, 0);
    const nextOffers = await request("/api/waitlist/offers", { token: secondToken });
    assert.equal(nextOffers.body.length, 1);

    const expiredAccept = await request(
      `/api/waitlist/${firstJoin.body.id}/accept`,
      { method: "POST", token: firstToken }
    );
    assert.equal(expiredAccept.status, 409);
    assert.equal(expiredAccept.body.error.code, "OFFER_EXPIRED");

    const accepted = await request(
      `/api/waitlist/${secondJoin.body.id}/accept`,
      { method: "POST", token: secondToken }
    );
    assert.equal(accepted.status, 201);
    assert.equal(accepted.body.status, "pending");
    assert.equal((await repository.getTier(tierId)).sold, 1);
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  }
});
