import test from "node:test";
import assert from "node:assert/strict";
import { openDatabase } from "../src/db/connection.js";
import { createSqliteRepository } from "../src/repositories/sqlite.js";
import { bookTickets } from "../src/services/bookingService.js";
import {
  addTicketTier,
  createEvent,
  publishEvent
} from "../src/services/eventService.js";

test("50 simultaneous attempts for the last seat allow exactly one booking", async () => {
  const database = openDatabase(":memory:");
  const repository = createSqliteRepository(database);

  try {
    const event = await createEvent(repository, "oversell-organizer", {
      title: "Last Seat Concert",
      city: "Lagos",
      venue: "Main Hall",
      date: "2027-08-01T18:00:00.000Z"
    });
    const tier = await addTicketTier(repository, "oversell-organizer", event.id, {
      name: "Last Seat",
      priceCents: 1000,
      capacity: 1
    });
    await publishEvent(repository, "oversell-organizer", event.id);

    const outcomes = await Promise.all(Array.from({ length: 50 }, async (_, index) => {
      try {
        await bookTickets(repository, `attendee-${index + 1}`, {
          eventId: event.id,
          tierId: tier.id,
          quantity: 1
        });
        return "success";
      } catch (error) {
        if (error.code === "SOLD_OUT") return "SOLD_OUT";
        throw error;
      }
    }));

    assert.equal(outcomes.filter((outcome) => outcome === "success").length, 1);
    assert.equal(outcomes.filter((outcome) => outcome === "SOLD_OUT").length, 49);
    assert.equal((await repository.getTier(tier.id)).sold, 1);
  } finally {
    database.close();
  }
});
