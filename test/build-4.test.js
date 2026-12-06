import test from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../src/http/app.js";

const tokenCache = new Map();

async function withApiServer(action) {
  const paymentCalls = [];
  const paymentGateway = {
    async charge(options) {
      paymentCalls.push(structuredClone(options));
      return { success: !options.decline };
    },
    async refund() {
      return { success: true };
    }
  };
  const server = createApp({ paymentGateway });

  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });

  try {
    const address = server.address();
    await action(`http://127.0.0.1:${address.port}`, paymentCalls);
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  }
}

async function request(baseUrl, route, {
  method = "GET",
  userId,
  body
} = {}) {
  const headers = {};
  if (body !== undefined) headers["content-type"] = "application/json";

  if (userId !== undefined) {
    const cacheKey = `${baseUrl}:${userId}`;
    let token = tokenCache.get(cacheKey);
    if (!token) {
      const role = userId.startsWith("organizer") ? "organizer" : "attendee";
      const email = `${userId}@example.com`;
      const signupResponse = await fetch(new URL("/api/auth/signup", baseUrl), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, password: "password123", role })
      });
      const signup = await signupResponse.json();
      if (signupResponse.status !== 201) throw new Error(signup.error.message);
      token = signup.token;
      tokenCache.set(cacheKey, token);
    }
    headers.authorization = `Bearer ${token}`;
  }

  const response = await fetch(new URL(route, baseUrl), {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  return { status: response.status, body: await response.json() };
}

function assertApiError(response, status, code) {
  assert.equal(response.status, status);
  assert.deepEqual(Object.keys(response.body), ["error"]);
  assert.deepEqual(Object.keys(response.body.error), ["code", "message"]);
  assert.equal(response.body.error.code, code);
  assert.equal(typeof response.body.error.message, "string");
}

test("Build 4 API supports event lifecycle, search, booking, payment, and cancellation", async () => {
  await withApiServer(async (baseUrl, paymentCalls) => {
    const missingIdentity = await request(baseUrl, "/api/events", {
      method: "POST",
      body: {
        title: "Lagos Jazz Night",
        city: "Lagos",
        venue: "Main Hall",
        date: "2027-05-01"
      }
    });
    assertApiError(missingIdentity, 401, "UNAUTHENTICATED");

    const invalidEvent = await request(baseUrl, "/api/events", {
      method: "POST",
      userId: "organizer-1",
      body: {
        title: "Invalid date",
        city: "Lagos",
        venue: "Main Hall",
        date: "2027-02-30"
      }
    });
    assertApiError(invalidEvent, 400, "VALIDATION");

    const created = await request(baseUrl, "/api/events", {
      method: "POST",
      userId: "organizer-1",
      body: {
        title: "Lagos Jazz Night",
        city: "Lagos",
        venue: "Main Hall",
        date: "2027-05-01T19:00:00.000Z"
      }
    });
    assert.equal(created.status, 201);
    assert.equal(created.body.status, "draft");
    const eventId = created.body.id;

    const noTierEvent = await request(baseUrl, "/api/events", {
      method: "POST",
      userId: "organizer-1",
      body: {
        title: "No tickets yet",
        city: "Lagos",
        venue: "Side Hall",
        date: "2027-05-03"
      }
    });
    const blockedPublish = await request(
      baseUrl,
      `/api/events/${noTierEvent.body.id}/publish`,
      { method: "POST", userId: "organizer-1" }
    );
    assertApiError(blockedPublish, 409, "INVALID_STATE");

    const wrongOwnerTier = await request(baseUrl, `/api/events/${eventId}/tiers`, {
      method: "POST",
      userId: "organizer-2",
      body: { name: "General", priceCents: 1250, capacity: 4 }
    });
    assertApiError(wrongOwnerTier, 403, "FORBIDDEN");

    const invalidTier = await request(baseUrl, `/api/events/${eventId}/tiers`, {
      method: "POST",
      userId: "organizer-1",
      body: { name: "General", priceCents: 12.5, capacity: 4 }
    });
    assertApiError(invalidTier, 400, "VALIDATION");

    const tierResponse = await request(baseUrl, `/api/events/${eventId}/tiers`, {
      method: "POST",
      userId: "organizer-1",
      body: { name: "General", priceCents: 1250, capacity: 4 }
    });
    assert.equal(tierResponse.status, 201);
    const tierId = tierResponse.body.id;

    const secondEvent = await request(baseUrl, "/api/events", {
      method: "POST",
      userId: "organizer-1",
      body: {
        title: "Abuja Jazz Matinee",
        city: "Abuja",
        venue: "City Hall",
        date: "2027-05-02T12:00:00.000Z"
      }
    });
    const secondTier = await request(baseUrl, `/api/events/${secondEvent.body.id}/tiers`, {
      method: "POST",
      userId: "organizer-1",
      body: { name: "General", priceCents: 2500, capacity: 2 }
    });

    for (const id of [eventId, secondEvent.body.id]) {
      const published = await request(baseUrl, `/api/events/${id}/publish`, {
        method: "POST",
        userId: "organizer-1"
      });
      assert.equal(published.status, 200);
      assert.equal(published.body.status, "published");
    }

    const matchingEvents = await request(
      baseUrl,
      "/api/events?q=JAZZ&city=lagos&from=2027-05-01&to=2027-05-01&maxPriceCents=2000&onlyAvailable=true&sortBy=price"
    );
    assert.equal(matchingEvents.status, 200);
    assert.deepEqual(matchingEvents.body.map((event) => event.id), [eventId]);

    const dateOrdered = await request(baseUrl, "/api/events?sortBy=date");
    assert.deepEqual(dateOrdered.body.map((event) => event.id), [
      eventId,
      secondEvent.body.id
    ]);

    const priceOrdered = await request(baseUrl, "/api/events?sortBy=price");
    assert.deepEqual(priceOrdered.body.map((event) => event.id), [
      eventId,
      secondEvent.body.id
    ]);

    const availabilityOrdered = await request(baseUrl, "/api/events?sortBy=availability");
    assert.equal(availabilityOrdered.body[0].id, eventId);

    const invalidSort = await request(baseUrl, "/api/events?sortBy=unknown");
    assertApiError(invalidSort, 400, "VALIDATION");
    const invalidPrice = await request(baseUrl, "/api/events?maxPriceCents=");
    assertApiError(invalidPrice, 400, "VALIDATION");

    const bookingResponse = await request(baseUrl, "/api/bookings", {
      method: "POST",
      userId: "attendee-1",
      body: { eventId, tierId, quantity: 2 }
    });
    assert.equal(bookingResponse.status, 201);
    assert.equal(bookingResponse.body.status, "pending");
    assert.equal(bookingResponse.body.totalCents, 2500);
    const reference = bookingResponse.body.reference;

    const soldOut = await request(baseUrl, "/api/bookings", {
      method: "POST",
      userId: "attendee-1",
      body: { eventId, tierId, quantity: 3 }
    });
    assertApiError(soldOut, 409, "SOLD_OUT");

    const invalidQuantity = await request(baseUrl, "/api/bookings", {
      method: "POST",
      userId: "attendee-1",
      body: { eventId, tierId, quantity: 0 }
    });
    assertApiError(invalidQuantity, 400, "VALIDATION");

    const wrongAttendee = await request(baseUrl, `/api/bookings/${reference}/pay`, {
      method: "POST",
      userId: "attendee-2",
      body: {}
    });
    assertApiError(wrongAttendee, 403, "FORBIDDEN");
    assert.equal(paymentCalls.length, 0);

    const declined = await request(baseUrl, `/api/bookings/${reference}/pay`, {
      method: "POST",
      userId: "attendee-1",
      body: { simulateDecline: true, cardNumber: "test-only" }
    });
    assertApiError(declined, 402, "PAYMENT_DECLINED");
    assert.deepEqual(paymentCalls, [{ decline: true }]);

    const paid = await request(baseUrl, `/api/bookings/${reference}/pay`, {
      method: "POST",
      userId: "attendee-1",
      body: { simulateDecline: false }
    });
    assert.equal(paid.status, 200);
    assert.equal(paid.body.status, "paid");
    assert.equal(paymentCalls.length, 2);

    const repeatedPayment = await request(baseUrl, `/api/bookings/${reference}/pay`, {
      method: "POST",
      userId: "attendee-1",
      body: {}
    });
    assertApiError(repeatedPayment, 409, "INVALID_TRANSITION");
    assert.equal(paymentCalls.length, 2);

    const paidCancellation = await request(baseUrl, `/api/bookings/${reference}/cancel`, {
      method: "POST",
      userId: "attendee-1"
    });
    assert.equal(paidCancellation.status, 200);
    assert.equal(paidCancellation.body.status, "refunded");

    const pendingBooking = await request(baseUrl, "/api/bookings", {
      method: "POST",
      userId: "attendee-1",
      body: { eventId, tierId, quantity: 1 }
    });
    const cancelled = await request(
      baseUrl,
      `/api/bookings/${pendingBooking.body.reference}/cancel`,
      { method: "POST", userId: "attendee-1" }
    );
    assert.equal(cancelled.status, 200);
    assert.equal(cancelled.body.status, "cancelled");

    const payCancelled = await request(
      baseUrl,
      `/api/bookings/${pendingBooking.body.reference}/pay`,
      { method: "POST", userId: "attendee-1", body: {} }
    );
    assertApiError(payCancelled, 409, "INVALID_TRANSITION");
    assert.equal(paymentCalls.length, 2);

    const unpublish = await request(baseUrl, `/api/events/${eventId}/unpublish`, {
      method: "POST",
      userId: "organizer-1"
    });
    assert.equal(unpublish.status, 200);
    assert.equal(unpublish.body.status, "draft");

    const afterUnpublish = await request(baseUrl, "/api/events");
    assert.deepEqual(afterUnpublish.body.map((event) => event.id), [secondEvent.body.id]);

    const dateRange = await request(
      baseUrl,
      "/api/events?from=2027-05-02&to=2027-05-02"
    );
    assert.deepEqual(dateRange.body.map((event) => event.id), [secondEvent.body.id]);
    assert.equal(secondTier.body.priceCents, 2500);
  });
});
