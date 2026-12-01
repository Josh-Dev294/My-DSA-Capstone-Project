import { openDatabase } from "../src/db/connection.js";
import { createSqliteRepository } from "../src/repositories/sqlite.js";
import { createEvent, addTicketTier, publishEvent } from "../src/services/eventService.js";
import { bookTickets } from "../src/services/bookingService.js";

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

  const attempts = await Promise.all(Array.from({ length: 50 }, async (_, index) => {
    try {
      const booking = await bookTickets(repository, `attendee-${index + 1}`, {
        eventId: event.id,
        tierId: tier.id,
        quantity: 1
      });
      return { success: true, booking };
    } catch (error) {
      return { success: false, error };
    }
  }));

  const successful = attempts.filter((attempt) => attempt.success).length;
  const soldOut = attempts.filter((attempt) => attempt.error?.code === "SOLD_OUT").length;
  const savedTier = await repository.getTier(tier.id);

  console.log(`Booking requests: ${attempts.length}`);
  console.log(`Bookings accepted: ${successful}`);
  console.log(`Rejected as SOLD_OUT: ${soldOut}`);
  console.log(`Seats recorded as sold: ${savedTier.sold} of ${savedTier.capacity}`);
} finally {
  database.close();
}
