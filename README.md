# Xodis Technologies

Xodis is a custom PC storefront, configurator and service desk. React and TypeScript power the storefront. Express handles server-side quotes, account sessions and test checkout. PostgreSQL stores components, supplier offers, saved builds, orders and repair requests.

The optional demo seed contains 19 example products and gaming and workstation presets. Existing catalog records can be stocked through the inventory dashboard. Offers in the demonstration catalog are labeled with their source and observation time. Stripe accepts test credentials only and the procurement workflow records administrative approval without transmitting purchases.

The storefront and builder list enabled products with positive Xodis stock. To add or update stock, use **Admin dashboard → Inventory**. The demo can show its labeled sample inventory until a store stock record is entered for the same product.

## Screenshots

![Xodis homepage, service pathways, and component navigation](docs/screenshots/home.webp)

| Budget wizard | Read-only recruiter dashboard |
| --- | --- |
| ![Budget recommendation wizard with sourced specifications](docs/screenshots/wizard.webp) | ![Recruiter dashboard with labeled fictional business examples](docs/screenshots/dashboard.webp) |

## How it works

```mermaid
flowchart LR
  Browser -->|UI / JSON| Express
  Express -->|Query / transaction| PostgreSQL
  Admin[Staff inventory import] -->|Stock and pricing| PostgreSQL
  Express -->|Secret key in test mode| Stripe[Stripe Test Checkout]
  Stripe -->|Signed webhook| Express
  Express -->|Offer and compatibility snapshot| Documents[Quote and invoice PDFs]
```

The browser shares builds by UUID and keeps comparison selections in session storage. The server recalculates quotes in cents from enabled components, Xodis stock, compatibility rules, and configured pricing. Assembly cost and procurement totals are retained in the order's pricing snapshot for administrators. PDF quotes and invoices come from server-calculated data.

## Portfolio mode

Set `DEMO_MODE=true`, `SEED_DEMO=true`, and `PORTFOLIO_DEMO=true` on an isolated demo or test database. Open **Your account → Open recruiter demo** for a reserved read-only demo account with fictional financial examples and repair examples. The recruiter dashboard uses public catalog totals and cannot access customer records, real admin routes, or write operations.

To exercise checkout, create a normal demo customer, configure a PC, add it to the cart, and choose **Simulate checkout**. Simulation creates a labeled test order and an invoice without contacting Stripe, sending email, or approving procurement. Leave `PORTFOLIO_DEMO=false` on instances storing customer information. Stripe-hosted checkout, when configured, accepts only `sk_test_` keys.

Contact Us submissions are recorded in the staff dashboard under **Contact Messages**. The local demo can use a separately provisioned username login over loopback. Deployed instances use the regular administrator account configured during bootstrap.

## Run with Docker Compose

1. Install Docker Engine with Compose v2. Copy `.env.example` to `.env`.
2. Set a strong alphanumeric `POSTGRES_PASSWORD`, `PUBLIC_URL=http://localhost:8080`, and a local `ADMIN_EMAIL` and `ADMIN_PASSWORD` of at least 16 characters. Compose uses the same password to configure the database connection. Restrict access to the environment file.
3. Run `docker compose up -d --build` and open `http://localhost:8080`. The migration service creates the schema and seeds the catalog before the app starts.
4. Use **Prebuilt PCs → Configure Vector** for a complete build. Try the seeded discount `XODIS5`. Sign in with the bootstrap account to open **Admin dashboard**.

## Run for development

Use Node.js 24+, npm and a working PostgreSQL 18 instance. Set `DATABASE_URL` to an empty local development database, `SEED_DEMO=true`, and `PUBLIC_URL=http://localhost:5173` in `.env`.

```sh
npm ci
npm run db:setup
npm run dev
```

Vite serves the storefront on port 5173 and proxies API calls to Express on port 3000. Run `npm test` and `npm run build` for the unit tests and type-checked bundle. Run `npm run test:integration` against a disposable seeded PostgreSQL database with the bootstrap admin environment variables set. The integration suite creates fixture records. To run browser tests, use the same disposable database and run `npx playwright install chromium` followed by `npm run test:e2e`. Supply the disposable bootstrap admin credentials to exercise staff pages. It starts a production-mode server on port 3105 and accepts `XODIS_TEST_ORIGIN` to use an existing test server.

## Stripe and notifications

Set `STRIPE_SECRET_KEY` to your test secret and `STRIPE_WEBHOOK_SECRET` to the signing secret for the test endpoint. In local development, Stripe CLI can forward events to `http://localhost:3000/api/stripe/webhook`. Register `checkout.session.completed` and `checkout.session.async_payment_succeeded`. The handler reconciles the signed event against the order and marks it paid only when the session, amount and currency match. Use Stripe test payment details. Set `SMTP_URL` and `SMTP_FROM` to deliver confirmation and order status emails. The outbox retains messages pending delivery. [Stripe Checkout documentation](https://docs.stripe.com/payments/existing-customers?platform=web&ui=stripe-hosted)

## Project documentation

- [Audit, implementation plan, verification and limitations](docs/site-audit.md)
- [Catalog sources, counts, CSV imports and known gaps](docs/catalog-expansion.md)
- [Supplier access and licensing research](docs/suppliers.md)
- [Implementation phases](docs/plan.md)
- [Architecture and database schema](docs/architecture.md)
- [API reference](docs/api.md)
- [Deployment and backups](docs/deployment.md)

The banner image is an original generated illustration. Component entries use model-specific illustration cards with generated hardware art unless an administrator supplies licensed product photography and credits. Illustrations identify the model without claiming to reproduce its physical design.
