// Build 9: limit how often one IP address may try something, such as logging in
// or scanning tickets. Without a limit, a script can guess passwords or ticket
// codes as fast as the server answers.
//
// A fixed window: each key (an IP address) gets `limit` tries per `windowMs`.
// When the window ends, the count starts again. It lives in this one process,
// which is fine for one server; several servers would need a shared store.

import { DomainError } from '../domain/errors.js';

export function createRateLimiter({ limit, windowMs, now = Date.now }) {
  if (!Number.isInteger(limit) || limit < 1) throw new RangeError('limit must be a positive integer');
  if (!Number.isInteger(windowMs) || windowMs < 1) throw new RangeError('windowMs must be a positive integer');

  const windows = new Map(); // key -> { count, resetsAt }

  // Forget windows that have ended, so the map cannot grow forever.
  function sweep(time) {
    for (const [key, window] of windows) if (window.resetsAt <= time) windows.delete(key);
  }

  return {
    // Counts one try. Throws RATE_LIMITED once the key has used up its window.
    hit(key) {
      const time = now();
      if (windows.size > 10_000) sweep(time);

      let window = windows.get(key);
      if (!window || window.resetsAt <= time) {
        window = { count: 0, resetsAt: time + windowMs };
        windows.set(key, window);
      }
      window.count += 1;
      if (window.count > limit) {
        const retryAfterSeconds = Math.ceil((window.resetsAt - time) / 1000);
        throw new DomainError('RATE_LIMITED', `Too many attempts. Try again in ${retryAfterSeconds} seconds.`, {
          retryAfterSeconds,
        });
      }
    },
  };
}

// The address a request came from. We do not trust X-Forwarded-For: anyone can
// send that header, so it would let a script pick a fresh "IP" on every try.
export function clientAddress(request) {
  return request.socket?.remoteAddress ?? 'unknown';
}
