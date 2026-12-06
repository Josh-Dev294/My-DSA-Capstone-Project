import { DomainError } from "../domain/errors.js";
import { verifyToken } from "../lib/token.js";

export function requireUser(request, secret) {
  const authorization = request?.headers?.authorization;
  if (typeof authorization !== "string") {
    throw new DomainError("A bearer token is required.", "UNAUTHENTICATED");
  }
  const match = /^Bearer\s+(.+)$/i.exec(authorization.trim());
  if (!match) {
    throw new DomainError("A bearer token is required.", "UNAUTHENTICATED");
  }
  const payload = verifyToken(match[1].trim(), secret);
  if (typeof payload.sub !== "string" || payload.sub.trim().length === 0) {
    throw new DomainError("A valid bearer token is required.", "UNAUTHENTICATED");
  }
  return payload;
}

export function requireRole(payload, roles) {
  const allowed = Array.isArray(roles) ? roles : [roles];
  if (!allowed.includes(payload?.role)) {
    throw new DomainError("You do not have permission to perform this action.", "FORBIDDEN");
  }
  return payload;
}
