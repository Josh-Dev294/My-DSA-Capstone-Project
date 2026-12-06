import { DomainError } from "../domain/errors.js";
import { systemClock } from "../lib/clock.js";

export const WAITLIST_OFFER_DURATION_MS = 5 * 60 * 1000;

export async function offerFreedSeats(
  repository,
  tierId,
  quantity,
  {
    clock = systemClock,
    offerDurationMs = WAITLIST_OFFER_DURATION_MS
  } = {}
) {
  const offers = [];
  for (let seat = 0; seat < quantity; seat += 1) {
    const expiresAt = clock.now().getTime() + offerDurationMs;
    const offer = await repository.offerNextWaitlistEntry(tierId, expiresAt);
    if (!offer) break;
    offers.push(offer);
  }
  return offers;
}

export async function releaseBookingSeats(
  repository,
  booking,
  {
    expectedStatus,
    nextStatus,
    refundCents = 0,
    clock = systemClock,
    offerDurationMs
  }
) {
  if (typeof repository.compareAndSetBookingStatusAndRelease !== "function") {
    throw new DomainError(
      "The repository cannot atomically release booking seats.",
      "INTERNAL_SERVER_ERROR"
    );
  }
  const updatedBooking = await repository.compareAndSetBookingStatusAndRelease(
    booking.reference,
    expectedStatus,
    nextStatus,
    refundCents
  );
  if (!updatedBooking) return undefined;
  const offers = await offerFreedSeats(
    repository,
    booking.tierId,
    booking.quantity,
    { clock, offerDurationMs }
  );
  return { booking: updatedBooking, offers };
}
