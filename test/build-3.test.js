import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createApp } from "../src/http/app.js";
import { Router } from "../src/http/router.js";
import {
  BOOKING_STATES,
  assertTransition,
  canTransition
} from "../src/domain/bookingStateMachine.js";
import { DomainError } from "../src/domain/errors.js";
import { readConfig } from "../src/config.js";

const allowedTransitions = [
  ["pending", "paid"],
  ["pending", "cancelled"],
  ["paid", "checked_in"],
  ["paid", "refunded"],
  ["paid", "cancelled"]
];

test("booking state machine accepts every allowed transition", () => {
  for (const [from, to] of allowedTransitions) {
    assert.equal(canTransition(from, to), true);
    assert.doesNotThrow(() => assertTransition(from, to));
  }
});

test("booking state machine rejects every other transition, including unknown states", () => {
  const allowed = new Set(allowedTransitions.map(([from, to]) => `${from}:${to}`));
  for (const from of BOOKING_STATES) {
    for (const to of BOOKING_STATES) {
      if (allowed.has(`${from}:${to}`)) continue;
      assert.equal(canTransition(from, to), false);
      assert.throws(
        () => assertTransition(from, to),
        (error) => error instanceof DomainError && error.code === "INVALID_TRANSITION"
      );
    }
  }
  assert.equal(canTransition("unknown", "paid"), false);
  assert.throws(() => assertTransition("pending", "unknown"), {
    code: "INVALID_TRANSITION"
  });
});

test("router matches method and path parameters without matching unrelated routes", () => {
  const handler = () => {};
  const router = new Router().add("GET", "/api/events/:eventId/bookings/:bookingId", handler);

  assert.deepEqual(router.match("GET", "/api/events/event%201/bookings/booking-2"), {
    handler,
    params: { eventId: "event 1", bookingId: "booking-2" }
  });
  assert.equal(router.match("POST", "/api/events/event-1/bookings/booking-2"), undefined);
  assert.equal(router.match("GET", "/api/events/event-1"), undefined);
});

async function withServer(options, action) {
  const server = createApp(options);
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });

  try {
    const address = server.address();
    return await action(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  }
}

test("HTTP server responds to a real GET /health request", async () => {
  await withServer({}, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/health`);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { status: "ok" });
  });
});

test("HTTP server returns consistent JSON errors for bad JSON and unknown API paths", async () => {
  await withServer({}, async (baseUrl) => {
    const badJson = await fetch(`${baseUrl}/api/events`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{"
    });
    assert.equal(badJson.status, 400);
    assert.deepEqual(await badJson.json(), {
      error: {
        code: "INVALID_JSON",
        message: "Request body must contain valid JSON."
      }
    });

    const unknownApi = await fetch(`${baseUrl}/api/unknown`);
    assert.equal(unknownApi.status, 404);
    assert.deepEqual(await unknownApi.json(), {
      error: {
        code: "NOT_FOUND",
        message: "API route was not found."
      }
    });
  });
});

test("static server serves files and refuses paths that could escape public", async () => {
  const temporaryDirectory = await mkdtemp(path.join(os.tmpdir(), "ticketing-public-"));
  const publicDir = path.join(temporaryDirectory, "public");
  await mkdir(publicDir);
  await writeFile(path.join(publicDir, "index.html"), "public content");
  await writeFile(path.join(temporaryDirectory, "secret.txt"), "not public");

  try {
    await withServer({ publicDir }, async (baseUrl) => {
      const page = await fetch(`${baseUrl}/`);
      assert.equal(page.status, 200);
      assert.equal(await page.text(), "public content");

      const traversal = await fetch(`${baseUrl}/%2e%2e/secret.txt`);
      assert.equal(traversal.status, 404);
      assert.deepEqual(await traversal.json(), {
        error: {
          code: "NOT_FOUND",
          message: "Resource was not found."
        }
      });

      const encodedSeparator = await fetch(`${baseUrl}/%2e%2e%2fsecret.txt`);
      assert.equal(encodedSeparator.status, 400);
      assert.deepEqual(await encodedSeparator.json(), {
        error: {
          code: "INVALID_PATH",
          message: "Request path contains an invalid segment."
        }
      });
    });
  } finally {
    await rm(temporaryDirectory, { recursive: true, force: true });
  }
});

test("configuration defaults to port 3000 and validates PORT", () => {
  assert.deepEqual(readConfig({}), { port: 3000 });
  assert.deepEqual(readConfig({ PORT: "4321" }), { port: 4321 });
  assert.throws(() => readConfig({ PORT: "invalid" }), /PORT must be a whole number/);
});
