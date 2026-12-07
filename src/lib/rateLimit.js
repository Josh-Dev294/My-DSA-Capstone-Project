import { DomainError } from "../domain/errors.js";

export function createRateLimiter({ limit = 10, windowMs = 60_000 } = {}) {
  if (!Number.isSafeInteger(limit) || limit < 1) {
    throw new DomainError("Rate limit must be a positive whole number.", "VALIDATION");
  }
  if (!Number.isSafeInteger(windowMs) || windowMs < 1) {
    throw new DomainError("Rate-limit window must be a positive whole number.", "VALIDATION");
  }
  const hits = new Map();
  return Object.freeze({
    consume(key) {
      const now = Date.now();
      const bucketKey = String(key);
      const bucket = hits.get(bucketKey);
      if (!bucket || bucket.resetAt <= now) {
        hits.set(bucketKey, { count: 1, resetAt: now + windowMs });
        return true;
      }
      if (bucket.count >= limit) return false;
      bucket.count += 1;
      return true;
    },
    reset(key) {
      hits.delete(String(key));
    }
  });
}

export const createRateLimit = createRateLimiter;
