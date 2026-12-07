import { createHmac, timingSafeEqual } from "node:crypto";
import { DomainError } from "../domain/errors.js";

function encode(value) {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

function decode(value) {
  return JSON.parse(Buffer.from(value, "base64url").toString("utf8"));
}

function requireSecret(secret) {
  if (typeof secret !== "string" || secret.trim().length === 0) {
    throw new DomainError("Ticket signing is unavailable.", "INVALID");
  }
  return secret;
}

export function signTicketToken(payload, secret) {
  requireSecret(secret);
  if (payload === null || typeof payload !== "object" || Array.isArray(payload)) {
    throw new DomainError("A valid ticket code is required.", "INVALID");
  }
  if (typeof payload.reference !== "string" || payload.reference.trim().length === 0) {
    throw new DomainError("A valid ticket code is required.", "INVALID");
  }
  if (!Number.isSafeInteger(payload.iat)) {
    throw new DomainError("A valid ticket code is required.", "INVALID");
  }
  const body = { reference: payload.reference, iat: payload.iat };
  const unsigned = `v1.${encode(body)}`;
  const signature = createHmac("sha256", requireSecret(secret)).update(unsigned).digest("base64url");
  return `${unsigned}.${signature}`;
}

export function verifyTicketToken(token, secret) {
  requireSecret(secret);
  if (typeof token !== "string") {
    throw new DomainError("Ticket code is invalid.", "INVALID");
  }
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== "v1") {
    throw new DomainError("Ticket code is invalid.", "INVALID");
  }
  try {
    const unsigned = `${parts[0]}.${parts[1]}`;
    const expected = createHmac("sha256", requireSecret(secret)).update(unsigned).digest();
    const actual = Buffer.from(parts[2], "base64url");
    if (expected.length !== actual.length || !timingSafeEqual(actual, expected)) {
      throw new Error("Invalid ticket signature");
    }
    const payload = decode(parts[1]);
    if (!payload || typeof payload.reference !== "string" ||
        !Number.isSafeInteger(payload.iat)) {
      throw new Error("Invalid ticket payload");
    }
    return { reference: payload.reference, iat: payload.iat };
  } catch (error) {
    if (error instanceof DomainError) throw error;
    throw new DomainError("Ticket code is invalid.", "INVALID");
  }
}

export const signTicket = signTicketToken;
export const verifyTicket = verifyTicketToken;
