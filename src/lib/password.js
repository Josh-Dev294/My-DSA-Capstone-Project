import {
  randomBytes,
  scryptSync,
  timingSafeEqual
} from "node:crypto";

const KEY_LENGTH = 64;

export function hashPassword(password) {
  if (typeof password !== "string" || password.length === 0) {
    throw new TypeError("Password must be a non-empty string.");
  }
  const salt = randomBytes(16).toString("hex");
  const digest = scryptSync(password, salt, KEY_LENGTH);
  return `${salt}:${digest.toString("hex")}`;
}

export function verifyPassword(password, storedHash, suppliedSalt) {
  if (typeof password !== "string" || typeof storedHash !== "string") return false;

  let salt;
  let digest;
  if (suppliedSalt !== undefined) {
    if (typeof suppliedSalt !== "string") return false;
    salt = suppliedSalt;
    digest = storedHash;
  } else {
    const separator = storedHash.indexOf(":");
    if (separator <= 0) return false;
    salt = storedHash.slice(0, separator);
    digest = storedHash.slice(separator + 1);
  }

  try {
    const actual = scryptSync(password, salt, KEY_LENGTH);
    const expected = Buffer.from(digest, "hex");
    return expected.length === actual.length && timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}
