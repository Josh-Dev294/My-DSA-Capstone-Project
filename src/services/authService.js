import { DomainError } from "../domain/errors.js";
import { newId } from "../domain/ids.js";
import { hashPassword, verifyPassword } from "../lib/password.js";
import { signToken } from "../lib/token.js";

const ROLES = new Set(["attendee", "organizer", "staff"]);

function requireRecord(value) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new DomainError("Authentication details must be an object.", "VALIDATION");
  }
}

function normalizeEmail(email) {
  if (typeof email !== "string" || email.trim().length === 0) {
    throw new DomainError("Email must be a non-empty string.", "VALIDATION");
  }
  return email.trim().toLowerCase();
}

function publicUser(user) {
  return { id: user.id, email: user.email, role: user.role };
}

function normalizeSignupInput(repositoryOrDetails, maybeDetails) {
  if (maybeDetails === undefined) return [null, repositoryOrDetails];
  return [repositoryOrDetails, maybeDetails];
}

export async function signup(repositoryOrDetails, maybeDetails, maybeSecret) {
  const [repository, details] = normalizeSignupInput(repositoryOrDetails, maybeDetails);
  requireRecord(details);
  const email = normalizeEmail(details.email);
  const password = details.password;
  if (typeof password !== "string" || password.length < 8) {
    throw new DomainError("Password must be at least 8 characters.", "VALIDATION");
  }
  const role = details.role ?? "attendee";
  if (!ROLES.has(role)) {
    throw new DomainError("Role must be attendee, organizer or staff.", "VALIDATION");
  }

  if (await repository.getUserByEmail(email)) {
    throw new DomainError("An account with that email already exists.", "EMAIL_TAKEN");
  }

  const user = {
    id: newId(),
    email,
    role,
    passwordHash: hashPassword(password)
  };
  const created = await repository.createUser(user);
  const publicCreated = publicUser(created);
  const secret = typeof maybeSecret === "string"
    ? maybeSecret
    : (process.env.AUTH_SECRET ?? process.env.JWT_SECRET ?? "development-only-secret");
  const token = signToken({ sub: created.id, role: created.role, email: created.email }, secret);
  return { token, user: publicCreated };
}

export async function login(repositoryOrDetails, maybeDetails, maybeSecret) {
  const [repository, details] = normalizeSignupInput(repositoryOrDetails, maybeDetails);
  requireRecord(details);
  const email = normalizeEmail(details.email);
  const password = details.password;
  const invalid = () => new DomainError(
    "Email or password is invalid.",
    "INVALID_CREDENTIALS"
  );
  if (typeof password !== "string") throw invalid();
  const user = await repository.getUserByEmail(email);
  if (!user || !verifyPassword(password, user.passwordHash)) throw invalid();

  const secret = typeof maybeSecret === "string"
    ? maybeSecret
    : (process.env.AUTH_SECRET ?? process.env.JWT_SECRET ?? "development-only-secret");
  const token = signToken({ sub: user.id, role: user.role, email: user.email }, secret);
  return { token, user: publicUser(user) };
}

export async function getAuthenticatedUser(repository, payload) {
  if (payload === null || typeof payload !== "object") {
    throw new DomainError("A valid bearer token is required.", "UNAUTHENTICATED");
  }
  const user = await repository.getUserById(payload.sub);
  if (!user) throw new DomainError("A valid bearer token is required.", "UNAUTHENTICATED");
  return publicUser(user);
}

export async function signupUser(repository, details, secret) {
  return signup(repository, details, secret);
}

export async function loginUser(repository, details, secret) {
  return login(repository, details, secret);
}

export function createAuthService({ repository, secret }) {
  if (!repository) throw new TypeError("Auth repository is required.");
  return Object.freeze({
    signup: (details) => signup(repository, details, secret),
    login: (details) => login(repository, details, secret),
    me: (payload) => getAuthenticatedUser(repository, payload)
  });
}
