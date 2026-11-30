# Build 3 Architecture

## Layers

```mermaid
flowchart TD
  Client --> Routes
  Routes --> Services
  Services --> DomainRules
  Services --> Repositories
  Repositories --> Database
```

- **Routes** translate HTTP requests and responses; they may call services, but must not contain business rules or access storage directly.
- **Services** coordinate use cases; they may call domain rules and repositories, but must not handle HTTP or bypass the domain rules.
- **Domain rules** enforce business invariants; they may use plain data and return results, but must not perform I/O or depend on services, repositories, or HTTP.
- **Repositories** read and write data; they may use the database, but must not make business decisions or call services or routes.

## Data model

```mermaid
erDiagram
  USERS ||--o{ EVENTS : organizes
  USERS ||--o{ BOOKINGS : makes
  EVENTS ||--|{ TICKET_TIERS : offers
  EVENTS ||--o{ BOOKINGS : receives
  TICKET_TIERS ||--o{ BOOKINGS : reserves

  USERS {
    string id PK
    string name
    string email
    string role
  }
  EVENTS {
    string id PK
    string organizer_id FK
    string title
    string city
    string venue
    datetime date
    string status
  }
  TICKET_TIERS {
    string id PK
    string event_id FK
    string name
    integer price_cents
    integer capacity
    integer sold
  }
  BOOKINGS {
    string id PK
    string attendee_id FK
    string event_id FK
    string tier_id FK
    integer quantity
    integer total_cents
    string status
  }
```

## Booking life cycle

```mermaid
stateDiagram-v2
  [*] --> pending
  pending --> paid
  pending --> cancelled
  paid --> checked_in
  paid --> refunded
  paid --> cancelled
  cancelled --> [*]
  refunded --> [*]
  checked_in --> [*]
```
