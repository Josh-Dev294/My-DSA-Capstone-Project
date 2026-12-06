import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { openDatabase } from "../src/db/connection.js";
import { createSqliteRepository } from "../src/repositories/sqlite.js";
import { startServer } from "../src/server.js";

async function startTestServer(databasePath) {
  const server = startServer({ port: 0, databasePath });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    if (server.listening) {
      resolve();
    } else {
      server.once("listening", resolve);
    }
  });
  return {
    server,
    baseUrl: `http://127.0.0.1:${server.address().port}`
  };
}

async function stopTestServer(server) {
  await new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  });
}

test("SQLite data and database constraints survive reopening the connection", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "ticketing-sqlite-"));
  const databasePath = path.join(directory, "ticketing.db");
  let database;

  try {
    database = openDatabase(databasePath);
    let repository = createSqliteRepository(database);
    const event = await repository.createEvent({
      id: "event-1",
      organizerId: "organizer-1",
      title: "Lagos Jazz Night",
      city: "Lagos",
      venue: "Main Hall",
      date: "2027-05-01T19:00:00.000Z",
      status: "published"
    });
    const tier = await repository.createTier({
      id: "tier-1",
      eventId: event.id,
      name: "General",
      priceCents: 1250,
      capacity: 2,
      sold: 1
    });
    await repository.createBooking({
      id: "booking-1",
      reference: "AB234567",
      eventId: event.id,
      tierId: tier.id,
      attendeeId: "attendee-1",
      quantity: 1,
      totalCents: 1250,
      status: "pending"
    });
    database.close();

    database = openDatabase(databasePath);
    repository = createSqliteRepository(database);
    assert.deepEqual(await repository.getEvent(event.id), event);
    assert.deepEqual(await repository.getTier(tier.id), tier);
    assert.deepEqual(await repository.getBookingByReference("AB234567"), {
      id: "booking-1",
      reference: "AB234567",
      eventId: event.id,
      tierId: tier.id,
      attendeeId: "attendee-1",
      quantity: 1,
      totalCents: 1250,
      status: "pending"
    });

    assert.throws(
      () => database.prepare("UPDATE ticket_tiers SET sold = ? WHERE id = ?").run(3, tier.id),
      /CHECK constraint failed/
    );
    assert.throws(
      () => database.prepare(`
        INSERT INTO ticket_tiers (id, event_id, name, price_cents, capacity, sold)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run("bad-tier", event.id, "Bad", 100, 1, 2),
      /CHECK constraint failed/
    );
  } finally {
    if (database) database.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test("the API keeps published events after its server and database are restarted", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "ticketing-restart-"));
  const databasePath = path.join(directory, "ticketing.db");
  let running;

  try {
    running = await startTestServer(databasePath);
    const signupResponse = await fetch(`${running.baseUrl}/api/auth/signup`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        email: "organizer-restart@example.com",
        password: "password123",
        role: "organizer"
      })
    });
    assert.equal(signupResponse.status, 201);
    const signup = await signupResponse.json();
    const authorization = `Bearer ${signup.token}`;
    const createdResponse = await fetch(`${running.baseUrl}/api/events`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization
      },
      body: JSON.stringify({
        title: "Persistent Jazz Night",
        city: "Lagos",
        venue: "Main Hall",
        date: "2027-05-01T19:00:00.000Z"
      })
    });
    assert.equal(createdResponse.status, 201);
    const event = await createdResponse.json();

    const tierResponse = await fetch(`${running.baseUrl}/api/events/${event.id}/tiers`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization
      },
      body: JSON.stringify({ name: "General", priceCents: 1250, capacity: 3 })
    });
    assert.equal(tierResponse.status, 201);

    const publishResponse = await fetch(`${running.baseUrl}/api/events/${event.id}/publish`, {
      method: "POST",
      headers: { authorization }
    });
    assert.equal(publishResponse.status, 200);
    await stopTestServer(running.server);
    running = undefined;

    running = await startTestServer(databasePath);
    const eventsResponse = await fetch(`${running.baseUrl}/api/events`);
    assert.equal(eventsResponse.status, 200);
    const events = await eventsResponse.json();
    assert.equal(events.length, 1);
    assert.equal(events[0].id, event.id);
    assert.equal(events[0].status, "published");
    assert.equal(events[0].tiers[0].name, "General");
  } finally {
    if (running) await stopTestServer(running.server);
    await rm(directory, { recursive: true, force: true });
  }
});
