import test from "node:test";
import assert from "node:assert/strict";
import { openDatabase } from "../src/db/connection.js";
import { createSqliteRepository } from "../src/repositories/sqlite.js";
import { createMemoryRepository } from "../src/repositories/memory.js";
import { signTicketToken, verifyTicketToken } from "../src/lib/ticketToken.js";
import { createRateLimiter } from "../src/lib/rateLimit.js";
import { checkInTicket } from "../src/services/checkinService.js";

const SECRET = "build-9-ticket-secret";

async function createPaidFixture(repository) {
  await repository.createEvent({
    id: "event-1",
    organizerId: "organizer-1",
    title: "Check-in Show",
    city: "Lagos",
    venue: "Main Hall",
    date: "2027-05-01T18:00:00.000Z",
    status: "published"
  });
  await repository.createTier({
    id: "tier-1",
    eventId: "event-1",
    name: "General",
    priceCents: 5000,
    capacity: 2,
    sold: 1
  });
  await repository.createBooking({
    id: "booking-1",
    reference: "TICKET123",
    eventId: "event-1",
    tierId: "tier-1",
    attendeeId: "attendee-1",
    quantity: 1,
    totalCents: 5000,
    status: "paid"
  });
  return "TICKET123";
}

test("ticket token contains only reference and issued-at and rejects forgery", () => {
  const code = signTicketToken({
    reference: "TICKET123",
    iat: 123456,
    name: "Private Name",
    email: "private@example.com"
  }, SECRET);
  const payload = verifyTicketToken(code, SECRET);
  assert.deepEqual(payload, { reference: "TICKET123", iat: 123456 });
  assert.equal(code.includes("Private"), false);
  assert.equal(code.includes("private@"), false);
  assert.throws(
    () => verifyTicketToken(`${code.slice(0, -1)}A`, SECRET),
    { code: "INVALID" }
  );
});

test("check-in rejects forged, cancelled, wrong-role and wrong-event tickets", async () => {
  const repository = createMemoryRepository();
  await createPaidFixture(repository);
  await assert.rejects(
    () => checkInTicket(
      repository,
      { sub: "staff-1", role: "staff" },
      { code: "forged.code.value", eventId: "event-1" },
      SECRET
    ),
    { code: "INVALID" }
  );
  await assert.rejects(
    () => checkInTicket(
      repository,
      { sub: "attendee-1", role: "attendee" },
      { code: signTicketToken({ reference: "TICKET123", iat: 123 }, SECRET), eventId: "event-1" },
      SECRET
    ),
    { code: "FORBIDDEN" }
  );

  const booking = await repository.getBookingByReference("TICKET123");
  booking.status = "cancelled";
  await repository.saveBooking(booking);
  await assert.rejects(
    () => checkInTicket(
      repository,
      { sub: "staff-1", role: "staff" },
      { code: signTicketToken({ reference: "TICKET123", iat: 123 }, SECRET), eventId: "event-1" },
      SECRET
    ),
    { code: "INVALID_TRANSITION" }
  );
});

test("duplicate and simultaneous check-ins admit exactly once", async () => {
  await assertCheckinRepositories(createMemoryRepository(), "memory");

  const database = openDatabase(":memory:");
  try {
    await assertCheckinRepositories(createSqliteRepository(database), "sqlite");
  } finally {
    database.close();
  }
});

async function assertCheckinRepositories(repository, name) {
  await createPaidFixture(repository);
  const code = signTicketToken({ reference: "TICKET123", iat: 123 }, SECRET);
  const details = { code, eventId: "event-1" };
  const staff = { sub: "staff-1", role: "staff" };

  const outcomes = await Promise.allSettled([
    checkInTicket(repository, staff, details, SECRET, new Date("2027-05-01T16:00:00.000Z")),
    checkInTicket(repository, staff, details, SECRET, new Date("2027-05-01T16:00:01.000Z"))
  ]);
  assert.equal(outcomes.filter((result) => result.status === "fulfilled").length, 1, name);
  assert.equal(outcomes.filter((result) => result.status === "rejected").length, 1, name);

  let duplicate;
  try {
    await checkInTicket(repository, staff, details, SECRET, new Date("2027-05-01T16:00:02.000Z"));
  } catch (error) {
    duplicate = error;
  }
  assert.ok(duplicate, name);
  assert.equal(duplicate.code, "DUPLICATE_SCAN", name);
  assert.equal(typeof duplicate.firstUsedAt, "number", name);

  await assert.rejects(
    () => checkInTicket(
      repository,
      staff,
      { code, eventId: "event-2" },
      SECRET
    ),
    { code: "NOT_FOUND" }
  );
}

test("rate limiter limits repeated attempts per key", () => {
  const limiter = createRateLimiter({ limit: 2, windowMs: 60_000 });
  assert.equal(limiter.consume("127.0.0.1"), true);
  assert.equal(limiter.consume("127.0.0.1"), true);
  assert.equal(limiter.consume("127.0.0.1"), false);
  assert.equal(limiter.consume("127.0.0.2"), true);
});
