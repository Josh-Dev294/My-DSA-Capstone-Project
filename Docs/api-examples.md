# Build 4 API examples

Start the server with `npm start`. The API listens on `http://localhost:3000` by
default. All data is held in memory and is cleared when the server restarts.

The examples use `curl.exe` for Windows PowerShell. Copy the event, tier, and
booking reference IDs from each response into the placeholders in later calls.
The `x-user-id` header identifies the caller for this build; it is not login
authentication.

## 1. Create an event

```powershell
curl.exe -i -X POST http://localhost:3000/api/events `
  -H "Content-Type: application/json" `
  -H "x-user-id: organizer-1" `
  --data-raw '{"title":"Lagos Jazz Night","city":"Lagos","venue":"Main Hall","date":"2027-05-01T19:00:00.000Z"}'
```

Copy the returned event `id` as `<EVENT_ID>`.

## 2. Add a ticket tier

```powershell
curl.exe -i -X POST http://localhost:3000/api/events/<EVENT_ID>/tiers `
  -H "Content-Type: application/json" `
  -H "x-user-id: organizer-1" `
  --data-raw '{"name":"General","priceCents":1250,"capacity":20}'
```

Copy the returned tier `id` as `<TIER_ID>`.

## 3. Publish the event

```powershell
curl.exe -i -X POST http://localhost:3000/api/events/<EVENT_ID>/publish `
  -H "x-user-id: organizer-1"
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
  -H "x-user-id: attendee-1" `
  --data-raw '{"eventId":"<EVENT_ID>","tierId":"<TIER_ID>","quantity":2}'
```

Copy the returned booking `reference` as `<BOOKING_REFERENCE>`.

## 6. Try a declined mock payment

The mock gateway receives only the decline flag, never a card number. A declined
payment leaves the booking pending so it can be retried.

```powershell
curl.exe -i -X POST http://localhost:3000/api/bookings/<BOOKING_REFERENCE>/pay `
  -H "Content-Type: application/json" `
  -H "x-user-id: attendee-1" `
  --data-raw '{"simulateDecline":true}'
```

## 7. Retry payment successfully

```powershell
curl.exe -i -X POST http://localhost:3000/api/bookings/<BOOKING_REFERENCE>/pay `
  -H "Content-Type: application/json" `
  -H "x-user-id: attendee-1" `
  --data-raw '{"simulateDecline":false}'
```

## 8. Cancel a pending booking

Create a second booking using step 5, then cancel its reference before paying:

```powershell
curl.exe -i -X POST http://localhost:3000/api/bookings/<PENDING_BOOKING_REFERENCE>/cancel `
  -H "x-user-id: attendee-1"
```

Paid bookings cannot be cancelled in Build 4.

## 9. Unpublish the event

```powershell
curl.exe -i -X POST http://localhost:3000/api/events/<EVENT_ID>/unpublish `
  -H "x-user-id: organizer-1"
```
