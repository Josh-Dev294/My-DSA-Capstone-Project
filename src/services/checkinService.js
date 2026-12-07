import { DomainError } from "../domain/errors.js";
import { verifyTicketToken } from "../lib/ticketToken.js";

function requireText(value, label) {
  if (typeof value !== "string" || typeof value === "string" && value.trim().length === 0) {
    throw new DomainError(`${label} must be a non-empty string.`, "VALIDATION");
  }
  return value.trim();
}

export async function checkInTicket(repository, payload, details, ticketSecret, now = new Date()) {
  if (payload?.role !== "staff") {
    throw new DomainError("Only staff can check in tickets.", "FORBIDDEN");
  }
  requireText(details?.code, "Ticket code");
  requireText(details?.eventId, "Event id");
  const ticket = verifyTicketToken(details.code, ticketSecret);
  return repository.checkInBooking(
    ticket.reference,
    details.eventId,
    payload.sub,
    now
  );
}
