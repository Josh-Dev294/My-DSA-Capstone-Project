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
  const booking = {
    id: row.id,
    reference: row.reference,
    eventId: row.event_id,
    tierId: row.tier_id,
    attendeeId: row.attendee_id,
    quantity: row.quantity,
    totalCents: row.total_cents,
    status: row.status
  };
  if (row.hold_expires_at) {
    booking.holdExpiresAt = Date.parse(row.hold_expires_at);
  }
  if (row.refund_cents > 0) {
    booking.refundCents = row.refund_cents;
  }
  if (row.checked_in_at) {
    booking.checkedInAt = Date.parse(row.checked_in_at);
  }
  return booking;
}

function mapWaitlistEntry(row) {
  if (!row) return undefined;
  const entry = {
    id: row.id,
    eventId: row.event_id,
    tierId: row.tier_id,
    attendeeId: row.attendee_id,
    createdAt: Date.parse(row.created_at),
    status: row.status
  };
  if (row.offer_expires_at) entry.offerExpiresAt = Date.parse(row.offer_expires_at);
  if (row.event_title) entry.eventTitle = row.event_title;
  if (row.tier_name) entry.tierName = row.tier_name;
  return entry;
}

function ensureUser(database, userId, role) {
  database.prepare(`
    INSERT INTO users (id, role)
    VALUES (?, ?)
    ON CONFLICT (id) DO NOTHING
  `).run(userId, role);
}

function insertBooking(database, booking) {
  ensureUser(database, booking.attendeeId, "attendee");
  database.prepare(`
    INSERT INTO bookings (
      id, reference, event_id, tier_id, attendee_id, quantity, total_cents, status,
      hold_expires_at, refund_cents, checked_in_at
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    booking.id,
    booking.reference,
    booking.eventId,
    booking.tierId,
    booking.attendeeId,
    booking.quantity,
    booking.totalCents,
    booking.status,
    booking.holdExpiresAt === undefined
      ? null
      : new Date(booking.holdExpiresAt).toISOString(),
    booking.refundCents ?? 0,
    booking.checkedInAt === undefined
      ? null
      : new Date(booking.checkedInAt).toISOString()
  );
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
      insertBooking(database, booking);
      return mapBooking(
        database.prepare("SELECT * FROM bookings WHERE reference = ?").get(booking.reference)
      );
    },

    async getBookingByReference(reference) {
      return mapBooking(
        database.prepare("SELECT * FROM bookings WHERE reference = ?").get(reference)
      );
    },
    async checkInBooking(reference, eventId, staffId, now) {
      database.exec("BEGIN IMMEDIATE");
      try {
        const row = database.prepare("SELECT * FROM bookings WHERE reference = ?")
          .get(reference);
        if (!row) {
          throw new DomainError("Ticket booking was not found.", "NOT_FOUND");
        }
        if (row.event_id !== eventId) {
          throw new DomainError("This ticket is for a different event.", "NOT_FOUND");
        }
        if (row.status === "cancelled" || row.status === "refunded") {
          throw new DomainError(
            "A cancelled or refunded ticket cannot be checked in.",
            "INVALID_TRANSITION"
          );
        }
        if (row.status === "checked_in") {
          const timestamp = row.checked_in_at
            ? Date.parse(row.checked_in_at)
            : Date.now();
          const duplicate = new DomainError(
            `Ticket was already checked in at ${new Date(timestamp).toISOString()}.`,
            "DUPLICATE_SCAN"
          );
          duplicate.firstUsedAt = timestamp;
          throw duplicate;
        }
        if (row.status !== "paid") {
          throw new DomainError("Only a paid ticket can be checked in.", "INVALID_TRANSITION");
        }
        const checkedAt = new Date(now).toISOString();
        const changed = database.prepare(`
          UPDATE bookings
          SET status = 'checked_in', checked_in_at = ?
          WHERE reference = ? AND status = 'paid'
        `).run(checkedAt, reference);
        if (changed.changes !== 1) {
          const current = database.prepare("SELECT * FROM bookings WHERE reference = ?")
            .get(reference);
          if (current?.status === "checked_in") {
            const timestamp = Date.parse(current.checked_in_at);
            const duplicate = new DomainError(
              `Ticket was already checked in at ${new Date(timestamp).toISOString()}.`,
              "DUPLICATE_SCAN"
            );
            duplicate.firstUsedAt = timestamp;
            throw duplicate;
          }
          throw new DomainError("This ticket cannot be checked in.", "INVALID_TRANSITION");
        }
        const updated = database.prepare("SELECT * FROM bookings WHERE reference = ?")
          .get(reference);
        database.exec("COMMIT");
        return mapBooking(updated);
      } catch (error) {
        database.exec("ROLLBACK");
        throw error;
      }
    },
    async listBookingsForAttendee(attendeeId) {
      return database.prepare(`
        SELECT * FROM bookings WHERE attendee_id = ? ORDER BY rowid
      `).all(attendeeId).map(mapBooking);
    },

    async compareAndSetBookingStatusAndRelease(
      reference,
      expectedStatus,
      nextStatus,
      refundCents = 0
    ) {
      database.exec("BEGIN IMMEDIATE");
      try {
        const row = database.prepare("SELECT * FROM bookings WHERE reference = ?")
          .get(reference);
        if (!row || row.status !== expectedStatus) {
          database.exec("ROLLBACK");
          return undefined;
        }
        const update = database.prepare(`
          UPDATE bookings SET status = ?, refund_cents = ?
          WHERE reference = ? AND status = ?
        `).run(nextStatus, refundCents, reference, expectedStatus);
        if (update.changes !== 1) {
          database.exec("ROLLBACK");
          return undefined;
        }
        const released = database.prepare(`
          UPDATE ticket_tiers SET sold = sold - ?
          WHERE id = ? AND sold >= ?
        `).run(row.quantity, row.tier_id, row.quantity);
        if (released.changes !== 1) {
          throw new DomainError("Booking seats could not be released safely.", "INVALID_STATE");
        }
        const updated = database.prepare("SELECT * FROM bookings WHERE reference = ?")
          .get(reference);
        database.exec("COMMIT");
        return mapBooking(updated);
      } catch (error) {
        database.exec("ROLLBACK");
        throw error;
      }
    },

    async listExpiredPendingBookings(now) {
      return database.prepare(`
        SELECT * FROM bookings
        WHERE status = 'pending' AND hold_expires_at IS NOT NULL AND hold_expires_at <= ?
        ORDER BY hold_expires_at, rowid
      `).all(new Date(now).toISOString()).map(mapBooking);
    },

    async createWaitlistEntry(entry) {
      ensureUser(database, entry.attendeeId, "attendee");
      try {
        database.prepare(`
          INSERT INTO waitlist_entries (
            id, event_id, tier_id, attendee_id, created_at, status
          )
          VALUES (?, ?, ?, ?, ?, 'waiting')
        `).run(
          entry.id,
          entry.eventId,
          entry.tierId,
          entry.attendeeId,
          new Date(entry.createdAt).toISOString()
        );
      } catch (error) {
        if (
          String(error.message).includes("waitlist_one_active_entry") ||
          String(error.message).includes("waitlist_entries.tier_id, waitlist_entries.attendee_id")
        ) {
          throw new DomainError("You are already on this waitlist.", "ALREADY_ON_WAITLIST");
        }
        throw error;
      }
      return mapWaitlistEntry(
        database.prepare("SELECT * FROM waitlist_entries WHERE id = ?").get(entry.id)
      );
    },

    async getWaitlistEntry(id) {
      return mapWaitlistEntry(
        database.prepare("SELECT * FROM waitlist_entries WHERE id = ?").get(id)
      );
    },

    async findActiveWaitlistEntry(tierId, attendeeId) {
      return mapWaitlistEntry(database.prepare(`
        SELECT * FROM waitlist_entries
        WHERE tier_id = ? AND attendee_id = ? AND status IN ('waiting', 'offered')
        LIMIT 1
      `).get(tierId, attendeeId));
    },

    async listWaitlistEntries(tierId, status = "waiting") {
      return database.prepare(`
        SELECT * FROM waitlist_entries
        WHERE tier_id = ? AND status = ?
        ORDER BY created_at, rowid
      `).all(tierId, status).map(mapWaitlistEntry);
    },

    async listWaitlistOffers(attendeeId) {
      return database.prepare(`
        SELECT w.*, e.title AS event_title, t.name AS tier_name
        FROM waitlist_entries w
        JOIN events e ON e.id = w.event_id
        JOIN ticket_tiers t ON t.id = w.tier_id
        WHERE w.attendee_id = ? AND w.status = 'offered'
        ORDER BY w.offer_expires_at, w.rowid
      `).all(attendeeId).map(mapWaitlistEntry);
    },

    async offerNextWaitlistEntry(tierId, offerExpiresAt) {
      database.exec("BEGIN IMMEDIATE");
      try {
        const row = database.prepare(`
          SELECT * FROM waitlist_entries
          WHERE tier_id = ? AND status = 'waiting'
          ORDER BY created_at, rowid
          LIMIT 1
        `).get(tierId);
        if (!row) {
          database.exec("ROLLBACK");
          return undefined;
        }
        const reserved = database.prepare(`
          UPDATE ticket_tiers SET sold = sold + 1
          WHERE id = ? AND sold < capacity
        `).run(tierId);
        if (reserved.changes !== 1) {
          database.exec("ROLLBACK");
          return undefined;
        }
        const offered = database.prepare(`
          UPDATE waitlist_entries
          SET status = 'offered', offer_expires_at = ?
          WHERE id = ? AND status = 'waiting'
        `).run(new Date(offerExpiresAt).toISOString(), row.id);
        if (offered.changes !== 1) {
          throw new DomainError("Waitlist offer could not be created safely.", "INVALID_STATE");
        }
        const updated = database.prepare("SELECT * FROM waitlist_entries WHERE id = ?")
          .get(row.id);
        database.exec("COMMIT");
        return mapWaitlistEntry(updated);
      } catch (error) {
        database.exec("ROLLBACK");
        throw error;
      }
    },

    async listExpiredWaitlistOffers(now) {
      return database.prepare(`
        SELECT * FROM waitlist_entries
        WHERE status = 'offered' AND offer_expires_at <= ?
        ORDER BY offer_expires_at, rowid
      `).all(new Date(now).toISOString()).map(mapWaitlistEntry);
    },

    async expireWaitlistOffer(id, now) {
      database.exec("BEGIN IMMEDIATE");
      try {
        const row = database.prepare("SELECT * FROM waitlist_entries WHERE id = ?").get(id);
        if (!row || row.status !== "offered" ||
            Date.parse(row.offer_expires_at) > new Date(now).getTime()) {
          database.exec("ROLLBACK");
          return undefined;
        }
        const changed = database.prepare(`
          UPDATE waitlist_entries SET status = 'expired'
          WHERE id = ? AND status = 'offered'
        `).run(id);
        if (changed.changes !== 1) {
          database.exec("ROLLBACK");
          return undefined;
        }
        const released = database.prepare(`
          UPDATE ticket_tiers SET sold = sold - 1
          WHERE id = ? AND sold >= 1
        `).run(row.tier_id);
        if (released.changes !== 1) {
          throw new DomainError("Expired offer seats could not be released safely.", "INVALID_STATE");
        }
        const updated = database.prepare("SELECT * FROM waitlist_entries WHERE id = ?").get(id);
        database.exec("COMMIT");
        return mapWaitlistEntry(updated);
      } catch (error) {
        database.exec("ROLLBACK");
        throw error;
      }
    },

    async acceptWaitlistOffer(id, attendeeId, now, booking) {
      database.exec("BEGIN IMMEDIATE");
      try {
        const row = database.prepare("SELECT * FROM waitlist_entries WHERE id = ?").get(id);
        if (!row || row.attendee_id !== attendeeId || row.status !== "offered") {
          throw new DomainError("Waitlist offer was not found.", "NOT_FOUND");
        }
        if (Date.parse(row.offer_expires_at) <= new Date(now).getTime()) {
          const expired = database.prepare(`
            UPDATE waitlist_entries SET status = 'expired'
            WHERE id = ? AND status = 'offered'
          `).run(id);
          if (expired.changes === 1) {
            const released = database.prepare(`
              UPDATE ticket_tiers SET sold = sold - 1
              WHERE id = ? AND sold >= 1
            `).run(row.tier_id);
            if (released.changes !== 1) {
              throw new DomainError("Expired offer seats could not be released safely.", "INVALID_STATE");
            }
          }
          const updated = database.prepare("SELECT * FROM waitlist_entries WHERE id = ?").get(id);
          database.exec("COMMIT");
          return { expired: true, entry: mapWaitlistEntry(updated) };
        }
        const accepted = database.prepare(`
          UPDATE waitlist_entries SET status = 'accepted'
          WHERE id = ? AND attendee_id = ? AND status = 'offered'
            AND offer_expires_at > ?
        `).run(id, attendeeId, new Date(now).toISOString());
        if (accepted.changes !== 1) {
          throw new DomainError("Waitlist offer has expired.", "OFFER_EXPIRED");
        }
        insertBooking(database, booking);
        const saved = database.prepare("SELECT * FROM bookings WHERE reference = ?")
          .get(booking.reference);
        database.exec("COMMIT");
        return { expired: false, booking: mapBooking(saved) };
      } catch (error) {
        database.exec("ROLLBACK");
        throw error;
      }
    },

    async saveBooking(booking) {
      const result = database.prepare(`
        UPDATE bookings
        SET event_id = ?, tier_id = ?, attendee_id = ?, quantity = ?, total_cents = ?, status = ?,
            hold_expires_at = ?, refund_cents = ?, checked_in_at = ?
        WHERE reference = ?
      `).run(
        booking.eventId,
        booking.tierId,
        booking.attendeeId,
        booking.quantity,
        booking.totalCents,
        booking.status,
        booking.holdExpiresAt === undefined
          ? null
          : new Date(booking.holdExpiresAt).toISOString(),
        booking.refundCents ?? 0,
        booking.checkedInAt === undefined
          ? null
          : new Date(booking.checkedInAt).toISOString(),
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
