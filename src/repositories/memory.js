function copy(value) {
  return value === undefined ? undefined : structuredClone(value);
}

export function createMemoryRepository() {
  const events = new Map();
  const tiers = new Map();
  const bookings = new Map();

  return Object.freeze({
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

    async saveBooking(booking) {
      bookings.set(booking.reference, copy(booking));
      return copy(booking);
    }
  });
}
