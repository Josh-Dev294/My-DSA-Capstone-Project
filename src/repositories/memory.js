import { DomainError } from "../domain/errors.js";

function copy(value) {
  return value === undefined ? undefined : structuredClone(value);
}

export function createMemoryRepository() {
  const events = new Map();
  const tiers = new Map();
  const bookings = new Map();
  const waitlistEntries = new Map();
  const users = new Map();
  const usersByEmail = new Map();

  return Object.freeze({
    async checkInBooking(reference, eventId, staffId, now) {
      const booking = bookings.get(reference);
      if (!booking) {
        throw new DomainError("Ticket booking was not found.", "NOT_FOUND");
      }
      if (booking.eventId !== eventId) {
        throw new DomainError("This ticket is for a different event.", "NOT_FOUND");
      }
      if (booking.status === "cancelled" || booking.status === "refunded") {
        throw new DomainError("A cancelled or refunded ticket cannot be checked in.", "INVALID_TRANSITION");
      }
      if (booking.status === "checked_in") {
        const duplicate = new DomainError(
          `Ticket was already checked in at ${new Date(booking.checkedInAt).toISOString()}.`,
          "DUPLICATE_SCAN"
        );
        duplicate.firstUsedAt = booking.checkedInAt;
        throw duplicate;
      }
      if (booking.status !== "paid") {
        throw new DomainError("Only a paid ticket can be checked in.", "INVALID_TRANSITION");
      }
      booking.status = "checked_in";
      booking.checkedInAt = new Date(now).getTime();
      return copy(booking);
    },
    async createUser(user) {
      const copyUser = copy(user);
      users.set(copyUser.id, copyUser);
      usersByEmail.set(copyUser.email, copyUser);
      return copy(copyUser);
    },
    async getUserById(userId) {
      return copy(users.get(userId));
    },
    async getUserByEmail(email) {
      return copy(usersByEmail.get(String(email).toLowerCase()));
    },
    async createEvent(event) {
      events.set(event.id, copy(event));
      return copy(event);
    },

    async getEvent(eventId) {
      return copy(events.get(eventId));
    },

    async saveEvent(event) {
      events.set(event.id, copy(event));
      return copy(event);
    },

    async listEvents() {
      return [...events.values()].map(copy);
    },

    async createTier(tier) {
      tiers.set(tier.id, copy(tier));
      return copy(tier);
    },

    async getTier(tierId) {
      return copy(tiers.get(tierId));
    },

    async listTiersForEvent(eventId) {
      return [...tiers.values()]
        .filter((tier) => tier.eventId === eventId)
        .map(copy);
    },

    async saveTier(tier) {
      tiers.set(tier.id, copy(tier));
      return copy(tier);
    },

    async reserveSeats(tierId, quantity) {
      const tier = tiers.get(tierId);
      if (!tier || tier.sold + quantity > tier.capacity) {
        return undefined;
      }

      tier.sold += quantity;
      tiers.set(tier.id, tier);
      return copy(tier);
    },

    async createBooking(booking) {
      bookings.set(booking.reference, copy(booking));
      return copy(booking);
    },

    async getBookingByReference(reference) {
      return copy(bookings.get(reference));
    },
    async compareAndSetBookingStatusAndRelease(
      reference,
      expectedStatus,
      nextStatus,
      refundCents = 0
    ) {
      const booking = bookings.get(reference);
      if (!booking || booking.status !== expectedStatus) return undefined;
      const tier = tiers.get(booking.tierId);
      if (!tier || tier.sold < booking.quantity) {
        throw new DomainError("Booking seats could not be released safely.", "INVALID_STATE");
      }
      booking.status = nextStatus;
      booking.refundCents = refundCents;
      tier.sold -= booking.quantity;
      return copy(booking);
    },
    async listExpiredPendingBookings(now) {
      const currentTime = new Date(now).getTime();
      return [...bookings.values()]
        .filter((booking) => booking.status === "pending" &&
          Number.isFinite(booking.holdExpiresAt) && booking.holdExpiresAt <= currentTime)
        .map(copy);
    },
    async listBookingsForAttendee(attendeeId) {
      return [...bookings.values()]
        .filter((booking) => booking.attendeeId === attendeeId)
        .map(copy);
    },

    async createWaitlistEntry(entry) {
      const duplicate = [...waitlistEntries.values()].some((existing) =>
        existing.tierId === entry.tierId &&
        existing.attendeeId === entry.attendeeId &&
        ["waiting", "offered"].includes(existing.status)
      );
      if (duplicate) {
        throw new DomainError("You are already on this waitlist.", "ALREADY_ON_WAITLIST");
      }
      waitlistEntries.set(entry.id, copy({ ...entry, status: "waiting" }));
      return copy(waitlistEntries.get(entry.id));
    },
    async getWaitlistEntry(id) {
      return copy(waitlistEntries.get(id));
    },
    async findActiveWaitlistEntry(tierId, attendeeId) {
      return copy([...waitlistEntries.values()].find((entry) =>
        entry.tierId === tierId &&
        entry.attendeeId === attendeeId &&
        ["waiting", "offered"].includes(entry.status)
      ));
    },
    async listWaitlistEntries(tierId, status = "waiting") {
      return [...waitlistEntries.values()]
        .filter((entry) => entry.tierId === tierId && entry.status === status)
        .sort((left, right) => left.createdAt - right.createdAt)
        .map(copy);
    },
    async listWaitlistOffers(attendeeId) {
      return [...waitlistEntries.values()]
        .filter((entry) => entry.attendeeId === attendeeId && entry.status === "offered")
        .map((entry) => ({
          ...copy(entry),
          eventTitle: events.get(entry.eventId)?.title,
          tierName: tiers.get(entry.tierId)?.name
        }));
    },
    async offerNextWaitlistEntry(tierId, offerExpiresAt) {
      const tier = tiers.get(tierId);
      if (!tier || tier.sold >= tier.capacity) return undefined;
      const next = [...waitlistEntries.values()]
        .filter((entry) => entry.tierId === tierId && entry.status === "waiting")
        .sort((left, right) => left.createdAt - right.createdAt)[0];
      if (!next) return undefined;
      tier.sold += 1;
      next.status = "offered";
      next.offerExpiresAt = new Date(offerExpiresAt).getTime();
      return copy(next);
    },
    async listExpiredWaitlistOffers(now) {
      const currentTime = new Date(now).getTime();
      return [...waitlistEntries.values()]
        .filter((entry) => entry.status === "offered" &&
          entry.offerExpiresAt <= currentTime)
        .map(copy);
    },
    async expireWaitlistOffer(id, now) {
      const entry = waitlistEntries.get(id);
      if (!entry || entry.status !== "offered" ||
          entry.offerExpiresAt > new Date(now).getTime()) return undefined;
      const tier = tiers.get(entry.tierId);
      if (!tier || tier.sold < 1) {
        throw new DomainError("Expired offer seats could not be released safely.", "INVALID_STATE");
      }
      tier.sold -= 1;
      entry.status = "expired";
      return copy(entry);
    },
    async acceptWaitlistOffer(id, attendeeId, now, booking) {
      const entry = waitlistEntries.get(id);
      if (!entry || entry.attendeeId !== attendeeId || entry.status !== "offered") {
        throw new DomainError("Waitlist offer was not found.", "NOT_FOUND");
      }
      if (entry.offerExpiresAt <= new Date(now).getTime()) {
        const tier = tiers.get(entry.tierId);
        if (!tier || tier.sold < 1) {
          throw new DomainError("Expired offer seats could not be released safely.", "INVALID_STATE");
        }
        tier.sold -= 1;
        entry.status = "expired";
        return { expired: true, entry: copy(entry) };
      }
      entry.status = "accepted";
      bookings.set(booking.reference, copy(booking));
      return { expired: false, booking: copy(booking) };
    },

    async saveBooking(booking) {
      bookings.set(booking.reference, copy(booking));
      return copy(booking);
    }
  });
}
