import { DomainError } from "./errors.js";

const DAY_MS = 24 * 60 * 60 * 1000;

function timestamp(value, label) {
  const result = value instanceof Date
    ? value.getTime()
    : typeof value === "number"
      ? value
      : typeof value === "string"
        ? Date.parse(value)
        : NaN;
  if (!Number.isFinite(result)) {
    throw new DomainError(`${label} must be a valid date.`, "VALIDATION");
  }
  return result;
}

export function calculateRefund({ amountCents, startsAt, now }) {
  if (!Number.isSafeInteger(amountCents) || amountCents < 0) {
    throw new DomainError("Refund amount must be a non-negative whole number of cents.", "VALIDATION");
  }
  const startTime = timestamp(startsAt, "Event start");
  const nowTime = timestamp(now, "Current time");
  const timeUntilStart = startTime - nowTime;

  if (timeUntilStart <= 0) {
    throw new DomainError("An event that has started cannot be cancelled.", "EVENT_STARTED");
  }
  if (timeUntilStart >= 7 * DAY_MS) return amountCents;
  if (timeUntilStart >= 2 * DAY_MS) return Math.floor(amountCents * 0.5);
  return 0;
}
