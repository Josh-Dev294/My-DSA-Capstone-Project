import { openDatabase } from "../src/db/connection.js";
import { createSqliteRepository } from "../src/repositories/sqlite.js";

const database = openDatabase();
const repository = createSqliteRepository(database);

try {
  const eventId = "build-5-seed-event";
  const existingEvent = await repository.getEvent(eventId);
  if (existingEvent) {
    console.log("Seed data already exists; no changes made.");
  } else {
    await repository.createEvent({
      id: eventId,
      organizerId: "build-5-seed-organizer",
      title: "Summer Sounds",
      city: "Lagos",
      venue: "Freedom Park",
      date: "2027-07-10T18:00:00.000Z",
      status: "published"
    });
    await repository.createTier({
      id: "build-5-seed-general",
      eventId,
      name: "General",
      priceCents: 500000,
      capacity: 100,
      sold: 0
    });
    await repository.createTier({
      id: "build-5-seed-vip",
      eventId,
      name: "VIP",
      priceCents: 1000000,
      capacity: 20,
      sold: 0
    });
    console.log("Seed event and ticket tiers added.");
  }
} finally {
  database.close();
}
