// Build 9: staff scan a ticket's QR code at the door (S14), and forged,
// repeated or cancelled tickets are turned away (S15).
//
// The order of the checks matters:
//   1. Is the code genuine? (signature)        no -> INVALID_TICKET
//   2. Is it for THIS event?                   no -> WRONG_EVENT
//   3. Is the booking still good?              cancelled/refunded/unpaid -> TICKET_NOT_VALID
//   4. Check in with ONE atomic UPDATE.        already used -> ALREADY_CHECKED_IN
//
// Step 4 never reads the status and then writes it. Two staff scanning the same
// ticket at the same moment both reach step 4, and the database lets exactly
// one of them change the row.

import { DomainError } from '../domain/errors.js';
import { requireText } from '../domain/validation.js';
import { verifyTicket } from '../lib/ticketToken.js';

const NOT_VALID_REASON = {
  pending: 'This booking was never paid',
  cancelled: 'This booking was cancelled',
  refunded: 'This booking was refunded',
};

export function createCheckinService({ repository, ticketSecret, now = () => new Date() }) {
  function alreadyCheckedIn(booking) {
    return new DomainError('ALREADY_CHECKED_IN', `This ticket was first scanned at ${booking.checkedInAt}`, {
      reference: booking.reference,
      firstCheckedInAt: booking.checkedInAt,
    });
  }

  function notValid(booking) {
    return new DomainError('TICKET_NOT_VALID', NOT_VALID_REASON[booking.status] ?? 'This ticket cannot be used', {
      reference: booking.reference,
      status: booking.status,
    });
  }

  return {
    async checkIn(staffId, input) {
      if (input === null || typeof input !== 'object' || Array.isArray(input)) {
        throw new DomainError('VALIDATION', 'Request body must be a JSON object');
      }
      const eventId = requireText(input.eventId, 'eventId');
      const code = requireText(input.code, 'code');

      const ticket = verifyTicket(code, ticketSecret);
      // Edited, made up, or signed with another secret: we say no more than "invalid".
      if (!ticket) throw new DomainError('INVALID_TICKET', 'This is not a valid ticket');

      const booking = await repository.findBookingByReference(ticket.reference);
      if (!booking) throw new DomainError('INVALID_TICKET', 'This is not a valid ticket');

      if (booking.eventId !== eventId) {
        throw new DomainError('WRONG_EVENT', 'This ticket is for a different event');
      }
      if (booking.status === 'checked_in') throw alreadyCheckedIn(booking);
      if (booking.status !== 'paid') throw notValid(booking);

      const checkedInAt = now().toISOString();
      const won = await repository.checkInBooking(booking.reference, checkedInAt);
      if (!won) {
        // Someone else changed the booking between our read and our UPDATE:
        // another scan got there first, or it was cancelled. Say which.
        const latest = await repository.findBookingByReference(booking.reference);
        if (latest?.status === 'checked_in') throw alreadyCheckedIn(latest);
        throw notValid(latest ?? booking);
      }

      const tier = await repository.findTier(booking.tierId);
      return {
        admitted: true,
        reference: booking.reference,
        quantity: booking.quantity,
        tierName: tier?.name,
        checkedInAt,
        checkedInBy: staffId,
      };
    },
  };
}
