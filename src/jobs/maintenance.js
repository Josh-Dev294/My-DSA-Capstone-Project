import { DomainError } from "../domain/errors.js";
import { systemClock } from "../lib/clock.js";
import { releaseBookingSeats } from "../services/seatService.js";
import { BOOKING_HOLD_DURATION_MS } from "../services/waitlistService.js";
import { WAITLIST_OFFER_DURATION_MS, offerFreedSeats } from "../services/seatService.js";

export async function runMaintenance({
  repository,
  clock = systemClock,
  holdDurationMs = BOOKING_HOLD_DURATION_MS,
  offerDurationMs = WAITLIST_OFFER_DURATION_MS
}) {
  if (!repository) throw new TypeError("Maintenance requires a repository.");
  const now = clock.now();
  let expiredBookings = 0;
  let expiredOffers = 0;

  const pendingBookings = await repository.listExpiredPendingBookings(now);
  for (const booking of pendingBookings) {
    const result = await releaseBookingSeats(repository, booking, {
      expectedStatus: "pending",
      nextStatus: "cancelled",
      clock,
      offerDurationMs
    });
    if (result) expiredBookings += 1;
  }

  const offers = await repository.listExpiredWaitlistOffers(now);
  for (const offer of offers) {
    const expired = await repository.expireWaitlistOffer(offer.id, now);
    if (expired) {
      expiredOffers += 1;
      await offerFreedSeats(repository, offer.tierId, 1, {
        clock,
        offerDurationMs
      });
    }
  }

  return { expiredBookings, expiredOffers, holdDurationMs };
}

export function startMaintenance({
  repository,
  clock = systemClock,
  intervalMs = 30_000,
  onError = (error) => console.error("Maintenance job failed:", error)
}) {
  if (!Number.isSafeInteger(intervalMs) || intervalMs < 1) {
    throw new DomainError("Maintenance interval must be a positive whole number.", "VALIDATION");
  }
  const timer = setInterval(() => {
    runMaintenance({ repository, clock }).catch(onError);
  }, intervalMs);
  timer.unref?.();
  return timer;
}
