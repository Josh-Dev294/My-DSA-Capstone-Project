import test from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../src/http/app.js";
import { signToken, verifyToken } from "../src/lib/token.js";
import { hashPassword, verifyPassword } from "../src/lib/password.js";

const SECRET = "build-7-test-secret";

async function withApi(action) {
  const server = createApp({ authSecret: SECRET });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  try {
    await action(`http://127.0.0.1:${server.address().port}`);
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  }
}

async function request(baseUrl, route, { method = "GET", token, body } = {}) {
  const headers = {};
  if (token) headers.authorization = `Bearer ${token}`;
  if (body !== undefined) headers["content-type"] = "application/json";
  const response = await fetch(new URL(route, baseUrl), {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  return { status: response.status, body: await response.json() };
}

test("passwords are hashed and verified without exposing the password", () => {
  const stored = hashPassword("correct horse");
  assert.notEqual(stored, "correct horse");
  assert.equal(stored.includes("correct horse"), false);
  assert.equal(verifyPassword("correct horse", stored), true);
  assert.equal(verifyPassword("wrong", stored), false);
});

test("Build 7 supports signup, login, roles, bad tokens, and attendee privacy", async () => {
  await withApi(async (baseUrl) => {
    const shortPassword = await request(baseUrl, "/api/auth/signup", {
      method: "POST",
      body: { email: "new@example.com", password: "short", role: "attendee" }
    });
    assert.equal(shortPassword.status, 400);
    assert.equal(shortPassword.body.error.code, "VALIDATION");

    const organizer = await request(baseUrl, "/api/auth/signup", {
      method: "POST",
      body: { email: "owner@example.com", password: "password123", role: "organizer" }
    });
    assert.equal(organizer.status, 201);
    assert.equal(organizer.body.user.password, undefined);
    assert.equal(organizer.body.user.passwordHash, undefined);

    const organizerB = await request(baseUrl, "/api/auth/signup", {
      method: "POST",
      body: { email: "owner-b@example.com", password: "password123", role: "organizer" }
    });
    assert.equal(organizerB.status, 201);

    const attendeeA = await request(baseUrl, "/api/auth/signup", {
      method: "POST",
      body: { email: "a@example.com", password: "password123", role: "attendee" }
    });
    const attendeeB = await request(baseUrl, "/api/auth/signup", {
      method: "POST",
      body: { email: "b@example.com", password: "password123", role: "attendee" }
    });
    const attendeeAToken = attendeeA.body.token;
    const attendeeBToken = attendeeB.body.token;

    const repeated = await request(baseUrl, "/api/auth/signup", {
      method: "POST",
      body: { email: "owner@example.com", password: "password123", role: "organizer" }
    });
    assert.equal(repeated.status, 409);
    assert.equal(repeated.body.error.code, "EMAIL_TAKEN");

    const badLogin = await request(baseUrl, "/api/auth/login", {
      method: "POST",
      body: { email: "a@example.com", password: "wrongpass" }
    });
    assert.equal(badLogin.status, 401);
    assert.equal(badLogin.body.error.code, "INVALID_CREDENTIALS");

    const badToken = await request(baseUrl, "/api/auth/me", {
      token: "not.a.token"
    });
    assert.equal(badToken.status, 401);
    assert.equal(badToken.body.error.code, "UNAUTHENTICATED");

    assert.throws(
      () => verifyToken(signToken({ sub: "u1", role: "attendee", exp: 1 }, SECRET), SECRET),
      (error) => error.code === "UNAUTHENTICATED"
    );

    const wrongRole = await request(baseUrl, "/api/events", {
      method: "POST",
      token: attendeeAToken,
      body: { title: "No", city: "Lagos", venue: "Hall", date: "2027-01-01" }
    });
    assert.equal(wrongRole.status, 403);
    assert.equal(wrongRole.body.error.code, "FORBIDDEN");

    const event = await request(baseUrl, "/api/events", {
      method: "POST",
      token: organizer.body.token,
      body: { title: "Private Show", city: "Lagos", venue: "Hall", date: "2027-01-01" }
    });
    assert.equal(event.status, 201);
    const tier = await request(baseUrl, `/api/events/${event.body.id}/tiers`, {
      method: "POST",
      token: organizer.body.token,
      body: { name: "General", priceCents: 1000, capacity: 5 }
    });
    assert.equal(tier.status, 201);
    await request(baseUrl, `/api/events/${event.body.id}/publish`, {
      method: "POST",
      token: organizer.body.token
    });

    const wrongOrganizer = await request(
      baseUrl,
      `/api/events/${event.body.id}/unpublish`,
      { method: "POST", token: organizerB.body.token }
    );
    assert.equal(wrongOrganizer.status, 403);
    assert.equal(wrongOrganizer.body.error.code, "FORBIDDEN");

    const booking = await request(baseUrl, "/api/bookings", {
      method: "POST",
      token: attendeeAToken,
      body: { eventId: event.body.id, tierId: tier.body.id, quantity: 1 }
    });
    assert.equal(booking.status, 201);

    const privateBooking = await request(
      baseUrl,
      `/api/bookings/${booking.body.reference}`,
      { token: attendeeBToken }
    );
    assert.equal(privateBooking.status, 404);
    assert.equal(privateBooking.body.error.code, "NOT_FOUND");

    const ownList = await request(baseUrl, "/api/bookings", { token: attendeeAToken });
    assert.equal(ownList.status, 200);
    assert.equal(ownList.body.length, 1);
  });
});
