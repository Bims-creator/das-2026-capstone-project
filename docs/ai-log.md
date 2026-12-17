# AI log

Every time you give an AI tool a significant prompt, add an entry. Three lines each.
"Nothing was wrong" is allowed, but it is rarely true. Your instructor will read this.

## Build 1

### Prompt 1: set up the project and get Node working
- **What I asked:** How to clone the repo, get it onto my own GitHub, and install Node.js in VS Code.
- **What came back:** Clone and fork commands, and a check of my machine. Node isn't installed "in" VS Code; I already had Node v20 through nvm-windows, which is below the 22.13 the course needs.
- **What was wrong (or "nothing"):** `gh repo fork` timed out the first time (a network blip, not the command). `nvm use` needed an admin PowerShell window, not the VS Code terminal. Switched to Node 24.18.0.

### Prompt 2: a waitlist queue built as a linked list
- **What I asked:** Help writing the first-in-first-out waitlist myself, one piece at a time.
- **What came back:** A `Node` class and a `Queue` class with `enqueue`, `dequeue`, `peek`, `isEmpty` and `toArray`, which I typed into `src/queue.js` and tested with A, B, C.
- **What was wrong (or "nothing"):** Nothing in the code, but my edits kept landing in the wrong place: I removed the `**` from README.md instead of package.json, and had to `git restore` it. Lesson: check the tab name before editing. The instructor's version (`src/domain/waitlistQueue.js`) is what this branch uses; mine is kept on the `build-1-own-queue` branch.

### Prompt 3: run and read the instructor's Build 1
- **What I asked:** Follow the Build 1 "run it" steps: sync my fork with the course repo, run the demo and the benchmark.
- **What came back:** `npm run demo` showed Ada booking 2 of 3, Bayo refused with `SOLD_OUT`, Chidi and Dayo on the waitlist, and Chidi next after Ada cancels. `npm run benchmark` at 100,000 bookings: `Array.find` 261.90 ms, `Map.get` 0.27 ms for 500 lookups.
- **What was wrong (or "nothing"):** Nothing. Doubling `BOOKINGS` to 200,000 answered the question in the script: `Array.find` grew to 561.35 ms (O(n), it scans the list), `Map.get` stayed flat at 0.29 ms (O(1), it jumps straight to the key).

## Build 2

### Prompt 1: review the search, sort and test code against the Build 2 spec
- **What I asked:** Claude Code to check the Build 2 code that came into my fork from the course repo (`src/domain/eventSearch.js`, `src/domain/sorting.js` and their tests) against the "Done when" list in `docs/build-2.md`. I did not write a Build 2 prompt of my own: this code arrived when I synced my fork with the course repo, so this entry is a review, not a build.
- **What came back:** A hand-written merge sort that returns a new array and takes from the left on ties (`<= 0`), which is what makes it stable. Search, filter and sort are pure functions, so the original list never changes. Every sort has a tie-breaker (title, then id), so the order is the same every time. `npm test` passes.
- **What was wrong (or "nothing"):**
  1. The date sort compares `startsAt` as text. That only works if every date is in the same format and time zone, so we tested it: an event at `10:00+01:00` and one at `09:30Z`. It sorted them correctly, because `requireDate` stores every date as UTC (`...Z`) before saving. So it is safe, but only because of that one line.
  2. Search does not leave out events that have already happened. With no `from` date, the home page's "Upcoming events" lists events from early December after they are over.
  3. One "Done when" item is not met yet: S04 (publish and unpublish) has no acceptance criteria in `docs/build-2.md`. Those are mine to write.

## Build 3

### Prompt 1: Build 3 prompt (docs/build-3.md)
- **What I asked:** Add the architecture diagrams, booking state machine, Node HTTP router/server, configuration, startup script, and tests.
- **What came back:** A layered architecture document, explicit booking transitions, static-file HTTP server, `/health` route, startup configuration, and `node:test` coverage.
- **What was wrong (or "nothing"):** The first server draft relied on an implicit response/request property for HEAD handling and had redundant error-status logic; both were simplified. Added a regression test proving static requests cannot escape `public/`.

## Build 4

### Prompt 1: Build 4 prompt (docs/build-4.md)
- **What I asked:** The Build 4 prompt: an in-memory repository, event and booking services, a mock payment gateway, the API routes, `docs/api-examples.md` and API tests that start the real server.
- **What came back:** `src/repositories/memory.js`, `src/services/eventService.js`, `src/services/bookingService.js`, `src/lib/mockPaymentGateway.js`, `src/http/routes.js`, wiring in `src/server.js`, an error-code-to-status map in `src/http/app.js`, `docs/api-examples.md` and `test/api.test.js`.
- **What was wrong (or "nothing"):** In the Build 3 code, every DomainError came back as 400, so `SOLD_OUT` and `NOT_FOUND` would have had the wrong status; added one code-to-status map in `app.js`. The validation helpers lived privately inside `inventory.js`, so reusing them meant moving them to `src/domain/validation.js` rather than copying. Known gap left on purpose: two bookings at the same moment can both take the last seat (Build 5). *(My own review: add what you find when you read the code.)*
- **Rules I was unsure about:** whether `venue` is required (kept optional, as in Build 2); whether a stranger paying someone else's booking should get 403 or 404 (chose 403 `FORBIDDEN`); added `unpublish`, `GET /api/events/:id` and `GET /api/bookings/:reference`, which the prompt did not list but S04 and the curl examples need.

## Build 5

### Prompt 1: move to SQLite and reproduce the problem (docs/build-5.md)
- **What I asked:** `src/db/schema.sql` and `src/db/connection.js` on `node:sqlite`, a SQLite repository with the same methods as `memory.js`, `scripts/seed.js`, and `scripts/oversell-demo.js` firing 50 bookings at the last seat with `Promise.all`.
- **What came back:** The schema (users, events, ticket_tiers, bookings with PRIMARY KEY, FOREIGN KEY, UNIQUE and CHECK, including `CHECK (sold >= 0 AND sold <= capacity)`), `src/repositories/sqlite.js` with prepared `?` statements, the seed and oversell scripts, and `seed`/`oversell` in `package.json`.
- **What was wrong (or "nothing"):** The CHECK on `sold` did **not** catch the bug: every racing request saved `sold = 9 + 1 = 10`, so the column looked right while 50 bookings existed for 1 seat (a lost update). The demo had to count rows in `bookings`, not just read `sold`. SQLite also ignores FOREIGN KEY unless `PRAGMA foreign_keys = ON` is set on every connection. There is no signup yet, so bookings would fail their FOREIGN KEY on `users`; the repository inserts a bare user row the first time an id is seen (`INSERT OR IGNORE`).
- **Rules I was unsure about:** whether `users` should exist before Build 7 (kept it, with name, email and role empty for now).

### Prompt 2: fix it
- **What I asked:** Reserve seats with one atomic UPDATE and use the changed-row count; add `test/oversell.test.js`; show the demo before and after.
- **What came back:** `reserveSeats` and `releaseSeats` in both repositories, `bookingService.book` using `reserveSeats` instead of read-check-write, `cancel` using `releaseSeats`, and the oversell test. Demo before: 50 succeeded, 59 bookings for 10 seats. After: 1 succeeded, 49 `SOLD_OUT`, 10 bookings for 10 seats.
- **Why a lock variable or a second check does not work:** A second check reads the same stale number, because every request can read before any of them writes; checking twice only makes the gap smaller, not gone. A lock variable lives in one Node process, so a second server process (or a script writing to the same database) never sees it, and a forgotten unlock after an error blocks every later booking.
- **What was wrong (or "nothing"):** If saving the booking failed after the seat was taken, the seat stayed taken forever; added a `releaseSeats` in a `catch`. I checked that the test fails without the fix by putting the Build 4 lines back: all 4 oversell tests failed, then passed again with the fix. Known gap for Build 8: two cancel requests at the same moment could both pass the status check (refunds must release seats exactly once).


## Build 6

### Prompt 1: check the mock-data website in the browser
- **What I asked:** Claude Code to check the Build 6 website (`public/`, running on `mockData.js`) against the "Done when" list in `docs/build-6.md`, in the browser. As with Build 2, this code came from the course repo, so this is a review.
- **What came back:** Browsing, filtering and booking work. "Sold Out Live Concert" shows a "Sold out" badge, and both its quantity box and its button are disabled. On "Lagos Comedy Night" I booked 1 ticket and paid with the declined test card: it said "Your card was declined. You can try again.", the Pay button stayed enabled, and paying again with the working card gave "You are booked", reference `BK-0001`.
- **What was wrong (or "nothing"):** Nothing against the Build 6 list. But `public/js/api.js` says Build 7 would switch it to the real API, and it never was: the course moved to the React app in `event-ui/` instead. So `http://localhost:3000/` still shows five fake events that have nothing to do with the database. That could confuse anyone at the demo who opens the wrong address; the real website is `http://localhost:5173`.

## Build 7

### Prompt 1: check logins, roles and privacy
- **What I asked:** Claude Code to check the Build 7 code (`src/lib/token.js`, `src/lib/password.js`, `src/http/guards.js`, `src/services/authService.js`, the React login page and `test/auth.test.js`) against `docs/build-7.md`. Again, code from the course repo, reviewed rather than written.
- **What came back:** All three "Done when" items are covered. In the browser I logged in as the demo organizer, attendee and staff, and the attendee booked and paid. `test/auth.test.js` has login, bad-token (edited, wrong secret, `alg: none`, expired) and wrong-role tests, plus "one organizer cannot edit another organizer's event" and "one attendee cannot read another attendee's booking". Passwords are salted scrypt hashes, and a wrong email and a wrong password give the same error.
- **What was wrong (or "nothing"):**
  1. **Anyone can sign up as staff.** The signup page has a role choice, and the API accepts `"role": "staff"` from anyone. Since Build 9, staff can check people in at the door, so a stranger could make a staff account and admit people. Staff (and probably organizer) accounts should be created by someone trusted, not chosen on a public form. I have not fixed this yet.
  2. The organizer screen froze the browser with the seed data (2,004 events drawn at once). Fixed in Build 9 by showing 20 at a time.
  3. The login token is kept in `localStorage`, where a script injected into the page could read it. The Build 9 Content-Security-Policy makes that much harder; an `HttpOnly` cookie would be safer. Written down in `docs/security-checklist.md`.

## Build 8

### Prompt 1: bring in refunds, waitlist offers and expiry
- **What I asked:** Claude Code to finish the project so I could submit it. For Build 8 it merged the instructor's refunds and waitlist branch (`upstream/build-10`, which is milestone Build 8 under the course's newer numbering) into my `build-8` branch instead of writing a second version.
- **What came back:** `src/domain/refundPolicy.js`, `src/lib/clock.js`, `src/services/seatService.js`, `src/services/waitlistService.js`, `src/jobs/maintenance.js`, the waitlist table in `schema.sql`, the cancel dialog, "Join waitlist" and offer countdown in the React UI, and tests for every refund boundary, cancelling twice, waitlist order, offers expiring and unpaid holds expiring. `npm test`: 268 passed, 0 failed.
- **What was wrong (or "nothing"):** Nothing broken, but the labels are confusing: the code comments say "Build 9" for login and "Build 10" for refunds, while `docs/milestones.md` calls them Builds 7 and 8, and the staff page still says check-in "arrives in a later build". I checked the refund rule against the spec by hand: exactly 7 days is 100%, 6 days 23 hours is 50%, exactly 2 days is 50%, 1 day 23 hours is 0%, and the cents are rounded down, so a refund can never be more than what was paid.
- **Still to do myself:** the debugging exercise write-up. `docs/debugging-exercise.md` is not in the repo yet, so there was nothing to write up.

## Build 9

### Prompt 1: signed QR tickets, check-in, security, CI
- **What I asked:** Claude Code to finish the project for submission, following the Build 9 prompt in `docs/build-9.md`, on the React UI (`event-ui/`) because that is the website the course now uses.
- **What came back:** `src/lib/ticketToken.js` (HMAC-SHA256 codes holding only the reference and issue time, with their own `TICKET_SECRET`), `src/services/checkinService.js` and `POST /api/checkin` for staff, a `checked_in_at` column and an atomic `checkInBooking` in both repositories, `src/http/securityHeaders.js`, `src/lib/rateLimit.js`, `.github/workflows/ci.yml`, `.env.example`, `docs/security-checklist.md`, a QR image on paid tickets, a real staff Check-in page, and `test/checkin.test.js` (41 tests). `npm test`: 309 passed, 0 failed.
- **What was wrong (or "nothing"):**
  1. **The AI broke the error contract (my demo story).** To show when a ticket was first scanned, it added a `details` field to error replies. Five existing tests failed, because the course rule is that every error is exactly `{ "error": { "code", "message" } }`. We took `details` out and put the first-scan time in the message instead. The tests caught it, not me.
  2. The strict Content-Security-Policy broke the API docs page: it had an inline script, and its viewer loads fonts from `fonts.scalar.com`. Moved the script to `public/js/docs.js` and gave only the docs page a policy that allows its CDN and font host.
  3. The staff page only loaded the first 100 events, so with the seed data the event I was testing was not in the list. Added a search box.
  4. The camera scanner restarted the camera on every re-render, because its callback changed each time. Made the callback stable.
  5. The organizer page froze the browser: it drew all 2,004 seeded events at once. It now shows 20 at a time, newest first.
- **How I checked the race fix really matters:** I swapped the atomic `UPDATE ... WHERE status = 'paid'` for a read then a write. "Two staff scanning at the same moment" failed on both repositories (all 10 got in), then passed again with the fix put back.
- **Checked in the browser:** the attendee paid and saw a QR code, staff found the event and checked the ticket in ("Admit 1"), and a second scan said "Already used. This ticket was first scanned at 17 Dec 2026, 21:44". The test event was created and published through the API, not the organizer screen, because that screen was the one freezing at the time.
- **Rules I was unsure about:** the prompt mentions `public/js/qr.js` and `tickets.html`, but neither exists any more and the course moved to the React UI, so the QR image comes from the `qrcode` package in `event-ui`. The API itself still has no outside packages. There is no staff-to-event assignment table, so any staff account can scan for any event; the spec's "different event" rule is enforced by the event staff pick on the page.
