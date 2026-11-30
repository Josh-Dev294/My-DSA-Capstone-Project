# AI log

## Build 1

### Prompt 1: Build 1 prompt (docs/build-1.md)
- **What I asked:** Read `README.md` and `docs/build-1.md`, then build the Event Ticketing domain core in plain JavaScript with no server or database. Create the domain files, `package.json` with `"type": "module"`, the demo script, and the benchmark script, and ensure the code validates inputs, enforces seat capacity and waitlist rules, and uses `node:crypto` for IDs and references.
- **What came back:** A working terminal-only domain layer: `package.json` with `demo` and `benchmark` scripts, `src/domain/errors.js`, `src/domain/ids.js`, `src/domain/waitlistQueue.js`, `src/domain/inventory.js`, `scripts/demo.js`, and `scripts/benchmark-lookup.js`. The implementation included `DomainError`, UUID-based IDs, readable 8-character booking references, a linked-list FIFO queue, booking validation, sold-out checks, cancellation, waitlist joins, and O(1) booking lookup via `Map`.
- **What was wrong (or "nothing"):** I reviewed the generated code before trusting it. The main fixes were to keep the waitlist queue truly O(1) with a linked list rather than an array, validate inputs carefully to reject invalid quantities or empty strings, make seat checks and cancellation leave state unchanged on failure, keep booking lookup in `Map` for fast O(1) reads, and preserve FIFO order for the waitlist. After those checks, the project matched the Build 1 requirements and `npm run demo` plus `npm run benchmark` ran as expected.

## Build 2

### Prompt 1: Build 2 prompt (docs/build-2.md)
- **What I asked:** Read the project overview, user stories, Build 2 criteria and all domain files, then implement a stable merge sort, event publishing and summaries, pure event search/filter/sort functions, Build 2 acceptance tests, and an `npm test` script. The rules included whole-cent prices, ISO dates, `DomainError` codes, no sorting/filtering mutation, and no external packages.
- **What came back:** Added `src/domain/sorting.js` with a stable merge sort; added `src/domain/eventSearch.js` with filtering, sorting and composed search; extended `src/domain/inventory.js` with strict ISO-date validation, draft status, publishing, and public event summaries; added `test/build-2.test.js`; and added the `test` script to `package.json`. New bookings are pending as required by S06.
- **What was wrong (or "nothing"):** The first pass left the S04 acceptance-criteria placeholder in place and did not implement unpublishing. After agreeing the S04 criteria, I added `unpublishEvent`: it returns the event to draft, hides it from the public list, and preserves tiers and existing bookings. Tests cover unpublishing, republishing, and missing-event errors. A first availability-sort test had an incorrect expected tie order, so I corrected it to match the required title-then-id tie-break. `npm test` passed all 26 tests, and `npm run demo` still ran successfully.

## Build 3

### Prompt 1: Architecture, booking state machine and HTTP server skeleton (docs/build-3.md)
- **What I asked:** Add the architecture diagrams and layer boundaries, model the allowed booking state transitions, and create a dependency-free HTTP server with a small parameterized router, `/health`, JSON error responses, and safely confined static-file serving. Add configuration, a start script, and focused tests.
- **What came back:** Added the architecture diagrams, `bookingStateMachine.js`, the HTTP router and app, server configuration and entry point, a small public index page, and Build 3 tests for transitions, routing, HTTP behavior and configuration.
- **What was wrong (or "nothing"):** Review found that an encoded path separator could be rejected by the router before the static-file boundary returned its HTTP path error. The router now treats that segment as a non-match, allowing the HTTP layer to reject it consistently without serving a file. `npm test` passes all 33 tests; `npm run demo` still works; and `npm start` answered a real `/health` request with HTTP 200.

## Build 4

### Prompt 1: Working REST API (in memory) (docs/build-4.md)
- **What I asked:** Add an async in-memory repository, injected services for event and booking use cases, a mock payment gateway that never receives card data, REST routes for events and bookings, curl examples, and API-level tests using the real server.
- **What came back:** Added the in-memory repository, event and booking services, mock payment adapter, API routes, request examples, and an end-to-end API test that covers event lifecycle, search, booking, payment, ownership, cancellation, and consistent errors.
- **What was wrong (or "nothing"):** The route checklist omitted unpublishing even though S04 is required to pass through the API, so I added `POST /api/events/:id/unpublish`. The mock payment request uses `simulateDecline` and passes only a boolean decline flag to the gateway; card data is never forwarded. `npm test` passes all 34 tests, `npm run demo` still works, and `npm start` serves both `/health` and `GET /api/events`.

