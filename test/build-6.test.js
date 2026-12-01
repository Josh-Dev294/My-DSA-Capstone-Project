import test from "node:test";
import assert from "node:assert/strict";
import {
  ApiError,
  createBooking,
  getEvent,
  listEvents,
  pay,
  resetMockData
} from "../public/js/api.js";
import { formatMoney } from "../public/js/ui.js";

test.beforeEach(() => {
  resetMockData();
});

test("mock event API filters and sorts events and returns copies", async () => {
  const events = await listEvents({
    q: "JAZZ",
    city: "lagos",
    maxPriceCents: 250000,
    sortBy: "price"
  });

  assert.equal(events.length, 1);
  assert.equal(events[0].id, "lagos-jazz-night");
  events[0].title = "Changed by caller";
  assert.equal((await getEvent("lagos-jazz-night")).title, "Lagos Jazz Night");
});

test("mock event API rejects invalid price and unknown sort with API-shaped errors", async () => {
  await assert.rejects(
    () => listEvents({ maxPriceCents: 1.5 }),
    (error) => error instanceof ApiError &&
      error.body.error.code === "VALIDATION" &&
      typeof error.body.error.message === "string"
  );
  await assert.rejects(
    () => listEvents({ sortBy: "rating" }),
    (error) => error instanceof ApiError && error.status === 400
  );
});

test("mock event API sorts same-day events by title and formats cents as naira", async () => {
  const allEvents = await listEvents({ sortBy: "date" });
  const lagosEvents = allEvents.filter((event) => event.city === "Lagos");
  assert.deepEqual(lagosEvents.map((event) => event.title), [
    "Lagos Jazz Night",
    "Lagos Tech Community Meetup"
  ]);
  assert.equal(formatMoney(250000), "₦2,500");
});

test("mock checkout enforces quantity and availability, and a declined payment can be retried", async () => {
  const soldOutEvent = await getEvent("ibadan-food-festival");
  await assert.rejects(
    () => createBooking({
      eventId: soldOutEvent.id,
      tierId: soldOutEvent.tiers[0].id,
      quantity: 1
    }),
    (error) => error instanceof ApiError && error.body.error.code === "SOLD_OUT"
  );

  const event = await getEvent("lagos-jazz-night");
  await assert.rejects(
    () => createBooking({
      eventId: event.id,
      tierId: event.tiers[0].id,
      quantity: 11
    }),
    (error) => error instanceof ApiError && error.body.error.code === "VALIDATION"
  );

  const booking = await createBooking({
    eventId: event.id,
    tierId: event.tiers[0].id,
    quantity: 2
  });
  assert.equal(booking.status, "pending");
  assert.equal(booking.totalCents, 500000);
  assert.ok(booking.holdExpiresAt > Date.now());

  await assert.rejects(
    () => pay(booking.reference, { simulateDecline: true }),
    (error) => error instanceof ApiError && error.body.error.code === "PAYMENT_DECLINED"
  );
  const paidBooking = await pay(booking.reference);
  assert.equal(paidBooking.status, "paid");
});
