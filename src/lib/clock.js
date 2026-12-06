function toTimestamp(value) {
  const timestamp = value instanceof Date
    ? value.getTime()
    : typeof value === "number"
      ? value
      : Date.parse(value);
  if (!Number.isFinite(timestamp)) {
    throw new TypeError("Clock time must be a valid date or timestamp.");
  }
  return timestamp;
}

export function createClock(initialTime = Date.now()) {
  let timestamp = toTimestamp(initialTime);
  return Object.freeze({
    now: () => new Date(timestamp),
    set(value) {
      timestamp = toTimestamp(value);
      return new Date(timestamp);
    },
    advance(milliseconds) {
      if (!Number.isSafeInteger(milliseconds)) {
        throw new TypeError("Clock advance must be a whole number of milliseconds.");
      }
      timestamp += milliseconds;
      return new Date(timestamp);
    }
  });
}

export const systemClock = Object.freeze({
  now: () => new Date()
});
