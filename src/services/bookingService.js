import { DomainError } from "../domain/errors.js";
import { assertTransition } from "../domain/bookingStateMachine.js";
import { newId, newReference } from "../domain/ids.js";

function requireText(value, label) {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new DomainError(`${label} must be a non-empty string.`, "VALIDATION");
  }
  return value.trim();
}

function requireRecord(value, label) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new DomainError(`${label} must be an object.`, "VALIDATION");
  }
}

async function getOwnedBooking(repository, attendeeId, reference) {
  const bookingReference = requireText(reference, "Booking reference");
  const booking = await repository.getBookingByReference(bookingReference);
  if (!booking) {
    throw new DomainError(`Booking ${bookingReference} was not found.`, "NOT_FOUND");
  }
  if (booking.attendeeId !== attendeeId) {
    throw new DomainError("Only the attendee who made this booking can change it.", "FORBIDDEN");
  }
  return booking;
}

export async function bookTickets(repository, attendeeId, details) {
  const ownerId = requireText(attendeeId, "Attendee id");
  requireRecord(details, "Booking details");
  const eventId = requireText(details.eventId, "Event id");
  const tierId = requireText(details.tierId, "Tier id");
  const event = await repository.getEvent(eventId);
  if (!event) {
    throw new DomainError(`Event ${eventId} was not found.`, "NOT_FOUND");
  }
  if (event.status !== "published") {
    throw new DomainError("Tickets can only be booked for published events.", "INVALID_STATE");
  }

  const tier = await repository.getTier(tierId);
  if (!tier || tier.eventId !== eventId) {
    throw new DomainError(`Tier ${tierId} was not found for this event.`, "NOT_FOUND");
  }
  const quantity = details.quantity;
  if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 10) {
    throw new DomainError("A booking must contain from 1 to 10 tickets.", "VALIDATION");
  }
  if (!Number.isSafeInteger(tier.priceCents) || tier.priceCents < 0) {
    throw new DomainError("Tier price must be a non-negative whole number of cents.", "VALIDATION");
  }

  const seatsLeft = tier.capacity - tier.sold;
  if (seatsLeft < quantity) {
    throw new DomainError(`Only ${seatsLeft} seat(s) remain in this tier.`, "SOLD_OUT");
  }

  const totalCents = tier.priceCents * quantity;
  if (!Number.isSafeInteger(totalCents)) {
    throw new DomainError("Booking total exceeds the supported whole-cent amount.", "VALIDATION");
  }

  let reference = newReference();
  while (await repository.getBookingByReference(reference)) {
    reference = newReference();
  }

  const booking = {
    id: newId(),
    reference,
    eventId,
    tierId,
    attendeeId: ownerId,
    quantity,
    totalCents,
    status: "pending"
  };

  tier.sold += quantity;
  await repository.saveTier(tier);
  return repository.createBooking(booking);
}

export async function payForBooking(
  repository,
  paymentGateway,
  attendeeId,
  reference,
  options = {}
) {
  const ownerId = requireText(attendeeId, "Attendee id");
  requireRecord(options, "Payment details");
  if (
    options.simulateDecline !== undefined &&
    typeof options.simulateDecline !== "boolean"
  ) {
    throw new DomainError("simulateDecline must be a boolean.", "VALIDATION");
  }

  const booking = await getOwnedBooking(repository, ownerId, reference);
  assertTransition(booking.status, "paid");

  const result = await paymentGateway.charge({
    decline: options.simulateDecline ?? false
  });
  if (!result || result.success !== true) {
    throw new DomainError("The mock payment was declined.", "PAYMENT_DECLINED");
  }

  booking.status = "paid";
  return repository.saveBooking(booking);
}

export async function cancelBooking(repository, attendeeId, reference) {
  const ownerId = requireText(attendeeId, "Attendee id");
  const booking = await getOwnedBooking(repository, ownerId, reference);
  if (booking.status !== "pending") {
    throw new DomainError("Only unpaid bookings can be cancelled in this build.", "INVALID_TRANSITION");
  }
  assertTransition(booking.status, "cancelled");

  const tier = await repository.getTier(booking.tierId);
  if (!tier) {
    throw new DomainError("The booking's ticket tier was not found.", "NOT_FOUND");
  }
  if (tier.sold < booking.quantity) {
    throw new DomainError("Booking quantity exceeds the tier's sold count.", "INVALID_STATE");
  }

  tier.sold -= booking.quantity;
  booking.status = "cancelled";
  await repository.saveTier(tier);
  return repository.saveBooking(booking);
}
