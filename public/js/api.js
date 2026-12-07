import { mockEvents } from "./mockData.js";

const initialEvents = structuredClone(mockEvents);
let events = structuredClone(initialEvents);
let bookings = new Map();
const HOLD_DURATION_MS = 10 * 60 * 1000;

export class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.body = { error: { code, message } };
  }
}

function clone(value) {
  return structuredClone(value);
}

function lowestPrice(event) {
  if (event.tiers.length === 0) return undefined;
  return Math.min(...event.tiers.map((tier) => tier.priceCents));
}

function seatsLeft(tier) {
  return tier.capacity - tier.sold;
}

function compareText(left, right) {
  return String(left).localeCompare(String(right), "en", { sensitivity: "base" });
}

async function mockListEvents(criteria = {}) {
  let result = events.filter((event) => event.status === "published");
  const query = criteria.q?.trim().toLocaleLowerCase();
  const city = criteria.city?.trim().toLocaleLowerCase();
  const maxPrice = criteria.maxPriceCents;

  if (query) {
    result = result.filter((event) =>
      `${event.title} ${event.venue}`.toLocaleLowerCase().includes(query)
    );
  }
  if (city) {
    result = result.filter((event) => event.city.toLocaleLowerCase() === city);
  }
  if (maxPrice !== undefined && maxPrice !== "") {
    const priceLimit = Number(maxPrice);
    if (!Number.isSafeInteger(priceLimit) || priceLimit < 0) {
      throw new ApiError(400, "VALIDATION", "Maximum price must be a non-negative whole number of cents.");
    }
    result = result.filter((event) => {
      const price = lowestPrice(event);
      return price !== undefined && price <= priceLimit;
    });
  }

  const sortBy = criteria.sortBy ?? "date";
  if (!["date", "price", "availability"].includes(sortBy)) {
    throw new ApiError(400, "VALIDATION", `Unknown event sort option: ${sortBy}.`);
  }
  result = [...result].sort((left, right) => {
    let order = 0;
    if (sortBy === "date") {
      order = left.date.slice(0, 10).localeCompare(right.date.slice(0, 10));
    } else if (sortBy === "price") {
      const leftPrice = lowestPrice(left);
      const rightPrice = lowestPrice(right);
      if (leftPrice === undefined && rightPrice !== undefined) return 1;
      if (leftPrice !== undefined && rightPrice === undefined) return -1;
      order = (leftPrice ?? 0) - (rightPrice ?? 0);
    } else {
      const leftSeats = left.tiers.reduce((sum, tier) => sum + seatsLeft(tier), 0);
      const rightSeats = right.tiers.reduce((sum, tier) => sum + seatsLeft(tier), 0);
      order = rightSeats - leftSeats;
    }
    return order || compareText(left.title, right.title) || compareText(left.id, right.id);
  });

  return clone(result);
}

async function mockGetEvent(eventId) {
  const event = events.find((item) => item.id === eventId && item.status === "published");
  if (!event) throw new ApiError(404, "NOT_FOUND", `Event ${eventId} was not found.`);
  return clone(event);
}

async function mockCreateBooking({ eventId, tierId, quantity, attendeeId = "demo-attendee" }) {
  const event = events.find((item) => item.id === eventId && item.status === "published");
  if (!event) throw new ApiError(404, "NOT_FOUND", `Event ${eventId} was not found.`);

  const tier = event.tiers.find((item) => item.id === tierId);
  if (!tier) throw new ApiError(404, "NOT_FOUND", `Ticket tier ${tierId} was not found.`);
  if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 10) {
    throw new ApiError(400, "VALIDATION", "A booking must contain from 1 to 10 tickets.");
  }
  const remaining = seatsLeft(tier);
  if (quantity > remaining) {
    throw new ApiError(409, "SOLD_OUT", `Only ${remaining} seat(s) remain in this tier.`);
  }

  tier.sold += quantity;
  const booking = {
    id: `mock-booking-${crypto.randomUUID()}`,
    reference: `MOCK-${crypto.randomUUID()}`,
    eventId,
    tierId,
    attendeeId,
    quantity,
    totalCents: tier.priceCents * quantity,
    status: "pending",
    holdExpiresAt: Date.now() + HOLD_DURATION_MS
  };
  bookings.set(booking.reference, booking);
  return clone(booking);
}

async function mockPay(reference, { simulateDecline = false } = {}) {
  const booking = bookings.get(reference);
  if (!booking) throw new ApiError(404, "NOT_FOUND", `Booking ${reference} was not found.`);
  if (booking.status !== "pending") {
    throw new ApiError(409, "INVALID_TRANSITION", `Booking cannot be paid from status "${booking.status}".`);
  }
  if (Date.now() >= booking.holdExpiresAt) {
    throw new ApiError(409, "HOLD_EXPIRED", "The ticket hold expired. Please start checkout again.");
  }
  if (typeof simulateDecline !== "boolean") {
    throw new ApiError(400, "VALIDATION", "simulateDecline must be a boolean.");
  }
  if (simulateDecline) {
    throw new ApiError(402, "PAYMENT_DECLINED", "The mock payment was declined. You can try again.");
  }

  booking.status = "paid";
  return clone(booking);
}

export function resetMockData() {
  events = structuredClone(initialEvents);
  bookings = new Map();
}

import { getToken } from "./session.js";

async function apiFetch(path, options = {}) {
  const headers = new Headers(options.headers);
  if (options.body !== undefined) headers.set("Content-Type", "application/json");
  const token = getToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);

  let response;
  try {
    response = await fetch(path, { ...options, headers });
  } catch (error) {
    throw error;
  }
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const errorBody = body.error ? body : { error: {
      code: "HTTP_ERROR",
      message: `Request failed with status ${response.status}.`
    } };
    throw new ApiError(response.status, errorBody.error.code, errorBody.error.message);
  }
  return body;
}

export async function listEvents(criteria = {}) {
  if (typeof globalThis.window === "undefined") return mockListEvents(criteria);
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(criteria)) {
    if (value !== undefined && value !== "") params.set(key, String(value));
  }
  return apiFetch(`/api/events${params.size ? `?${params}` : ""}`);
}

export async function getEvent(eventId) {
  if (typeof globalThis.window === "undefined") return mockGetEvent(eventId);
  return apiFetch(`/api/events/${encodeURIComponent(eventId)}`);
}

export async function createBooking(details) {
  if (typeof globalThis.window === "undefined") return mockCreateBooking(details);
  return apiFetch("/api/bookings", {
    method: "POST",
    body: JSON.stringify(details)
  });
}

export async function pay(reference, options = {}) {
  if (typeof globalThis.window === "undefined") return mockPay(reference, options);
  return apiFetch(`/api/bookings/${encodeURIComponent(reference)}/pay`, {
    method: "POST",
    body: JSON.stringify(options)
  });
}

export function signup(email, password, role = "attendee") {
  return apiFetch("/api/auth/signup", {
    method: "POST",
    body: JSON.stringify({ email, password, role })
  });
}

export function login(email, password) {
  return apiFetch("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password })
  });
}

export function getMe() {
  return apiFetch("/api/auth/me");
}

export function listBookings() {
  return apiFetch("/api/bookings");
}

export function getBooking(reference) {
  return apiFetch(`/api/bookings/${encodeURIComponent(reference)}`);
}

export function getRefundQuote(reference) {
  return apiFetch(`/api/bookings/${encodeURIComponent(reference)}/refund-quote`);
}

export function cancelBooking(reference) {
  return apiFetch(`/api/bookings/${encodeURIComponent(reference)}/cancel`, {
    method: "POST"
  });
}

export function joinWaitlist({ eventId, tierId }) {
  return apiFetch("/api/waitlist", {
    method: "POST",
    body: JSON.stringify({ eventId, tierId })
  });
}

export function listWaitlistOffers() {
  return apiFetch("/api/waitlist/offers");
}

export function acceptWaitlistOffer(id) {
  return apiFetch(`/api/waitlist/${encodeURIComponent(id)}/accept`, {
    method: "POST"
  });
}

export function checkIn(code, eventId) {
  return apiFetch("/api/checkin", {
    method: "POST",
    body: JSON.stringify({ code, eventId })
  });
}

export function createEvent(details) {
  return apiFetch("/api/events", {
    method: "POST",
    body: JSON.stringify(details)
  });
}

export function addTicketTier(eventId, details) {
  return apiFetch(`/api/events/${encodeURIComponent(eventId)}/tiers`, {
    method: "POST",
    body: JSON.stringify(details)
  });
}

export function publishEvent(eventId) {
  return apiFetch(`/api/events/${encodeURIComponent(eventId)}/publish`, {
    method: "POST"
  });
}

export function unpublishEvent(eventId) {
  return apiFetch(`/api/events/${encodeURIComponent(eventId)}/unpublish`, {
    method: "POST"
  });
}
