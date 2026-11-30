import test from "node:test";
import assert from "node:assert/strict";
import {
  addTier,
  bookTickets,
  createEvent,
  createStore,
  joinWaitlist,
  listEventSummaries,
  publishEvent,
  unpublishEvent
} from "../src/domain/inventory.js";
import { filterEvents, searchEvents, sortEvents } from "../src/domain/eventSearch.js";
import { DomainError } from "../src/domain/errors.js";
import { mergeSort } from "../src/domain/sorting.js";

function createSummary({
  id,
  title,
  city = "Lagos",
  venue = "Main Hall",
  date = "2026-12-05T17:00:00.000Z",
  tiers = []
}) {
  return { id, title, city, venue, date, tiers };
}

function createPublishedEvent(store, details = {}) {
  const event = createEvent(store, {
    title: details.title ?? "Lagos Tech Meetup",
    city: details.city ?? "Lagos",
    venue: details.venue ?? "Main Hall",
    date: details.date ?? "2026-12-05T17:00:00.000Z"
  });
  const tier = addTier(store, event.id, {
    name: details.tierName ?? "General",
    priceCents: details.priceCents ?? 500000,
    capacity: details.capacity ?? 3
  });
  publishEvent(store, event.id);
  return { event, tier };
}

function assertDomainCode(action, code) {
  assert.throws(action, (error) => {
    assert.ok(error instanceof DomainError);
    assert.equal(error.code, code);
    return true;
  });
}

test("S02: event creation saves a draft with an id and hides it from the public list", () => {
  const store = createStore();
  const event = createEvent(store, {
    title: "Lagos Tech Meetup",
    city: "Lagos",
    venue: "Main Hall",
    date: "2026-12-05"
  });

  assert.equal(typeof event.id, "string");
  assert.ok(event.id.length > 0);
  assert.equal(event.status, "draft");
  assert.deepEqual(listEventSummaries(store), []);
  assert.equal(listEventSummaries(store, { publishedOnly: false })[0].id, event.id);
});

test("S02: missing title or city and an impossible date are rejected without saving", () => {
  for (const details of [
    { city: "Lagos", venue: "Hall", date: "2026-12-05" },
    { title: "Show", venue: "Hall", date: "2026-12-05" },
    { title: "Show", city: "Lagos", venue: "Hall", date: "2026-02-30" }
  ]) {
    const store = createStore();
    assertDomainCode(() => createEvent(store, details), "VALIDATION");
    assert.equal(store.events.size, 0);
  }
});

test("S03: a tier starts unsold with all capacity available", () => {
  const store = createStore();
  const event = createEvent(store, {
    title: "Show",
    city: "Lagos",
    venue: "Hall",
    date: "2026-12-05"
  });
  const tier = addTier(store, event.id, {
    name: "General",
    priceCents: 500000,
    capacity: 100
  });

  assert.equal(tier.sold, 0);
  assert.equal(tier.priceCents, 500000);
  assert.equal(tier.capacity, 100);
  assert.equal(listEventSummaries(store, { publishedOnly: false })[0].tiers[0].seatsLeft, 100);
});

test("S03: fractional prices and capacities below one are rejected", () => {
  const store = createStore();
  const event = createEvent(store, {
    title: "Show",
    city: "Lagos",
    venue: "Hall",
    date: "2026-12-05"
  });

  for (const details of [
    { name: "General", priceCents: 10.5, capacity: 1 },
    { name: "General", priceCents: 10, capacity: 0 }
  ]) {
    assertDomainCode(() => addTier(store, event.id, details), "VALIDATION");
  }
  assert.equal(store.tiers.size, 0);
});

test("S03: adding a tier to a missing event returns NOT_FOUND", () => {
  assertDomainCode(
    () => addTier(createStore(), "missing-event", { name: "General", priceCents: 100, capacity: 1 }),
    "NOT_FOUND"
  );
});

test("S04: publishing a tiered draft makes it appear in the public list", () => {
  const store = createStore();
  const { event } = createPublishedEvent(store);

  assert.equal(event.status, "published");
  assert.equal(listEventSummaries(store)[0].id, event.id);
});

test("S04: an event without tiers cannot be published", () => {
  const store = createStore();
  const event = createEvent(store, {
    title: "Show",
    city: "Lagos",
    venue: "Hall",
    date: "2026-12-05"
  });

  assertDomainCode(() => publishEvent(store, event.id), "INVALID_STATE");
  assert.equal(event.status, "draft");
  assert.deepEqual(listEventSummaries(store), []);
});

test("S04: unpublishing hides an event and preserves its tiers and bookings", () => {
  const store = createStore();
  const { event, tier } = createPublishedEvent(store);
  const booking = bookTickets(store, {
    eventId: event.id,
    tierId: tier.id,
    attendeeName: "Ada",
    quantity: 1
  });

  assert.equal(unpublishEvent(store, event.id).status, "draft");
  assert.deepEqual(listEventSummaries(store), []);
  assert.deepEqual(listEventSummaries(store, { publishedOnly: false })[0], {
    ...event,
    tiers: [{
      id: tier.id,
      name: tier.name,
      priceCents: tier.priceCents,
      capacity: tier.capacity,
      sold: 1,
      seatsLeft: tier.capacity - 1
    }]
  });
  assert.equal(store.bookingsByReference.get(booking.reference).status, "pending");

  publishEvent(store, event.id);
  assert.equal(listEventSummaries(store)[0].id, event.id);
});

test("S04: publishing or unpublishing a missing event returns NOT_FOUND", () => {
  const store = createStore();
  assertDomainCode(() => publishEvent(store, "missing-event"), "NOT_FOUND");
  assertDomainCode(() => unpublishEvent(store, "missing-event"), "NOT_FOUND");
});

test("S05: a case-insensitive query matches event titles", () => {
  const summaries = [
    createSummary({ id: "1", title: "Lagos Tech Meetup" }),
    createSummary({ id: "2", title: "Abuja Jazz Night", city: "Abuja" })
  ];

  assert.deepEqual(filterEvents(summaries, { q: "JAZZ" }), [summaries[1]]);
});

test("S05: city filtering ignores capitalization but otherwise matches exactly", () => {
  const summaries = [
    createSummary({ id: "1", title: "Lagos One", city: "Lagos" }),
    createSummary({ id: "2", title: "Lagos Island", city: "Lagos Island" }),
    createSummary({ id: "3", title: "Abuja", city: "Abuja" })
  ];

  assert.deepEqual(filterEvents(summaries, { city: "lagos" }), [summaries[0]]);
});

test("S05: maximum price uses the cheapest tier, sorts cheapest first, and excludes no-tier events", () => {
  const summaries = [
    createSummary({
      id: "1",
      title: "Mid",
      tiers: [{ priceCents: 4000, capacity: 10, sold: 0 }]
    }),
    createSummary({
      id: "2",
      title: "Cheap",
      tiers: [{ priceCents: 3000, capacity: 10, sold: 0 }, { priceCents: 1000, capacity: 10, sold: 0 }]
    }),
    createSummary({ id: "3", title: "Free seats?", tiers: [] }),
    createSummary({
      id: "4",
      title: "Over",
      tiers: [{ priceCents: 5001, capacity: 10, sold: 0 }]
    })
  ];

  assert.deepEqual(searchEvents(summaries, { maxPriceCents: 5000 }, "price"), [
    summaries[1],
    summaries[0]
  ]);
});

test("S05: price and availability sorts put empty-price events last and break ties by title then id", () => {
  const summaries = [
    createSummary({
      id: "b",
      title: "Same",
      tiers: [{ priceCents: 100, capacity: 9, sold: 1 }]
    }),
    createSummary({
      id: "a",
      title: "Same",
      tiers: [{ priceCents: 100, capacity: 7, sold: 0 }]
    }),
    createSummary({
      id: "c",
      title: "Alpha",
      tiers: [{ priceCents: 100, capacity: 8, sold: 1 }]
    }),
    createSummary({ id: "d", title: "No price", tiers: [] })
  ];

  assert.deepEqual(sortEvents(summaries, "price"), [
    summaries[2],
    summaries[1],
    summaries[0],
    summaries[3]
  ]);
  assert.deepEqual(sortEvents(summaries, "availability"), [
    summaries[0],
    summaries[2],
    summaries[1],
    summaries[3]
  ]);
});

test("S05: date sorting puts earlier dates first and same-day events in title order", () => {
  const summaries = [
    createSummary({ id: "3", title: "Zulu", date: "2026-12-05T09:00:00.000Z" }),
    createSummary({ id: "1", title: "Earlier day", date: "2026-12-04T22:00:00.000Z" }),
    createSummary({ id: "2", title: "Alpha", date: "2026-12-05T19:00:00.000Z" })
  ];

  assert.deepEqual(sortEvents(summaries, "date"), [
    summaries[1],
    summaries[2],
    summaries[0]
  ]);
});

test("S05: a date-only upper bound includes events throughout that day", () => {
  const event = createSummary({ id: "1", title: "Evening event" });
  const nextDay = createSummary({
    id: "2",
    title: "Next day",
    date: "2026-12-06T00:00:00.000Z"
  });

  assert.deepEqual(filterEvents([event, nextDay], { to: "2026-12-05" }), [event]);
});

test("S05: bad dates, fractional prices, and unknown sorts return VALIDATION", () => {
  assertDomainCode(() => filterEvents([], { from: "not-a-date" }), "VALIDATION");
  assertDomainCode(() => filterEvents([], { maxPriceCents: 1.5 }), "VALIDATION");
  assertDomainCode(() => sortEvents([], "rating"), "VALIDATION");
});

test("S05: filtering and sorting return new lists without changing the source", () => {
  const summaries = [
    createSummary({ id: "2", title: "Zulu" }),
    createSummary({ id: "1", title: "Alpha" })
  ];
  const original = summaries.slice();

  const filtered = filterEvents(summaries, { city: "lagos" });
  const sorted = sortEvents(summaries, "date");
  assert.notStrictEqual(filtered, summaries);
  assert.notStrictEqual(sorted, summaries);
  assert.deepEqual(summaries, original);
});

test("S05: an empty event list stays empty through filtering, sorting, and searching", () => {
  assert.deepEqual(filterEvents([], { q: "anything" }), []);
  assert.deepEqual(sortEvents([], "price"), []);
  assert.deepEqual(searchEvents([], {}, "availability"), []);
});

test("S05: q searches the venue as well as the title", () => {
  const event = createSummary({ id: "1", title: "Evening show", venue: "Jazz Pavilion" });
  assert.deepEqual(filterEvents([event], { q: "JAZZ" }), [event]);
});

test("S05: onlyAvailable removes events whose tiers have no seats left", () => {
  const available = createSummary({
    id: "1",
    title: "Available",
    tiers: [{ priceCents: 10, capacity: 3, sold: 2 }]
  });
  const soldOut = createSummary({
    id: "2",
    title: "Sold out",
    tiers: [{ priceCents: 10, capacity: 3, sold: 3 }]
  });

  assert.deepEqual(filterEvents([available, soldOut], { onlyAvailable: true }), [available]);
});

test("S06: booking two seats is pending, uses whole cents, and leaves one seat", () => {
  const store = createStore();
  const { event, tier } = createPublishedEvent(store);
  const booking = bookTickets(store, {
    eventId: event.id,
    tierId: tier.id,
    attendeeName: "Ada",
    quantity: 2
  });

  assert.equal(booking.status, "pending");
  assert.equal(booking.quantity, 2);
  assert.equal(booking.totalCents, 1000000);
  assert.equal(Number.isSafeInteger(booking.totalCents), true);
  assert.equal(listEventSummaries(store)[0].tiers[0].seatsLeft, 1);
});

test("S06: asking for more seats than remain returns SOLD_OUT without changing inventory", () => {
  const store = createStore();
  const { event, tier } = createPublishedEvent(store, { capacity: 1 });
  const before = tier.sold;

  assertDomainCode(() => bookTickets(store, {
    eventId: event.id,
    tierId: tier.id,
    attendeeName: "Ada",
    quantity: 2
  }), "SOLD_OUT");
  assert.equal(tier.sold, before);
  assert.equal(store.bookingsByReference.size, 0);
});

test("S06: zero, negative, fractional, and over-ten quantities return VALIDATION", () => {
  const store = createStore();
  const { event, tier } = createPublishedEvent(store, { capacity: 20 });

  for (const quantity of [0, -1, 1.5, 11]) {
    assertDomainCode(() => bookTickets(store, {
      eventId: event.id,
      tierId: tier.id,
      attendeeName: "Ada",
      quantity
    }), "VALIDATION");
  }
  assert.equal(tier.sold, 0);
});

test("mergeSort is stable for equal values and returns a fresh, non-mutating array", () => {
  const items = [
    { key: 2, original: "first" },
    { key: 1, original: "middle" },
    { key: 2, original: "last" }
  ];
  const original = items.slice();
  const sorted = mergeSort(items, (left, right) => left.key - right.key);

  assert.notStrictEqual(sorted, items);
  assert.deepEqual(sorted.map((item) => item.original), ["middle", "first", "last"]);
  assert.deepEqual(items, original);
});

test("mergeSort rejects an invalid comparator with VALIDATION", () => {
  assertDomainCode(() => mergeSort([], null), "VALIDATION");
});

test("waitlists reject joining while seats remain with NOT_SOLD_OUT", () => {
  const store = createStore();
  const { event, tier } = createPublishedEvent(store);

  assertDomainCode(() => joinWaitlist(store, {
    eventId: event.id,
    tierId: tier.id,
    attendeeName: "Ada"
  }), "NOT_SOLD_OUT");
});
