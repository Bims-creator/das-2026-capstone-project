# Security checklist

What the app protects, and how. Every line points at the code that does it.

## Who you are, and what you may do

- [x] **Passwords are never stored.** Only a salted scrypt hash (`src/lib/password.js`). Login says "wrong email or password" for both cases, so the form cannot tell anyone who has an account.
- [x] **Logins are signed tokens** (HMAC-SHA256, `src/lib/token.js`). An edited token, a token with `alg: none` and an expired token are all refused.
- [x] **Roles are checked on the server** for every route (`src/http/guards.js`, `src/http/routes.js`). Hiding a button in the UI is not the check.
- [x] **People see only their own bookings.** Someone else's booking is `FORBIDDEN`.

## Tickets at the door

- [x] **QR codes are signed** with HMAC-SHA256 (`src/lib/ticketToken.js`) and compared in constant time. An edited or made-up code is `INVALID_TICKET`.
- [x] **The QR code holds nothing personal**: only the booking reference and when the code was issued.
- [x] **Each ticket gets in once.** Check-in is one atomic `UPDATE ... WHERE status = 'paid'`, so two staff scanning the same ticket at the same moment admit it exactly once (`src/repositories/sqlite.js`).
- [x] **Cancelled, refunded and unpaid bookings are turned away**, and so is a ticket for another event.
- [x] **Only staff can scan.** Attendees and organizers get `FORBIDDEN`.

## Secrets

- [x] **No secret is in Git.** `AUTH_SECRET` and `TICKET_SECRET` come from the environment (`.env`, which is in `.gitignore`). `.env.example` lists them with no values.
- [x] **Two different secrets.** The server refuses to start if the login secret and the ticket secret are the same, so one leak does not give away both.
- [x] **No default secret in the code.** If a secret is not set, the server makes a random one at start-up and says so (logins and QR codes then stop working after a restart).

## The web layer

- [x] **Security headers on every response** (`src/http/securityHeaders.js`): a Content-Security-Policy that allows scripts only from our own files (no inline scripts), `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY`. The API docs page is the one exception: it may load its viewer from cdn.jsdelivr.net.
- [x] **Rate limits** (`src/lib/rateLimit.js`): 10 login attempts and 60 check-ins per IP address per minute, then `429` with a `Retry-After` header.
- [x] **Every SQL query uses `?` placeholders**, so input is never read as SQL.
- [x] **Static files cannot escape `public/`** (path checks and `realpath` in `src/http/app.js`).
- [x] **Errors never show a stack trace**: always `{ "error": { "code", "message" } }`.
- [x] **Tests run on every push** (`.github/workflows/ci.yml`).

## Known gaps (fine for a course project, not for real money)

- The rate limiter lives in one process. Several servers would need a shared store such as Redis.
- Behind a proxy, every request looks like it comes from the proxy's address. We do not trust `X-Forwarded-For`, because anyone can send it.
- The React UI's dev server (Vite) is not covered by our headers. A real deployment would serve the built UI from a server that sends them.
- Tokens are kept in the browser's `localStorage`, which a script injected into the page could read. The strict CSP makes that much harder, but an `HttpOnly` cookie would be safer.
- Payments are a mock. No real card data ever reaches the server.
