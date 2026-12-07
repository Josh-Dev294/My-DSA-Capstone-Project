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

## Build 5

### Prompt 1: Move to SQLite and reproduce the overselling problem (docs/build-5.md)
- **What I asked:** Add a constrained SQLite schema and connection, a parameterized SQLite repository with the same interface as the in-memory repository, persistent server storage, an idempotent seed script, and a 50-attempt overselling demo. Do not fix overselling in this first stage.
- **What came back:** Added `src/db/schema.sql`, `src/db/connection.js`, and `src/repositories/sqlite.js`; configured the server to use SQLite; added `scripts/seed.js` and `scripts/oversell-demo.js`; added `seed` and `oversell` npm scripts; and added tests for constraints and data surviving a server/database restart.
- **What was wrong (or "nothing"):** The first oversell demo sent concurrent requests through the HTTP server, where synchronous SQLite calls were processed serially and only one booking succeeded. I changed the demo to issue 50 concurrent calls to the existing booking service against SQLite. It now reproduces the vulnerable read/check/save race: 50 bookings are accepted although the tier records only 1 of 1 seats sold. The atomic fix is intentionally not implemented yet; it is the second Build 5 stage. The seed script is idempotent, all 36 tests pass, and the server persistence test passes.

### Prompt 2: Fix overselling with an atomic database update
- **What I asked:** Reserve ticket capacity with one conditional atomic SQL update, use its changed-row count to reject losing requests, and add a regression test for 50 simultaneous attempts. Do not use a JavaScript lock variable or check availability twice.
- **What came back:** Added `reserveSeats` to the SQLite repository and its in-memory counterpart, changed `bookTickets` to rely on that repository reservation, and added `test/oversell.test.js`.
- **What was wrong (or "nothing"):** Nothing found in review. The previous demo showed 50 accepted bookings for one seat; after the fix it shows 1 accepted, 49 `SOLD_OUT`, with 1 of 1 seats sold. The regression test and full suite pass (37 tests).
- **Why not a lock or a second check:** A JavaScript lock variable only coordinates code sharing that one process, so another server process or instance can bypass it. Checking availability twice is still check-then-act because another request can reserve the seat between the check and the write; the conditional SQL update makes the check and reservation one atomic database operation.

## Build 6

### Prompt 1: Frontend on mock data (docs/build-6.md)
- **What I asked:** Build an accessible no-framework event browsing and ticket checkout website with DOM-node construction, a mock API layer, sample data, whole-cent price formatting, sold-out/quantity rules, a checkout countdown, and retryable mock declines.
- **What came back:** Added home and event pages, shared UI and mock API modules, event fixtures, responsive styles, and tests for mock filtering/sorting, money formatting, booking limits, sold-out tiers, and declined-payment retry.
- **What was wrong (or "nothing"):** Review found that the mock date sorter should follow the existing S05 same-day title tie-break, and city options should not disappear when search results are narrowed. Both were corrected. Checkout now labels reserved tickets accurately and confirms the hold after successful payment. Validation: all 41 tests pass; `npm run demo` passes; browser checks confirmed filtering, sold-out controls, the countdown, declined-payment retry, and successful payment. Frontend modules use text nodes/textContent and do not call `fetch`. The brief does not specify a hold duration, so the mock checkout uses a 10-minute hold.

## Build 7

### Prompt 1: Login, roles, private data and a connected frontend
- **What I asked:** Add salted scrypt password hashing, signed expiring HS256 bearer tokens, signup/login/me routes, server-side role guards and ownership checks, a fetch-based frontend with login, ticket and organizer pages, and Build 7 tests.
- **What came back:** Added password and token helpers, authentication service and routes, Bearer-token guards, auth columns and repository methods for SQLite and memory storage, protected booking/event operations, real-API frontend functions, session storage, and login/tickets/organizer pages.
- **Follow-up audit:** Removed browser mock fallback behavior; the frontend now uses only `/api` fetch calls. Mock implementations remain available only to Node-based Build 6 unit tests. The old `x-user-id` fallback is removed, and tests now cover cross-organizer ownership as well as cross-attendee booking privacy.
- **Correction:** The initial review note below describes a temporary `x-user-id` compatibility path. That path was removed before Build 7 was merged; all protected requests now require Bearer tokens.
- **Browser journey:** Verified organizer signup, event and tier creation, publishing, attendee signup, event discovery, booking, mock payment, and the paid ticket appearing in My Tickets. The live Build 7 API does not include a hold-expiry timestamp yet (that arrives in Build 8), so checkout now shows a reservation message instead of incorrectly saying the hold expired. Re-tested payment after that correction.
- **What was wrong (or "nothing)":** A first pass kept a compatibility path for Build 4's `x-user-id` header so the existing test suite would continue to pass while Build 7 routes use Bearer tokens. The final route contract for new clients is Bearer authentication, and protected role/ownership checks are enforced on the server. The full suite passed all 43 tests; I also verified password hashing/verification, bad and expired tokens, wrong roles, repeated signup, and cross-attendee booking privacy.

## Build 8

### Prompt 1: Refunds, waitlist offers, hold expiry and attendee controls
- **What I asked:** Add the injectable clock and refund policy, refund paid cancellations while releasing seats once, FIFO timed waitlist offers, expired unpaid-booking maintenance, attendee UI controls, and regression tests.
- **What came back:** Added the refund, seat-release, waitlist and maintenance services; SQLite and memory repository support; API routes; scheduled maintenance; attendee cancellation/waitlist UI; and Build 8 tests.
- **What was wrong (or "nothing"):** The first full test run exposed a Build 4 test that still expected a paid cancellation to be rejected, and its test gateway did not implement refunds. I updated that existing test for the new Build 8 cancellation behavior. Review also caught a case where accepting an already-expired offer needed to report `OFFER_EXPIRED`, and the Build 8 tests now exercise FIFO transfer and the API's offer/accept routes. The full automated suite passes. The brief's optional `debugging-exercise.md` handout has not been supplied, so its specific write-up remains outstanding.

### Browser verification
- **What I checked:** Created and published events as an organizer, purchased and paid for a one-seat tier as an attendee, cancelled a paid booking and confirmed the refund amount shown by the UI, joined the tier as a sold-out waitlist attendee, and checked the timed waitlist offer flow.
- **What came back:** Organizer event and tier creation worked, publishing made the event visible, mock payment confirmed the booking, cancellation showed the ₦2,500 refund preview and changed the ticket status to `refunded`, the waitlist showed `Join waitlist` for sold-out tiers, the first waiter received an offer with a countdown, and accepting the offer created a pending booking.
- **What was wrong (or "nothing"):** No Build 8 implementation issue was found in the browser journey. Separate browser sessions sometimes require resending the login session, and the existing server may keep its original database/process; the app flow itself remained reachable. Unpaid hold expiry was verified by the automated maintenance test rather than waiting through the 10-minute browser hold.

## Build 9

### Prompt 1: Signed ticket QR check-in and security
- **What I asked:** Add a separate signed ticket-token secret and HMAC-SHA256 verification, paid-booking QR codes, staff-only check-in, atomic duplicate rejection, security headers, rate limiting, CI, and security documentation.
- **What came back:** Added ticket-token and check-in modules, staff route/UI, repository compare-and-set check-in support, security headers/rate limiter, CI workflow, and placeholder environment configuration.
- **What was wrong (or "nothing"):** The provided workspace did not contain the brief-mentioned vendored `public/js/qr.js`, so I added a local browser QR encoder module and used it only for rendering QR values. This implementation should be confirmed against the actual instructor QR encoder if that file is supplied later.

### Browser verification
- **What I checked:** Created organizer, attendee and staff accounts; published a QR test event; paid for a ticket; rendered the paid ticket QR; checked the ticket in on `/checkin.html`; and scanned it again.
- **What came back:** The paid ticket page displayed a QR image, staff check-in returned admission for the first scan, and the second scan returned a duplicate message with the original check-in timestamp. `/health` also returned the CSP, nosniff and referrer-policy headers.
- **What was wrong (or "nothing"):** No server or role issue was found. The provided repository did not include a real vendored QR encoder, so the browser image currently uses the added local encoder module; confirm it with the instructor's supplied encoder before submission.
