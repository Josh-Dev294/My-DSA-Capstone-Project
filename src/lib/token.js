import { createHmac, timingSafeEqual } from "node:crypto";
import { DomainError } from "../domain/errors.js";

function encodeJson(value) {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

function decodeJson(value) {
  return JSON.parse(Buffer.from(value, "base64url").toString("utf8"));
}

export function signToken(payload, secret, options = {}) {
  if (payload === null || typeof payload !== "object" || Array.isArray(payload)) {
    throw new TypeError("Token payload must be an object.");
  }
  if (typeof secret !== "string" || secret.length === 0) {
    throw new TypeError("Token secret must be a non-empty string.");
  }

  const expiresInSeconds = typeof options === "number"
    ? options
    : (options.expiresInSeconds ?? options.expiresIn ?? 3600);
  const now = typeof options.now === "number"
    ? options.now
    : Math.floor(Date.now() / 1000);
  const header = { alg: "HS256", typ: "JWT" };
  const body = {
    ...payload,
    iat: payload.iat ?? now,
    exp: payload.exp ?? (now + expiresInSeconds)
  };
  const unsigned = `${encodeJson(header)}.${encodeJson(body)}`;
  const signature = createHmac("sha256", secret).update(unsigned).digest("base64url");
  return `${unsigned}.${signature}`;
}

export const sign = signToken;

export function verifyToken(token, secret) {
  if (typeof token !== "string" || typeof secret !== "string" || secret.length === 0) {
    throw new DomainError("A valid bearer token is required.", "UNAUTHENTICATED");
  }

  const parts = token.split(".");
  if (parts.length !== 3) {
    throw new DomainError("A valid bearer token is required.", "UNAUTHENTICATED");
  }

  try {
    const header = decodeJson(parts[0]);
    const payload = decodeJson(parts[1]);
    if (header.alg !== "HS256") {
      throw new Error("Invalid algorithm");
    }
    const unsigned = `${parts[0]}.${parts[1]}`;
    const expected = createHmac("sha256", secret).update(unsigned).digest();
    const actual = Buffer.from(parts[2], "base64url");
    if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
      throw new Error("Invalid signature");
    }
    if (!payload.exp || typeof payload.exp !== "number" ||
        payload.exp <= Math.floor(Date.now() / 1000)) {
      throw new Error("Expired token");
    }
    return payload;
  } catch {
    throw new DomainError("A valid bearer token is required.", "UNAUTHENTICATED");
  }
}

export const verify = verifyToken;
