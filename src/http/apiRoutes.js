import { DomainError } from "../domain/errors.js";
import {
  addTicketTier,
  createEvent,
  publishEvent,
  searchEvents,
  unpublishEvent
} from "../services/eventService.js";
import {
  bookTickets,
  cancelBooking,
  getBooking,
  getRefundQuote,
  listBookings,
  payForBooking
} from "../services/bookingService.js";
import { getAuthenticatedUser, login, signup } from "../services/authService.js";
import {
  acceptWaitlistOffer,
  joinWaitlist,
  listWaitlistOffers
} from "../services/waitlistService.js";
import { requireRole, requireUser } from "./guards.js";
import { Router } from "./router.js";
import { checkInTicket } from "../services/checkinService.js";

function optionalNumber(searchParams, key) {
  const value = searchParams.get(key);
  if (value === null) return undefined;
  if (value.trim().length === 0) {
    throw new DomainError(`${key} must be a whole number.`, "VALIDATION");
  }
  return Number(value);
}

function optionalBoolean(searchParams, key) {
  const value = searchParams.get(key);
  if (value === null) return undefined;
  if (value === "true") return true;
  if (value === "false") return false;
  throw new DomainError(`${key} must be true or false.`, "VALIDATION");
}

function result(status, body) {
  return { status, body };
}

export function createApiRouter({
  repository,
  paymentGateway,
  authSecret,
  clock,
  ticketSecret,
  loginLimiter,
  checkInLimiter
}) {
  const router = new Router();
  async function protectedUser(request) {
    return requireUser(request, authSecret);
  }

  router.add("POST", "/api/auth/signup", async ({ body }) =>
    result(201, await signup(repository, body, authSecret)));
  router.add("POST", "/api/auth/login", async ({ body, request }) => {
    if (loginLimiter && !loginLimiter.consume(request.socket?.remoteAddress ?? "unknown")) {
      throw new DomainError("Too many login attempts. Try again later.", "RATE_LIMITED");
    }
    return result(200, await login(repository, body, authSecret));
  });
  router.add("GET", "/api/auth/me", async ({ request }) => {
    const payload = await protectedUser(request);
    return result(200, await getAuthenticatedUser(repository, payload));
  });

  router.add("GET", "/health", () => result(200, { status: "ok" }));
  router.add("POST", "/api/events", async ({ request, body }) => {
    const payload = await protectedUser(request);
    requireRole(payload, ["organizer"]);
    return result(201, await createEvent(repository, payload.sub, body));
  });
  router.add("POST", "/api/events/:id/tiers", async ({ request, params, body }) => {
    const payload = await protectedUser(request);
    requireRole(payload, ["organizer"]);
    return result(201, await addTicketTier(repository, payload.sub, params.id, body));
  });
  router.add("POST", "/api/events/:id/publish", async ({ request, params }) => {
    const payload = await protectedUser(request);
    requireRole(payload, ["organizer"]);
    return result(200, await publishEvent(repository, payload.sub, params.id));
  });
  router.add("POST", "/api/events/:id/unpublish", async ({ request, params }) => {
    const payload = await protectedUser(request);
    requireRole(payload, ["organizer"]);
    return result(200, await unpublishEvent(repository, payload.sub, params.id));
  });
  router.add("GET", "/api/events", async ({ url }) => {
    const searchParams = url.searchParams;
    const criteria = {
      q: searchParams.get("q") ?? undefined,
      city: searchParams.get("city") ?? undefined,
      from: searchParams.get("from") ?? undefined,
      to: searchParams.get("to") ?? undefined,
      maxPriceCents: optionalNumber(searchParams, "maxPriceCents"),
      onlyAvailable: optionalBoolean(searchParams, "onlyAvailable")
    };
    const sortBy = searchParams.get("sortBy") ?? "date";
    return result(200, await searchEvents(repository, criteria, sortBy));
  });
  router.add("GET", "/api/events/:id", async ({ params }) => {
    const event = await repository.getEvent(params.id);
    if (!event) {
      throw new DomainError(`Event ${params.id} was not found.`, "NOT_FOUND");
    }
    if (event.status !== "published") {
      throw new DomainError(`Event ${params.id} was not found.`, "NOT_FOUND");
    }
    const tiers = await repository.listTiersForEvent(event.id);
    return result(200, { ...event, tiers });
  });
  router.add("GET", "/api/bookings", async ({ request }) => {
    const payload = await protectedUser(request);
    requireRole(payload, ["attendee"]);
    return result(200, await listBookings(repository, payload.sub, ticketSecret));
  });
  router.add("GET", "/api/bookings/:reference", async ({ request, params }) => {
    const payload = await protectedUser(request);
    requireRole(payload, ["attendee"]);
    return result(200, await getBooking(repository, payload.sub, params.reference, ticketSecret));
  });
  router.add("GET", "/api/bookings/:reference/refund-quote", async ({ request, params }) => {
    const payload = await protectedUser(request);
    requireRole(payload, ["attendee"]);
    return result(200, await getRefundQuote(repository, payload.sub, params.reference, clock));
  });
  router.add("POST", "/api/bookings", async ({ request, body }) => {
    const payload = await protectedUser(request);
    requireRole(payload, ["attendee"]);
    return result(201, await bookTickets(repository, payload.sub, body, { clock }));
  });
  router.add("POST", "/api/bookings/:reference/pay", async ({ request, params, body }) => {
    const payload = await protectedUser(request);
    requireRole(payload, ["attendee"]);
    return result(200, await payForBooking(
      repository,
      paymentGateway,
      payload.sub,
      params.reference,
      body === undefined ? {} : body,
      clock
    ));
  });
  router.add("POST", "/api/bookings/:reference/cancel", async ({ request, params }) => {
    const payload = await protectedUser(request);
    requireRole(payload, ["attendee"]);
    return result(200, await cancelBooking(
      repository,
      payload.sub,
      params.reference,
      paymentGateway,
      clock
    ));
  });
  router.add("POST", "/api/waitlist", async ({ request, body }) => {
    const payload = await protectedUser(request);
    requireRole(payload, ["attendee"]);
    return result(201, await joinWaitlist(repository, payload.sub, body, { clock }));
  });
  router.add("GET", "/api/waitlist/offers", async ({ request }) => {
    const payload = await protectedUser(request);
    requireRole(payload, ["attendee"]);
    return result(200, await listWaitlistOffers(repository, payload.sub, { clock }));
  });
  router.add("POST", "/api/waitlist/:id/accept", async ({ request, params }) => {
    const payload = await protectedUser(request);
    requireRole(payload, ["attendee"]);
    return result(201, await acceptWaitlistOffer(
      repository,
      payload.sub,
      params.id,
      { clock }
    ));
  });
  router.add("POST", "/api/checkin", async ({ request, body }) => {
    const payload = await protectedUser(request);
    const ip = request.socket?.remoteAddress ?? "unknown";
    if (checkInLimiter && !checkInLimiter.consume(ip)) {
      throw new DomainError("Too many check-in attempts. Try again later.", "RATE_LIMITED");
    }
    const checkedIn = await checkInTicket(
      repository,
      payload,
      body,
      ticketSecret,
      new Date()
    );
    return result(200, checkedIn);
  });

  return router;
}
