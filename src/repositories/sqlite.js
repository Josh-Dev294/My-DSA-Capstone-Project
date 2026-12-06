import { DomainError } from "../domain/errors.js";

function mapEvent(row) {
  if (!row) return undefined;
  return {
    id: row.id,
    organizerId: row.organizer_id,
    title: row.title,
    city: row.city,
    venue: row.venue,
    date: row.date,
    status: row.status
  };
}

function mapTier(row) {
  if (!row) return undefined;
  return {
    id: row.id,
    eventId: row.event_id,
    name: row.name,
    priceCents: row.price_cents,
    capacity: row.capacity,
    sold: row.sold
  };
}

function mapBooking(row) {
  if (!row) return undefined;
  return {
    id: row.id,
    reference: row.reference,
    eventId: row.event_id,
    tierId: row.tier_id,
    attendeeId: row.attendee_id,
    quantity: row.quantity,
    totalCents: row.total_cents,
    status: row.status
  };
}

function ensureUser(database, userId, role) {
  database.prepare(`
    INSERT INTO users (id, role)
    VALUES (?, ?)
    ON CONFLICT (id) DO NOTHING
  `).run(userId, role);
}

export function createSqliteRepository(database) {
  if (!database || typeof database.prepare !== "function") {
    throw new DomainError("A SQLite database connection is required.", "VALIDATION");
  }

  return Object.freeze({
    async createUser(user) {
      try {
        database.prepare(`
          INSERT INTO users (id, email, password_hash, role)
          VALUES (?, ?, ?, ?)
        `).run(user.id, user.email, user.passwordHash, user.role);
      } catch (error) {
        if (String(error.message).includes("UNIQUE constraint failed")) {
          throw new DomainError("An account with that email already exists.", "EMAIL_TAKEN");
        }
        throw error;
      }
      return this.getUserById(user.id);
    },

    async getUserById(userId) {
      const row = database.prepare("SELECT * FROM users WHERE id = ?").get(userId);
      if (!row) return undefined;
      return {
        id: row.id,
        email: row.email,
        passwordHash: row.password_hash,
        role: row.role
      };
    },

    async getUserByEmail(email) {
      const row = database.prepare("SELECT * FROM users WHERE email = ?")
        .get(String(email).toLowerCase());
      if (!row) return undefined;
      return {
        id: row.id,
        email: row.email,
        passwordHash: row.password_hash,
        role: row.role
      };
    },
    async createEvent(event) {
      ensureUser(database, event.organizerId, "organizer");
      database.prepare(`
        INSERT INTO events (id, organizer_id, title, city, venue, date, status)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(
        event.id,
        event.organizerId,
        event.title,
        event.city,
        event.venue,
        event.date,
        event.status
      );
      return mapEvent(database.prepare("SELECT * FROM events WHERE id = ?").get(event.id));
    },

    async getEvent(eventId) {
      return mapEvent(database.prepare("SELECT * FROM events WHERE id = ?").get(eventId));
    },

    async saveEvent(event) {
      const result = database.prepare(`
        UPDATE events
        SET organizer_id = ?, title = ?, city = ?, venue = ?, date = ?, status = ?
        WHERE id = ?
      `).run(
        event.organizerId,
        event.title,
        event.city,
        event.venue,
        event.date,
        event.status,
        event.id
      );
      if (result.changes !== 1) {
        throw new DomainError(`Event ${event.id} was not found.`, "NOT_FOUND");
      }
      return mapEvent(database.prepare("SELECT * FROM events WHERE id = ?").get(event.id));
    },

    async listEvents() {
      return database.prepare("SELECT * FROM events ORDER BY rowid").all().map(mapEvent);
    },

    async createTier(tier) {
      database.prepare(`
        INSERT INTO ticket_tiers (id, event_id, name, price_cents, capacity, sold)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(
        tier.id,
        tier.eventId,
        tier.name,
        tier.priceCents,
        tier.capacity,
        tier.sold
      );
      return mapTier(database.prepare("SELECT * FROM ticket_tiers WHERE id = ?").get(tier.id));
    },

    async getTier(tierId) {
      return mapTier(database.prepare("SELECT * FROM ticket_tiers WHERE id = ?").get(tierId));
    },

    async listTiersForEvent(eventId) {
      return database.prepare(`
        SELECT * FROM ticket_tiers WHERE event_id = ? ORDER BY rowid
      `).all(eventId).map(mapTier);
    },

    async saveTier(tier) {
      const result = database.prepare(`
        UPDATE ticket_tiers
        SET event_id = ?, name = ?, price_cents = ?, capacity = ?, sold = ?
        WHERE id = ?
      `).run(
        tier.eventId,
        tier.name,
        tier.priceCents,
        tier.capacity,
        tier.sold,
        tier.id
      );
      if (result.changes !== 1) {
        throw new DomainError(`Tier ${tier.id} was not found.`, "NOT_FOUND");
      }
      return mapTier(database.prepare("SELECT * FROM ticket_tiers WHERE id = ?").get(tier.id));
    },

    async reserveSeats(tierId, quantity) {
      const result = database.prepare(`
        UPDATE ticket_tiers
        SET sold = sold + ?
        WHERE id = ? AND sold + ? <= capacity
      `).run(quantity, tierId, quantity);
      if (result.changes !== 1) {
        return undefined;
      }
      return mapTier(database.prepare("SELECT * FROM ticket_tiers WHERE id = ?").get(tierId));
    },

    async createBooking(booking) {
      ensureUser(database, booking.attendeeId, "attendee");
      database.prepare(`
        INSERT INTO bookings (
          id, reference, event_id, tier_id, attendee_id, quantity, total_cents, status
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        booking.id,
        booking.reference,
        booking.eventId,
        booking.tierId,
        booking.attendeeId,
        booking.quantity,
        booking.totalCents,
        booking.status
      );
      return mapBooking(
        database.prepare("SELECT * FROM bookings WHERE reference = ?").get(booking.reference)
      );
    },

    async getBookingByReference(reference) {
      return mapBooking(
        database.prepare("SELECT * FROM bookings WHERE reference = ?").get(reference)
      );
    },
    async listBookingsForAttendee(attendeeId) {
      return database.prepare(`
        SELECT * FROM bookings WHERE attendee_id = ? ORDER BY rowid
      `).all(attendeeId).map(mapBooking);
    },

    async saveBooking(booking) {
      const result = database.prepare(`
        UPDATE bookings
        SET event_id = ?, tier_id = ?, attendee_id = ?, quantity = ?, total_cents = ?, status = ?
        WHERE reference = ?
      `).run(
        booking.eventId,
        booking.tierId,
        booking.attendeeId,
        booking.quantity,
        booking.totalCents,
        booking.status,
        booking.reference
      );
      if (result.changes !== 1) {
        throw new DomainError(`Booking ${booking.reference} was not found.`, "NOT_FOUND");
      }
      return mapBooking(
        database.prepare("SELECT * FROM bookings WHERE reference = ?").get(booking.reference)
      );
    }
  });
}
