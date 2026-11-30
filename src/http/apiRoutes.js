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
  payForBooking
} from "../services/bookingService.js";
import { Router } from "./router.js";

function requireUserId(request) {
  const userId = request.headers["x-user-id"];
  if (typeof userId !== "string" || userId.trim().length === 0) {
    throw new DomainError("The x-user-id header is required.", "UNAUTHENTICATED");
  }
  return userId.trim();
}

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

export function createApiRouter({ repository, paymentGateway }) {
  const router = new Router();

  router.add("GET", "/health", () => result(200, { status: "ok" }));
  router.add("POST", "/api/events", async ({ request, body }) =>
    result(201, await createEvent(repository, requireUserId(request), body)));
  router.add("POST", "/api/events/:id/tiers", async ({ request, params, body }) =>
    result(201, await addTicketTier(repository, requireUserId(request), params.id, body)));
  router.add("POST", "/api/events/:id/publish", async ({ request, params }) =>
    result(200, await publishEvent(repository, requireUserId(request), params.id)));
  router.add("POST", "/api/events/:id/unpublish", async ({ request, params }) =>
    result(200, await unpublishEvent(repository, requireUserId(request), params.id)));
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
  router.add("POST", "/api/bookings", async ({ request, body }) =>
    result(201, await bookTickets(repository, requireUserId(request), body)));
  router.add("POST", "/api/bookings/:reference/pay", async ({ request, params, body }) =>
    result(200, await payForBooking(
      repository,
      paymentGateway,
      requireUserId(request),
      params.reference,
      body === undefined ? {} : body
    )));
  router.add("POST", "/api/bookings/:reference/cancel", async ({ request, params }) =>
    result(200, await cancelBooking(repository, requireUserId(request), params.reference)));

  return router;
}
