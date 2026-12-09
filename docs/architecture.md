# Architecture

```mermaid
flowchart LR
  Browser --> Tunnel[Cloudflare HTTPS tunnel]
  Tunnel --> Proxy[Nginx on Ubuntu VM]
  Proxy --> Express
  Express --> React[React static bundle]
  Express --> PG[(Private PostgreSQL)]
  Express --> Stripe[Stripe test Checkout]
  Stripe -->|Signed webhook| Express
  Feed[Authorized feed producer] -->|Read-only JSON mount| Express
  PG -->|pg_dump| Backups
  Express -->|Notification outbox| SMTP
```

## PostgreSQL schema

```mermaid
erDiagram
  ACCOUNTS ||--o{ SESSIONS : authorizes
  ACCOUNTS ||--o{ BUILDS : saves
  BUILDS ||--o{ BUILD_PARTS : contains
  COMPONENTS ||--o{ BUILD_PARTS : referenced_by
  COMPONENTS ||--o{ OFFERS : listed_as
  SUPPLIERS ||--o{ OFFERS : publishes
  OFFERS ||--o{ OFFER_HISTORY : observed_in
  ACCOUNTS ||--o{ ORDERS : places
  ORDERS ||--o{ ORDER_EVENTS : tracks
  ORDERS ||--o| PURCHASE_REVIEWS : requires
  ACCOUNTS ||--o{ PURCHASE_REVIEWS : approves
  ACCOUNTS ||--o{ AUDIT_LOG : acts
```

| Relations | Purpose |
| --- | --- |
| `accounts`, `sessions` | Unique normalized email, Argon2id password hash and database sessions keyed by a token hash. Expired sessions are cleaned periodically. |
| `components` | Manufacturer and model identity, SKU and category. JSONB stores category-specific hardware attributes. Media requires an accompanying credit. |
| `suppliers`, `offers`, `offer_history` | Supplier health and allowed refresh interval. Offers have unique supplier/SKU/location identity, cents-based prices, quantity, source and observation time. Historical rows record changes to price, shipping, stock or source. |
| `builds`, `build_parts` | User-owned or explicitly shared configurations. Parts and quantities are independent of mutable prices. |
| `store_settings`, `discounts` | Basis-point rates, cent-denominated fees, preferred Micro Center location and promotion codes. |
| `orders`, `order_events`, `stripe_events` | Immutable quote snapshot, per-account request identity, unique Checkout Session, event deduplication and order stage timeline. |
| `purchase_reviews` | At most one approved test procurement review per paid order, recording the approver and the recalculated procurement snapshot. |
| `service_requests` | Repair and support requests with an optional requested slot. A database constraint prevents two confirmed repairs in the same slot. |
| `audit_log`, `mail_outbox` | Administrative changes and durable messages. Webhook and stage changes enqueue mail in the same transaction. SMTP retries can deliver a duplicate if delivery succeeded before the transaction failed. |

Migrations run transactionally under a PostgreSQL advisory lock. Indexes support owner-scoped queries, offer selection, time-ordered offer history, session expiration and pending mail.

## Quotes and verification

The server resolves stable component IDs and quantities, then checks compatibility, landed cost and availability. Missing or critical hardware constraints, unavailable offers and insufficient margin block checkout. Prices use integer cents. The fee estimator assumes 2.9% + 30¢, and taxes and outbound shipping are configured estimates. There is no destination-based tax or carrier rate engine.

Scheduled feed synchronization uses persisted observations as a cache. Checkout refreshes configured feeds, rejects stale selected authorized observations, resolves components again and rejects a changed total. Demo and manually entered offers carry their own source labels. Historical offer data alone cannot independently confirm stock. Procurement approval checks payment, stage, latest recorded availability, observed price increases and the current margin floor.

Coverage depends on the hardware attributes supplied. BIOS checks use explicitly documented generation and firmware support. Radiator placement and shared storage lanes can still require review. No supplier purchase calls are present.
