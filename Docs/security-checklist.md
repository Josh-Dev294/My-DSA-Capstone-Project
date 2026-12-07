# Security checklist

- **Passwords:** Never stored or returned in plaintext. Password digests use random-salt scrypt with constant-time verification.
- **Login tokens:** Signed with `AUTH_SECRET` and expired after a short lifetime. Protected routes require a Bearer token.
- **Ticket codes:** Signed separately with `TICKET_SECRET`. QR payloads contain only a booking reference and issued-at time.
- **Check-in:** Staff role is required. Scans verify HMAC signatures and use one atomic booking status update to prevent simultaneous duplicate admission.
- **Private booking data:** Attendees can list and read only their own bookings.
- **Secrets:** Real secrets belong in environment variables or a local `.env`, never in Git. `.env.example` contains placeholders only.
- **Browser security:** Responses use a restrictive CSP, `X-Content-Type-Options: nosniff`, and `Referrer-Policy: no-referrer`.
- **Brute-force protection:** Login and check-in requests are limited per IP with an in-memory rate limiter.
