# Event Ticketing and Booking

A full-stack event ticketing web application built with HTML, CSS, JavaScript, Node.js and SQLite. The project allows visitors to browse events, attendees to book and manage tickets, and organizers to create and publish events.

The application includes ticket capacity limits, mock payments, refunds, a waitlist, and SQLite data storage. No real money is processed.

## Group 21 collaborators

1. **Afolabi Joshua** - Team Lead
2. **Temiloluwa Divine** - Member
3. **Basil Somto** - Member

## Features

### Attendees

- Browse and search published events
- Filter events by city, date, or maximum price
- Sort events by date, price, or available seats
- Create an account and log in
- Reserve tickets
- Complete a simulated payment
- View personal bookings
- Get a refund quote and cancel eligible paid bookings
- Join a waitlist and accept available waitlist offers

### Organizers

- Create an account with the organizer role
- Create events
- Add ticket tiers with different prices and capacities
- Publish or unpublish events

### Application behavior

- Ticket quantities and balances are stored as whole cents
- Ticket inventory is protected against overselling
- Pending bookings expire after 10 minutes
- Data persists in SQLite between server restarts
- Failed mock payments do not charge or confirm a booking
- Account passwords are hashed

## Technology used

| Part | Technology |
| --- | --- |
| Frontend | HTML, CSS and JavaScript |
| Backend | Node.js |
| Database | SQLite through Node.js built-in `node:sqlite` |
| Authentication | Email/password signup and login with bearer tokens |
| Testing | Node.js built-in test runner |
| External dependencies | None |

Node.js **22.13 or newer** is required.

## Before you begin

You need:

- Node.js 22.13 or newer
- Git
- A modern web browser
- Windows PowerShell or another terminal

Check your installations:

```powershell
node --version
npm --version
git --version
```

The Node.js version must start with `v22.13.0` or a later version.

If Node.js is missing or outdated, install the current Node.js LTS release from [nodejs.org](https://nodejs.org/) and open a new terminal.

## Installation

### 1. Clone the project

```powershell
git clone https://github.com/Josh-Dev294/My-DSA-Capstone-Project.git
cd My-DSA-Capstone-Project
```

If you have already downloaded or opened the project, open a terminal in the project folder. The terminal should show a `package.json` file when you run:

```powershell
Get-ChildItem package.json
```

### 2. Install dependencies

No third-party packages are required for this project.

```powershell
npm install
```

`npm install` may complete quickly because the package currently has no external dependencies.

### 3. Start the server

```powershell
npm start
```

Keep this terminal open while using the application.

The server runs at:

- Website: <http://localhost:3000>
- Health check: <http://localhost:3000/health>

If port 3000 is already in use, choose another port:

```powershell
$env:PORT=3001
npm start
```

Then open <http://localhost:3001>.

To stop the server, press `Ctrl+C` in the terminal.

## Using the website

### Browse events

1. Open <http://localhost:3000>.
2. Search for an event by title or venue.
3. Filter by city or maximum ticket price.
4. Sort by date, price, or available seats.
5. Select an event to open its ticket options.

### Create an attendee account

1. Open <http://localhost:3000/login.html>.
2. Select **Sign up** under **Action**.
3. Enter an email address and a password of at least eight characters.
4. Select **Attendee** as the role.
5. Select **Sign up**.

You will be redirected to **My tickets** after successful registration.

### Create an organizer account

1. Open <http://localhost:3000/login.html>.
2. Select **Sign up**.
3. Enter an email address and a password of at least eight characters.
4. Select **Organizer** as the role.
5. Select **Sign up**.

You will be redirected to the organizer dashboard.

### Create and publish an event

1. Sign in or sign up as an organizer.
2. Open <http://localhost:3000/organizer.html>.
3. Enter the event title, city, venue, and date.
4. Select **Create event**.
5. Enter a ticket tier name, price in cents, and capacity.
6. Select **Add tier**.
7. Add more tiers if needed.
8. Select **Publish event**.

The event will then appear in the public event list.

Example tier values:

- Name: `General`
- Price: `5000`
- Capacity: `100`

In this example, `5000` cents equals 50.00 in the chosen currency.

### Buy tickets

1. Open <http://localhost:3000>.
2. Select an event.
3. Choose a ticket tier and quantity.
4. Select **Start checkout**.
5. Complete the mock payment.
6. Select **My tickets** or open <http://localhost:3000/tickets.html> to view the booking.

Payments are simulated. Do not enter real card details.

To test a declined payment, send `simulateDecline: true` in an API payment request. On the website, the normal mock payment flow should complete successfully.

### Cancel or refund a booking

1. Open <http://localhost:3000/tickets.html>.
2. Find the booking.
3. Request or view its refund quote.
4. Cancel the booking if it is eligible.

The refund amount depends on how close the cancellation is to the event date. Cancelled seats are released for future bookings or waitlist offers.

### Join a waitlist

An attendee can join the waitlist for a sold-out ticket tier.

1. Sign in as an attendee.
2. Open the sold-out event.
3. Join the waitlist for the unavailable tier.
4. Open <http://localhost:3000/tickets.html>.
5. Check **Waitlist offers** periodically.
6. Accept an offer before it expires.

## Seed sample data

The database can be initialized with one sample event:

```powershell
npm run seed
npm start
```

The seed command creates a published event named **Summer Sounds** with General and VIP tiers. Running the command again does not duplicate the event.

The database is stored at:

```text
data/ticketing.db
```

Set a different database path before starting the server:

```powershell
$env:DATABASE_PATH="C:\temp\ticketing.db"
npm start
```

## Useful commands

| Command | Purpose |
| --- | --- |
| `npm start` | Start the website and API |
| `npm test` | Run the automated test suite |
| `npm run seed` | Add the sample event to SQLite |
| `npm run demo` | Run the terminal domain demonstration |
| `npm run benchmark` | Compare booking lookup using arrays and maps |
| `npm run oversell` | Test concurrent ticket purchasing against overselling |

Example:

```powershell
npm test
npm run demo
npm run benchmark
```

## API quick start

With the server running, open <http://localhost:3000/health>. A healthy server returns:

```json
{
  "status": "ok"
}
```

Create an organizer account:

```powershell
curl.exe -i -X POST http://localhost:3000/api/auth/signup `
  -H "Content-Type: application/json" `
  --data-raw '{"email":"organizer@example.com","password":"password123","role":"organizer"}'
```

Copy the `token` from the response. Use it as a bearer token:

```powershell
$TOKEN="<TOKEN_FROM_SIGNUP>"
```

Create an event:

```powershell
curl.exe -i -X POST http://localhost:3000/api/events `
  -H "Content-Type: application/json" `
  -H "Authorization: Bearer $TOKEN" `
  --data-raw '{"title":"Lagos Jazz Night","city":"Lagos","venue":"Main Hall","date":"2027-05-01T19:00:00.000Z"}'
```

Additional request examples are available in [Docs/api-examples.md](Docs/api-examples.md).

## Project structure

```text
public/             Browser interface, styles and frontend JavaScript
src/domain/         Core booking, inventory and waitlist rules
src/services/       Application and role-specific business rules
src/repositories/   SQLite and in-memory data access
src/db/             SQLite connection and database schema
src/http/           HTTP server and API routes
src/jobs/           Booking and waitlist maintenance
scripts/            Demo, seed and overselling scripts
test/               Automated tests
Docs/               Project documentation
data/ticketing.db   Default SQLite database
```

## Resetting local data

To remove all accounts, events, bookings and waitlist records, stop the server and delete the database:

```powershell
Remove-Item -Recurse -Force .\data
```

Restart the server to create a fresh database. Run `npm run seed` afterward if you want the sample event.

## Troubleshooting

### `node` is not recognized

Install Node.js 22.13 or newer, then close and reopen the terminal.

### `npm` is not recognized

Reinstall Node.js and ensure the Node.js installation directory is included in your `PATH`.

### `Cannot find module`

Make sure the terminal is inside the project folder:

```powershell
cd C:\Users\admin\Desktop\My DSA Capstone Project
```

### Port 3000 is already in use

Start the server on another port:

```powershell
$env:PORT=3001
npm start
```

### Login or signup fails

- Use a valid email address.
- Use at least eight characters for the password.
- Make sure the server is still running.
- Check the server terminal for error messages.

### Changes do not appear

- Refresh the browser.
- Stop the server with `Ctrl+C`.
- Restart it with `npm start`.
- Use a new browser window if you need to change login accounts.

## Security note

The project uses a development-only authentication secret when `AUTH_SECRET` is not configured. For a deployed or shared environment, set a long, private value before starting the server:

```powershell
$env:AUTH_SECRET="replace-with-a-long-random-secret"
npm start
```

Do not commit passwords, authentication secrets or real payment information to Git.
