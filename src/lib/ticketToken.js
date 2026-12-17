// Build 9 (S14, S15): the code inside a ticket's QR image.
//
// A ticket code is three parts joined by dots:   v1.payload.signature
//
// The payload holds only the booking reference and when the code was issued:
// no name, no email, nothing personal. The server signs it with HMAC-SHA256
// and a secret only it knows. Anyone can READ a code, but an edited or made-up
// code fails the signature check, so staff can trust what they scan.
//
// The secret is NOT the login-token secret. If one leaks, the other still holds:
// a stolen ticket secret cannot mint logins, and a stolen login secret cannot
// mint tickets.

import { createHmac, timingSafeEqual } from 'node:crypto';

const VERSION = 'v1';

const sign = (data, secret) => createHmac('sha256', secret).update(data).digest();

function requireSecret(secret) {
  if (typeof secret !== 'string' || secret.length < 16) {
    throw new TypeError('The ticket secret must be a string of at least 16 characters');
  }
}

export function signTicket(reference, secret, { now = Date.now } = {}) {
  requireSecret(secret);
  if (typeof reference !== 'string' || reference.length === 0) throw new TypeError('reference must be a non-empty string');
  const payload = Buffer.from(JSON.stringify({ ref: reference, iat: Math.floor(now() / 1000) })).toString('base64url');
  const signature = sign(`${VERSION}.${payload}`, secret).toString('base64url');
  return `${VERSION}.${payload}.${signature}`;
}

// Returns { reference, issuedAt } for a genuine code, or null for anything else:
// not a code, edited, made up, or signed with another secret.
export function verifyTicket(code, secret) {
  requireSecret(secret);
  const parts = String(code ?? '').trim().split('.');
  if (parts.length !== 3) return null;
  const [version, payload, signature] = parts;
  if (version !== VERSION) return null;

  try {
    const expected = sign(`${version}.${payload}`, secret);
    const actual = Buffer.from(signature, 'base64url');
    // timingSafeEqual takes the same time however many bytes match, so an
    // attacker cannot guess the signature one byte at a time by timing replies.
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;

    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString());
    if (typeof claims.ref !== 'string' || typeof claims.iat !== 'number') return null;
    return { reference: claims.ref, issuedAt: new Date(claims.iat * 1000).toISOString() };
  } catch {
    return null;
  }
}
