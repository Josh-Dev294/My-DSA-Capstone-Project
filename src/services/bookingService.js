import { DomainError } from "../domain/errors.js";
import { assertTransition } from "../domain/bookingStateMachine.js";
import { calculateRefund } from "../domain/refundPolicy.js";
import { newId, newReference } from "../domain/ids.js";
import { systemClock } from "../lib/clock.js";
import { releaseBookingSeats } from "./seatService.js";
import { BOOKING_HOLD_DURATION_MS } from "./waitlistService.js";
import { signTicketToken } from "../lib/ticketToken.js";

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

async function getOwnedBooking(repository, attendeeId, reference, hiddenFromOthers = false) {
  const bookingReference = requireText(reference, "Booking reference");
  const booking = await repository.getBookingByReference(bookingReference);
  if (!booking) {
    throw new DomainError(`Booking ${bookingReference} was not found.`, "NOT_FOUND");
  }
  if (booking.attendeeId !== attendeeId) {
    if (hiddenFromOthers) {
      throw new DomainError(`Booking ${bookingReference} was not found.`, "NOT_FOUND");
    }
    throw new DomainError("Only the attendee who made this booking can change it.", "FORBIDDEN");
  }
  return booking;
}

function addTicketCode(booking, ticketSecret) {
  if (booking.status !== "paid" || !ticketSecret) return booking;
  return {
    ...booking,
    ticketCode: signTicketToken({
      reference: booking.reference,
      iat: Math.floor(Date.now() / 1000)
    }, ticketSecret)
  };
}

export async function getBooking(repository, attendeeId, reference, ticketSecret) {
  const ownerId = requireText(attendeeId, "Attendee id");
  const booking = await getOwnedBooking(repository, ownerId, reference, true);
  return addTicketCode(booking, ticketSecret);
}

export async function listBookings(repository, attendeeId, ticketSecret) {
  const ownerId = requireText(attendeeId, "Attendee id");
  if (typeof repository.listBookingsForAttendee !== "function") {
    throw new DomainError("The repository does not support listing bookings.", "INTERNAL_SERVER_ERROR");
  }
  const bookings = await repository.listBookingsForAttendee(ownerId);
  return bookings.map((booking) => addTicketCode(booking, ticketSecret));
}

export async function bookTickets(
  repository,
  attendeeId,
  details,
  { clock = systemClock, holdDurationMs = BOOKING_HOLD_DURATION_MS } = {}
) {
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
    status: "pending",
    holdExpiresAt: clock.now().getTime() + holdDurationMs
  };

  const reservedTier = await repository.reserveSeats(tierId, quantity);
  if (!reservedTier) {
    throw new DomainError("There are not enough seats remaining in this ticket tier.", "SOLD_OUT");
  }

  return repository.createBooking(booking);
}

export async function payForBooking(
  repository,
  paymentGateway,
  attendeeId,
  reference,
  options = {},
  clock = systemClock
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
  const holdExpired = Number.isFinite(booking.holdExpiresAt) &&
    booking.holdExpiresAt <= clock.now().getTime();
  if (booking.status === "cancelled" && holdExpired) {
    throw new DomainError("The booking hold has expired.", "BOOKING_EXPIRED");
  }
  if (booking.status === "pending" && holdExpired) {
    const expired = await releaseBookingSeats(repository, booking, {
      expectedStatus: "pending",
      nextStatus: "cancelled",
      clock
    });
    if (expired) {
      throw new DomainError("The booking hold has expired.", "BOOKING_EXPIRED");
    }
    const current = await repository.getBookingByReference(reference);
    if (current?.status === "paid") {
      throw new DomainError("Booking cannot be paid more than once.", "INVALID_TRANSITION");
    }
    throw new DomainError("The booking hold has expired.", "BOOKING_EXPIRED");
  }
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

export async function getRefundQuote(repository, attendeeId, reference, clock = systemClock) {
  const ownerId = requireText(attendeeId, "Attendee id");
  const booking = await getOwnedBooking(repository, ownerId, reference, true);
  if (booking.status === "pending") {
    return { reference: booking.reference, amountCents: 0, status: booking.status };
  }
  if (booking.status !== "paid") {
    throw new DomainError("Only active bookings can be cancelled.", "INVALID_TRANSITION");
  }
  const event = await repository.getEvent(booking.eventId);
  if (!event) throw new DomainError("The booking's event was not found.", "NOT_FOUND");
  return {
    reference: booking.reference,
    amountCents: calculateRefund({
      amountCents: booking.totalCents,
      startsAt: event.date,
      now: clock.now()
    }),
    status: booking.status
  };
}

export async function cancelBooking(
  repository,
  attendeeId,
  reference,
  paymentGateway,
  clock = systemClock
) {
  const ownerId = requireText(attendeeId, "Attendee id");
  const booking = await getOwnedBooking(repository, ownerId, reference, true);
  if (booking.status === "pending") {
    const cancelled = await releaseBookingSeats(repository, booking, {
      expectedStatus: "pending",
      nextStatus: "cancelled",
      clock
    });
    if (!cancelled) {
      throw new DomainError("Booking has already been cancelled.", "INVALID_TRANSITION");
    }
    return { ...cancelled.booking, refundCents: 0 };
  }
  if (booking.status !== "paid") {
    throw new DomainError("Only pending or paid bookings can be cancelled.", "INVALID_TRANSITION");
  }
  const event = await repository.getEvent(booking.eventId);
  if (!event) {
    throw new DomainError("The booking's event was not found.", "NOT_FOUND");
  }
  const refundCents = calculateRefund({
    amountCents: booking.totalCents,
    startsAt: event.date,
    now: clock.now()
  });
  const nextStatus = refundCents > 0 ? "refunded" : "cancelled";
  assertTransition(booking.status, nextStatus);
  const cancelled = await releaseBookingSeats(repository, booking, {
    expectedStatus: "paid",
    nextStatus,
    refundCents,
    clock
  });
  if (!cancelled) {
    throw new DomainError("Booking has already been cancelled.", "INVALID_TRANSITION");
  }
  if (!paymentGateway || typeof paymentGateway.refund !== "function") {
    throw new DomainError("The payment gateway cannot issue refunds.", "INTERNAL_SERVER_ERROR");
  }
  const refund = await paymentGateway.refund({
    reference: booking.reference,
    amountCents: refundCents
  });
  if (!refund || refund.success !== true) {
    throw new DomainError("The mock refund could not be completed.", "REFUND_FAILED");
  }
  return { ...cancelled.booking, refundCents };
}
