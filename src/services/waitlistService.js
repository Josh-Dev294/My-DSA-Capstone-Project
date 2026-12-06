import { DomainError } from "../domain/errors.js";
import { newId, newReference } from "../domain/ids.js";
import { systemClock } from "../lib/clock.js";
import {
  offerFreedSeats,
  WAITLIST_OFFER_DURATION_MS
} from "./seatService.js";

export const BOOKING_HOLD_DURATION_MS = 10 * 60 * 1000;

function requireRecord(value, label) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new DomainError(`${label} must be an object.`, "VALIDATION");
  }
}

export async function joinWaitlist(
  repository,
  attendeeId,
  details,
  { clock = systemClock } = {}
) {
  requireRecord(details, "Waitlist details");
  if (typeof attendeeId !== "string" || attendeeId.trim().length === 0) {
    throw new DomainError("Attendee id must be a non-empty string.", "VALIDATION");
  }
  const event = await repository.getEvent(details.eventId);
  if (!event || event.status !== "published") {
    throw new DomainError("The published event was not found.", "NOT_FOUND");
  }
  const tier = await repository.getTier(details.tierId);
  if (!tier || tier.eventId !== event.id) {
    throw new DomainError("Ticket tier was not found for this event.", "NOT_FOUND");
  }
  if (await repository.findActiveWaitlistEntry(tier.id, attendeeId)) {
    throw new DomainError("You are already on this waitlist.", "ALREADY_ON_WAITLIST");
  }
  if (tier.sold < tier.capacity) {
    throw new DomainError("This ticket tier still has seats available.", "NOT_SOLD_OUT");
  }
  return repository.createWaitlistEntry({
    id: newId(),
    eventId: event.id,
    tierId: tier.id,
    attendeeId,
    createdAt: clock.now().getTime(),
    status: "waiting"
  });
}

export async function listWaitlistOffers(
  repository,
  attendeeId,
  { clock = systemClock, offerDurationMs = WAITLIST_OFFER_DURATION_MS } = {}
) {
  const now = clock.now();
  const offers = await repository.listWaitlistOffers(attendeeId);
  for (const offer of offers) {
    if (offer.offerExpiresAt <= now.getTime()) {
      const expired = await repository.expireWaitlistOffer(offer.id, now);
      if (expired) {
        await offerFreedSeats(repository, offer.tierId, 1, {
          clock,
          offerDurationMs
        });
      }
    }
  }
  return repository.listWaitlistOffers(attendeeId);
}

async function newBooking(repository, entry, tier, attendeeId, now, holdDurationMs) {
  let reference = newReference();
  while (await repository.getBookingByReference(reference)) {
    reference = newReference();
  }
  return {
    id: newId(),
    reference,
    eventId: entry.eventId,
    tierId: entry.tierId,
    attendeeId,
    quantity: 1,
    totalCents: tier.priceCents,
    status: "pending",
    holdExpiresAt: now.getTime() + holdDurationMs
  };
}

export async function acceptWaitlistOffer(
  repository,
  attendeeId,
  entryId,
  {
    clock = systemClock,
    holdDurationMs = BOOKING_HOLD_DURATION_MS,
    offerDurationMs = WAITLIST_OFFER_DURATION_MS
  } = {}
) {
  const entry = await repository.getWaitlistEntry(entryId);
  if (!entry || entry.attendeeId !== attendeeId) {
    throw new DomainError("Waitlist offer was not found.", "NOT_FOUND");
  }
  if (entry.status === "expired") {
    throw new DomainError("The waitlist offer has expired.", "OFFER_EXPIRED");
  }
  if (entry.status !== "offered") {
    throw new DomainError("Waitlist entry does not have an active offer.", "INVALID_STATE");
  }

  const now = clock.now();
  const tier = await repository.getTier(entry.tierId);
  if (!tier) {
    throw new DomainError("The offered ticket tier was not found.", "NOT_FOUND");
  }
  const booking = await newBooking(repository, entry, tier, attendeeId, now, holdDurationMs);
  const result = await repository.acceptWaitlistOffer(
    entryId,
    attendeeId,
    now,
    booking
  );
  if (result.expired) {
    await offerFreedSeats(repository, entry.tierId, 1, { clock, offerDurationMs });
    throw new DomainError("The waitlist offer has expired.", "OFFER_EXPIRED");
  }
  return result.booking;
}
