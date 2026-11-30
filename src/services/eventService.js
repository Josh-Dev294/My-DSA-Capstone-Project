import { DomainError } from "../domain/errors.js";
import { newId } from "../domain/ids.js";
import { searchEvents as searchEventSummaries } from "../domain/eventSearch.js";

function requireRecord(value, label) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new DomainError(`${label} must be an object.`, "VALIDATION");
  }
}

function requireText(value, label) {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new DomainError(`${label} must be a non-empty string.`, "VALIDATION");
  }
  return value.trim();
}

function requireDate(value) {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2}))?$/.test(value) ||
    !Number.isFinite(Date.parse(value))
  ) {
    throw new DomainError("Event date must be a valid ISO date string.", "VALIDATION");
  }

  const [year, month, day] = value.slice(0, 10).split("-").map(Number);
  const parsedDate = new Date(Date.UTC(year, month - 1, day));
  if (
    parsedDate.getUTCFullYear() !== year ||
    parsedDate.getUTCMonth() !== month - 1 ||
    parsedDate.getUTCDate() !== day
  ) {
    throw new DomainError("Event date must be a valid ISO date string.", "VALIDATION");
  }
}

async function getOwnedEvent(repository, organizerId, eventId) {
  const eventKey = requireText(eventId, "Event id");
  const event = await repository.getEvent(eventKey);
  if (!event) {
    throw new DomainError(`Event ${eventKey} was not found.`, "NOT_FOUND");
  }
  if (event.organizerId !== organizerId) {
    throw new DomainError("Only the event organizer can change this event.", "FORBIDDEN");
  }
  return event;
}

export async function createEvent(repository, organizerId, details) {
  const ownerId = requireText(organizerId, "Organizer id");
  requireRecord(details, "Event details");

  const title = requireText(details.title, "Event title");
  const city = requireText(details.city, "Event city");
  const venue = requireText(details.venue, "Event venue");
  const date = requireText(details.date, "Event date");
  requireDate(date);

  return repository.createEvent({
    id: newId(),
    organizerId: ownerId,
    title,
    city,
    venue,
    date,
    status: "draft"
  });
}

export async function addTicketTier(repository, organizerId, eventId, details) {
  const ownerId = requireText(organizerId, "Organizer id");
  const event = await getOwnedEvent(repository, ownerId, eventId);
  if (event.status !== "draft") {
    throw new DomainError("Ticket tiers can only be added to draft events.", "INVALID_STATE");
  }
  requireRecord(details, "Tier details");

  const name = requireText(details.name, "Tier name");
  if (!Number.isSafeInteger(details.priceCents) || details.priceCents < 0) {
    throw new DomainError("Tier price must be a non-negative whole number of cents.", "VALIDATION");
  }
  if (!Number.isSafeInteger(details.capacity) || details.capacity <= 0) {
    throw new DomainError("Tier capacity must be a positive whole number.", "VALIDATION");
  }

  return repository.createTier({
    id: newId(),
    eventId: event.id,
    name,
    priceCents: details.priceCents,
    capacity: details.capacity,
    sold: 0
  });
}

export async function publishEvent(repository, organizerId, eventId) {
  const event = await getOwnedEvent(
    repository,
    requireText(organizerId, "Organizer id"),
    eventId
  );
  if (event.status !== "draft") {
    throw new DomainError("Only a draft event can be published.", "INVALID_STATE");
  }
  const tiers = await repository.listTiersForEvent(event.id);
  if (tiers.length === 0) {
    throw new DomainError("An event must have at least one ticket tier before publishing.", "INVALID_STATE");
  }

  event.status = "published";
  return repository.saveEvent(event);
}

export async function unpublishEvent(repository, organizerId, eventId) {
  const event = await getOwnedEvent(
    repository,
    requireText(organizerId, "Organizer id"),
    eventId
  );
  if (event.status !== "published") {
    throw new DomainError("Only a published event can be unpublished.", "INVALID_STATE");
  }

  event.status = "draft";
  return repository.saveEvent(event);
}

export async function searchEvents(repository, criteria = {}, sortBy = "date") {
  const events = await repository.listEvents();
  const summaries = await Promise.all(events
    .filter((event) => event.status === "published")
    .map(async (event) => ({
      ...event,
      tiers: await repository.listTiersForEvent(event.id)
    })));

  return searchEventSummaries(summaries, criteria, sortBy);
}
