# Build 4 API examples

> Build 7 replaces the Build 4 `x-user-id` identity header with login and
> Bearer tokens. Start by signing up or logging in and copy `token` into
> `Authorization: Bearer <TOKEN>`. Signup and login examples:
>
> `POST /api/auth/signup` with `{ "email": "owner@example.com", "password": "password123", "role": "organizer" }`
>
> `POST /api/auth/login` with `{ "email": "owner@example.com", "password": "password123" }`

Start the server with `npm start`. The API listens on `http://localhost:3000` by
default. All data is held in memory and is cleared when the server restarts.

The examples use `curl.exe` for Windows PowerShell. Copy the event, tier,
booking reference IDs and login tokens from each response into the placeholders
in later calls. Protected routes require `Authorization: Bearer <TOKEN>`.

## 1. Create an event

```powershell
curl.exe -i -X POST http://localhost:3000/api/events `
  -H "Content-Type: application/json" `
  -H "Authorization: Bearer <ORGANIZER_TOKEN>" `
  --data-raw '{"title":"Lagos Jazz Night","city":"Lagos","venue":"Main Hall","date":"2027-05-01T19:00:00.000Z"}'
```

Copy the returned event `id` as `<EVENT_ID>`.

## 2. Add a ticket tier

```powershell
curl.exe -i -X POST http://localhost:3000/api/events/<EVENT_ID>/tiers `
  -H "Content-Type: application/json" `
  -H "Authorization: Bearer <ORGANIZER_TOKEN>" `
  --data-raw '{"name":"General","priceCents":1250,"capacity":20}'
```

Copy the returned tier `id` as `<TIER_ID>`.

## 3. Publish the event

```powershell
curl.exe -i -X POST http://localhost:3000/api/events/<EVENT_ID>/publish `
  -H "Authorization: Bearer <ORGANIZER_TOKEN>"
```

## 4. Search published events

```powershell
curl.exe -i "http://localhost:3000/api/events?q=jazz&city=lagos&sortBy=price&onlyAvailable=true"
```

Supported query parameters are `q`, `city`, `from`, `to`, `maxPriceCents`,
`onlyAvailable`, and `sortBy` (`date`, `price`, or `availability`).

## 5. Book tickets

```powershell
curl.exe -i -X POST http://localhost:3000/api/bookings `
  -H "Content-Type: application/json" `
  -H "Authorization: Bearer <ATTENDEE_TOKEN>" `
  --data-raw '{"eventId":"<EVENT_ID>","tierId":"<TIER_ID>","quantity":2}'
```

Copy the returned booking `reference` as `<BOOKING_REFERENCE>`.

## 6. Try a declined mock payment

The mock gateway receives only the decline flag, never a card number. A declined
payment leaves the booking pending so it can be retried.

```powershell
curl.exe -i -X POST http://localhost:3000/api/bookings/<BOOKING_REFERENCE>/pay `
  -H "Content-Type: application/json" `
  -H "Authorization: Bearer <ATTENDEE_TOKEN>" `
  --data-raw '{"simulateDecline":true}'
```

## 7. Retry payment successfully

```powershell
curl.exe -i -X POST http://localhost:3000/api/bookings/<BOOKING_REFERENCE>/pay `
  -H "Content-Type: application/json" `
  -H "Authorization: Bearer <ATTENDEE_TOKEN>" `
  --data-raw '{"simulateDecline":false}'
```

## 8. Cancel a pending booking

Create a second booking using step 5, then cancel its reference before paying:

```powershell
curl.exe -i -X POST http://localhost:3000/api/bookings/<PENDING_BOOKING_REFERENCE>/cancel `
  -H "Authorization: Bearer <ATTENDEE_TOKEN>"
```

Paid bookings cannot be cancelled in Build 4.

## 9. Unpublish the event

```powershell
curl.exe -i -X POST http://localhost:3000/api/events/<EVENT_ID>/unpublish `
  -H "Authorization: Bearer <ORGANIZER_TOKEN>"
```
