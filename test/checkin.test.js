// Build 9: signed tickets, check-in at the door, rate limits and security headers.
// One test or more for every acceptance criterion of S14 and S15.

import { after, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { signTicket, verifyTicket } from '../src/lib/ticketToken.js';
import { createRateLimiter } from '../src/lib/rateLimit.js';
import { contentSecurityPolicy } from '../src/http/securityHeaders.js';
import { createCheckinService } from '../src/services/checkinService.js';
import { createMemoryRepository } from '../src/repositories/memory.js';
import { createSqliteRepository } from '../src/repositories/sqlite.js';
import { createTicketingServer } from '../src/server.js';
import { createShop } from './helpers/shop.js';

const TICKET_SECRET = 'ticket-secret-ticket-secret';
const AUTH_SECRET = 'auth-secret-auth-secret-auth';
const REPOSITORIES = { memory: createMemoryRepository, sqlite: createSqliteRepository };

describe('ticket codes', () => {
  it('round-trips the reference, and holds nothing personal', () => {
    const code = signTicket('A4WMMBBT', TICKET_SECRET, { now: () => 0 });
    assert.deepEqual(verifyTicket(code, TICKET_SECRET), { reference: 'A4WMMBBT', issuedAt: '1970-01-01T00:00:00.000Z' });
    const payload = JSON.parse(Buffer.from(code.split('.')[1], 'base64url').toString());
    assert.deepEqual(Object.keys(payload).sort(), ['iat', 'ref']);
  });

  it('rejects an edited code (someone swapping in another reference)', () => {
    const [version, , signature] = signTicket('A4WMMBBT', TICKET_SECRET).split('.');
    const edited = Buffer.from(JSON.stringify({ ref: 'ZZZZZZZZ', iat: 1 })).toString('base64url');
    assert.equal(verifyTicket(`${version}.${edited}.${signature}`, TICKET_SECRET), null);
  });

  it('rejects a code signed with another secret, such as the login secret', () => {
    assert.equal(verifyTicket(signTicket('A4WMMBBT', AUTH_SECRET), TICKET_SECRET), null);
  });

  it('rejects text that is not a code at all', () => {
    for (const junk of ['', 'abc', 'a.b', 'a.b.c', 'v2.a.b', undefined, null]) assert.equal(verifyTicket(junk, TICKET_SECRET), null);
  });

  it('refuses a short secret', () => {
    assert.throws(() => signTicket('A4WMMBBT', 'short'), TypeError);
  });
});

for (const [name, makeRepository] of Object.entries(REPOSITORIES)) {
  describe(`S14 and S15 check-in rules (${name} repository)`, () => {
    async function setUp() {
      const shop = createShop(makeRepository());
      const checkin = createCheckinService({ repository: shop.repository, ticketSecret: TICKET_SECRET, now: shop.clock });
      const tier = await shop.makeTier({ startsInDays: 10, capacity: 5 });
      const paid = await shop.paidBooking('ada', tier, 2);
      const code = signTicket(paid.reference, TICKET_SECRET);
      return { shop, checkin, tier, paid, code };
    }

    it('a paid ticket is checked in and the time is recorded', async () => {
      const { shop, checkin, tier, paid, code } = await setUp();
      const result = await checkin.checkIn('staff-1', { eventId: tier.eventId, code });
      assert.equal(result.admitted, true);
      assert.equal(result.quantity, 2);
      assert.equal(result.checkedInAt, shop.clock().toISOString());
      const stored = await shop.repository.findBookingByReference(paid.reference);
      assert.equal(stored.status, 'checked_in');
      assert.equal(stored.checkedInAt, shop.clock().toISOString());
    });

    it('a ticket for a different event is rejected', async () => {
      const { shop, checkin, code } = await setUp();
      const otherTier = await shop.makeTier();
      await assert.rejects(() => checkin.checkIn('staff-1', { eventId: otherTier.eventId, code }), { code: 'WRONG_EVENT' });
    });

    it('an edited or made-up code is invalid', async () => {
      const { checkin, tier, code } = await setUp();
      const [version, , signature] = code.split('.');
      const edited = Buffer.from(JSON.stringify({ ref: 'MADEUP00', iat: 1 })).toString('base64url');
      await assert.rejects(() => checkin.checkIn('staff-1', { eventId: tier.eventId, code: `${version}.${edited}.${signature}` }), {
        code: 'INVALID_TICKET',
      });
      await assert.rejects(() => checkin.checkIn('staff-1', { eventId: tier.eventId, code: 'hello' }), { code: 'INVALID_TICKET' });
      // A genuine signature over a reference that does not exist.
      const ghost = signTicket('NOBOOKIN', TICKET_SECRET);
      await assert.rejects(() => checkin.checkIn('staff-1', { eventId: tier.eventId, code: ghost }), { code: 'INVALID_TICKET' });
    });

    it('a second scan is a duplicate and says when the first one was', async () => {
      const { shop, checkin, tier, code } = await setUp();
      const first = await checkin.checkIn('staff-1', { eventId: tier.eventId, code });
      shop.clock.advance(60_000);
      await assert.rejects(
        () => checkin.checkIn('staff-2', { eventId: tier.eventId, code }),
        (error) => error.code === 'ALREADY_CHECKED_IN' && error.message.includes(first.checkedInAt),
      );
    });

    it('a refunded booking cannot get in', async () => {
      const { shop, checkin, tier, paid, code } = await setUp();
      await shop.bookings.cancel('ada', paid.reference);
      await assert.rejects(() => checkin.checkIn('staff-1', { eventId: tier.eventId, code }), { code: 'TICKET_NOT_VALID' });
    });

    it('a cancelled booking cannot get in (cancelled with no refund, close to the event)', async () => {
      const { shop, checkin } = await setUp();
      const soon = await shop.makeTier({ startsInDays: 1 });
      const paid = await shop.paidBooking('bayo', soon);
      await shop.bookings.cancel('bayo', paid.reference);
      assert.equal((await shop.repository.findBookingByReference(paid.reference)).status, 'cancelled');
      const code = signTicket(paid.reference, TICKET_SECRET);
      await assert.rejects(() => checkin.checkIn('staff-1', { eventId: soon.eventId, code }), { code: 'TICKET_NOT_VALID' });
    });

    it('a checked-in ticket can no longer be cancelled for a refund', async () => {
      const { shop, checkin, tier, paid, code } = await setUp();
      await checkin.checkIn('staff-1', { eventId: tier.eventId, code });
      await assert.rejects(() => shop.bookings.cancel('ada', paid.reference), { code: 'INVALID_TRANSITION' });
    });

    it('two staff scanning the same code at the same moment: exactly one is admitted', async () => {
      const { checkin, tier, code } = await setUp();
      const results = await Promise.allSettled(
        Array.from({ length: 10 }, (_, i) => checkin.checkIn(`staff-${i}`, { eventId: tier.eventId, code })),
      );
      assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
      const refused = results.filter((r) => r.status === 'rejected');
      assert.equal(refused.length, 9);
      for (const r of refused) assert.equal(r.reason.code, 'ALREADY_CHECKED_IN');
    });

    it('needs an event id and a code', async () => {
      const { checkin, tier, code } = await setUp();
      await assert.rejects(() => checkin.checkIn('staff-1', { code }), { code: 'VALIDATION' });
      await assert.rejects(() => checkin.checkIn('staff-1', { eventId: tier.eventId }), { code: 'VALIDATION' });
      await assert.rejects(() => checkin.checkIn('staff-1', null), { code: 'VALIDATION' });
    });
  });
}

describe('rate limiter', () => {
  it('allows the limit, refuses the next try, and opens again when the window ends', () => {
    let time = 0;
    const limiter = createRateLimiter({ limit: 3, windowMs: 60_000, now: () => time });
    for (let i = 0; i < 3; i += 1) limiter.hit('1.2.3.4');
    assert.throws(() => limiter.hit('1.2.3.4'), { code: 'RATE_LIMITED' });
    limiter.hit('5.6.7.8'); // another address has its own count
    time = 60_000;
    limiter.hit('1.2.3.4');
  });
});

describe('security headers', () => {
  it('the normal pages allow no inline scripts and no other sites', () => {
    const policy = contentSecurityPolicy('/');
    assert.match(policy, /script-src 'self'(;|$)/);
    assert.doesNotMatch(policy, /unsafe-inline/);
  });
});

for (const [name, makeRepository] of Object.entries(REPOSITORIES)) {
  describe(`check-in over HTTP (${name} repository)`, () => {
    let server;
    let baseUrl;

    beforeEach(async () => {
      if (server) await new Promise((resolve) => server.close(resolve));
      server = createTicketingServer({
        repository: makeRepository(),
        authSecret: AUTH_SECRET,
        ticketSecret: TICKET_SECRET,
        loginAttemptsPerMinute: 3,
      });
      await new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(0, '127.0.0.1', resolve);
      });
      baseUrl = `http://127.0.0.1:${server.address().port}`;
    });

    after(async () => {
      if (server) await new Promise((resolve) => server.close(resolve));
    });

    async function call(method, path, { token, body } = {}) {
      const headers = {};
      if (token) headers.authorization = `Bearer ${token}`;
      if (body !== undefined) headers['content-type'] = 'application/json';
      const response = await fetch(`${baseUrl}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
      return { status: response.status, headers: response.headers, body: await response.json() };
    }

    async function signUp(name, role) {
      const result = await call('POST', '/api/auth/signup', {
        body: { name, email: `${name}@example.com`, password: 'password-123', role },
      });
      assert.equal(result.status, 201);
      return result.body.token;
    }

    // The whole door story: publish, book, pay, see a code, scan it twice.
    async function paidTicket() {
      const organizer = await signUp('olu', 'organizer');
      const attendee = await signUp('ada', 'attendee');
      const staff = await signUp('sam', 'staff');
      const event = await call('POST', '/api/events', {
        token: organizer,
        body: { title: 'Lagos Tech Meetup', city: 'Lagos', venue: 'Landmark Centre', startsAt: '2030-02-01T17:00:00Z' },
      });
      const tier = await call('POST', `/api/events/${event.body.id}/tiers`, {
        token: organizer,
        body: { name: 'General', priceCents: 500000, capacity: 10 },
      });
      await call('POST', `/api/events/${event.body.id}/publish`, { token: organizer });
      const booking = await call('POST', '/api/bookings', { token: attendee, body: { tierId: tier.body.id, quantity: 1 } });
      await call('POST', `/api/bookings/${booking.body.reference}/pay`, { token: attendee, body: { paymentToken: 'tok_success' } });
      const mine = await call('GET', '/api/bookings', { token: attendee });
      return { eventId: event.body.id, attendee, staff, organizer, ticket: mine.body.bookings[0] };
    }

    it('only paid bookings carry a ticket code', async () => {
      const { attendee, ticket } = await paidTicket();
      assert.ok(ticket.ticketCode.startsWith('v1.'));
      const unpaid = await call('POST', '/api/bookings', { token: attendee, body: { tierId: ticket.tierId, quantity: 1 } });
      const mine = await call('GET', '/api/bookings', { token: attendee });
      const pending = mine.body.bookings.find((b) => b.reference === unpaid.body.reference);
      assert.equal(pending.ticketCode, undefined);
    });

    it('staff scan once (admitted), and a second scan is refused as a duplicate', async () => {
      const { eventId, staff, attendee, ticket } = await paidTicket();
      const first = await call('POST', '/api/checkin', { token: staff, body: { eventId, code: ticket.ticketCode } });
      assert.equal(first.status, 200);
      assert.equal(first.body.admitted, true);

      const second = await call('POST', '/api/checkin', { token: staff, body: { eventId, code: ticket.ticketCode } });
      assert.equal(second.status, 409);
      assert.deepEqual(Object.keys(second.body.error), ['code', 'message']);
      assert.equal(second.body.error.code, 'ALREADY_CHECKED_IN');
      assert.match(second.body.error.message, new RegExp(first.body.checkedInAt));

      const mine = await call('GET', '/api/bookings', { token: attendee });
      assert.equal(mine.body.bookings[0].status, 'checked_in');
    });

    it('an attendee or an organizer cannot scan: FORBIDDEN', async () => {
      const { eventId, attendee, organizer, ticket } = await paidTicket();
      for (const token of [attendee, organizer]) {
        const result = await call('POST', '/api/checkin', { token, body: { eventId, code: ticket.ticketCode } });
        assert.equal(result.status, 403);
        assert.equal(result.body.error.code, 'FORBIDDEN');
      }
      const anonymous = await call('POST', '/api/checkin', { body: { eventId, code: ticket.ticketCode } });
      assert.equal(anonymous.status, 401);
    });

    it('a forged code is a 400 INVALID_TICKET', async () => {
      const { eventId, staff } = await paidTicket();
      const forged = signTicket('ABCDEFGH', AUTH_SECRET); // signed with the wrong secret
      const result = await call('POST', '/api/checkin', { token: staff, body: { eventId, code: forged } });
      assert.equal(result.status, 400);
      assert.equal(result.body.error.code, 'INVALID_TICKET');
    });

    it('simultaneous scans over HTTP: exactly one 200', async () => {
      const { eventId, staff, ticket } = await paidTicket();
      const results = await Promise.all(
        Array.from({ length: 8 }, () => call('POST', '/api/checkin', { token: staff, body: { eventId, code: ticket.ticketCode } })),
      );
      assert.equal(results.filter((r) => r.status === 200).length, 1);
      assert.equal(results.filter((r) => r.status === 409).length, 7);
    });

    it('too many login attempts from one address get 429 with Retry-After', async () => {
      const attempt = () => call('POST', '/api/auth/login', { body: { email: 'nobody@example.com', password: 'wrong-password' } });
      for (let i = 0; i < 3; i += 1) assert.equal((await attempt()).status, 401);
      const blocked = await attempt();
      assert.equal(blocked.status, 429);
      assert.equal(blocked.body.error.code, 'RATE_LIMITED');
      assert.ok(Number(blocked.headers.get('retry-after')) > 0);
    });

    it('every response carries the security headers', async () => {
      const response = await fetch(`${baseUrl}/health`);
      assert.match(response.headers.get('content-security-policy'), /script-src 'self'/);
      assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
      assert.equal(response.headers.get('referrer-policy'), 'no-referrer');
      assert.equal(response.headers.get('x-frame-options'), 'DENY');
    });

    it('refuses to start with the same secret for logins and tickets', () => {
      assert.throws(() => createTicketingServer({ authSecret: AUTH_SECRET, ticketSecret: AUTH_SECRET }));
    });
  });
}
