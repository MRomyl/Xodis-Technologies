# Xodis Technologies

**A full-stack custom PC storefront, compatibility-guided builder, and repair desk.**

Xodis lets customers configure a PC using available store inventory, compare components, share builds, and download a quote. Staff can manage inventory and prices, track orders and costs, and respond to repair requests and contact messages from one dashboard.

![Xodis homepage showing custom PC builds and repair services](docs/screenshots/home.webp)

## Features

| Area | What you can do |
| --- | --- |
| PC Builder | Pick parts by category and see compatibility warnings, estimated power draw, a suggested PSU capacity, and a server-calculated quote. Turn on **Guided build** for a step-by-step walkthrough or switch back to the full parts list. |
| Recommendations | Get a starting configuration based on your budget, resolution, and primary workload. Explore tiers from $750 to $5,000, with over-budget results labeled. |
| Component catalog | Search and compare up to four products. Browse by manufacturer, price, or technical specification in grid or table view. |
| Saved builds and orders | Save, copy, share, and export builds. Download PDF quotes and invoices and follow order status. |
| Store administration | Import stock from CSV or JSON, edit components, set pricing and margin rules, record assembly and procurement costs, and view stock and price history. |
| Repair and support | Submit repair requests, view service and warranty history, and send messages to the staff inbox. |
| Portfolio demo | Explore a read-only staff dashboard with fictional financial examples. Use a demo customer account to simulate checkout and generate a test invoice. |

| Budget recommendation wizard | Read-only portfolio dashboard |
| --- | --- |
| ![Budget, games, resolution, and workload fields in the recommendation wizard](docs/screenshots/wizard.webp) | ![Portfolio dashboard with labeled fictional financial examples](docs/screenshots/dashboard.webp) |

## Quick start with Docker

You’ll need Docker Engine or Docker Desktop with Compose v2. From the repository root, copy the sample environment file.

```sh
cp .env.example .env
```

Edit `.env` with the following settings. Replace the password and email placeholders with your own local values.

```dotenv
POSTGRES_PASSWORD=replacewithastrongalphanumericpassword
PUBLIC_URL=http://localhost:8080
DEMO_MODE=true
SEED_DEMO=true
PORTFOLIO_DEMO=true
ADMIN_EMAIL=admin@example.test
ADMIN_PASSWORD=replace-with-a-unique-password
```

The bootstrap administrator password must be at least 16 characters. Compose uses `POSTGRES_PASSWORD` to configure both PostgreSQL and its connection URLs.

```sh
docker compose up -d --build
curl -fsS http://localhost:8080/api/health
```

Open [http://localhost:8080](http://localhost:8080). Compose runs the database migrations and optionally seeds the catalog before starting the application. To stop the stack while keeping the database volume, run `docker compose down`.

### Try the demo

1. Open **Prebuilt PCs → Configure Vector** for a complete example build, or open **PC Builder** and turn on **Guided build**.
2. Pick or replace a component and review the quote and compatibility summary. The seeded discount code is `XODIS5`.
3. Create a demo customer account, add a compatible build to your cart, and choose **Simulate checkout**. This records a test order and generates an invoice without taking a payment.
4. Open **Your account → Open recruiter demo** to see the read-only dashboard. Sign in with the administrator credentials you configured if you need to edit inventory or manage customer records.

## Local development

Use Node.js 24+, npm, and a running PostgreSQL 18 instance. Create a PostgreSQL role and database for Xodis, copy `.env.example` to `.env`, and set `DATABASE_URL` to the connection string for that database. Set `PUBLIC_URL=http://localhost:5173` for Vite.

```sh
npm ci
npm run db:setup
npm run dev
```

| Entry point | Address or command |
| --- | --- |
| Vite storefront | `http://localhost:5173` |
| Express API | `http://localhost:3000/api` |
| Health check | `http://localhost:3000/api/health` |
| Build and serve with Express | Set `PUBLIC_URL=http://localhost:3000` in `.env`, then run `npm run build` followed by `NODE_ENV=production npm start` |

Vite proxies requests under `/api` to Express. Run `npm run db:setup` after pulling changes that include new migrations.

### Environment variables

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection string when running directly with Node.js. |
| `POSTGRES_PASSWORD` | Database password used by Docker Compose. |
| `PUBLIC_URL` | Canonical browser origin for sessions, links, and checkout. Match the URL you open in your browser. |
| `DEMO_MODE` | Allows labeled demo stock and test checkout flows. |
| `SEED_DEMO` | Loads 19 example products and demo stock during database setup. |
| `PORTFOLIO_DEMO` | Enables the read-only recruiter dashboard and simulated checkout when demo mode is active. Use an isolated demo database. |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Create a staff administrator during database setup. |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | Optional Stripe test key and webhook signing secret. |
| `SMTP_URL`, `SMTP_FROM` | Optional settings for order confirmation and status emails. |

Store credentials in `.env` or your deployment secret store. The repository tracks `.env.example`.

## Managing inventory

The storefront and builder show enabled products with positive Xodis stock. Staff can add or enable a product under **Admin dashboard → Catalog**, then set its quantity and price under **Admin dashboard → Inventory**. Demo stock is labeled and yields to the store’s inventory record for the same product.

Import stock with a CSV using this format. The example uses the seeded Ryzen 5 7600 component ID and sample values.

```csv
component_id,sku,price,stock,ships
r7600,XODIS-R7600,17900,4,true
```

Prices use integer cents. Reuse the same SKU to update its stock and price. Set stock to zero to remove the product from customer browsing when no positive stock remains.

## Architecture

```mermaid
flowchart LR
  Browser["React + TypeScript"] -->|JSON API| API["Express"]
  Staff["Staff dashboard"] -->|Stock and pricing| API
  API -->|Queries and transactions| DB[("PostgreSQL")]
  API -->|Quote and order data| PDF["PDFKit documents"]
  API -->|Test checkout session| Stripe["Stripe test mode"]
  Stripe -->|Signed webhook| API
```

- **Frontend:** React, TypeScript, and Vite. The builder and catalog use the same component selection flow.
- **Backend:** Express and Zod handle request validation, session authentication, role checks, compatibility rules, and quoting. The server recalculates quote totals and stores a pricing snapshot with each order.
- **Database:** PostgreSQL stores catalog specifications, inventory, stock history, saved builds, orders, repair tickets, and warranties.
- **Deployment:** Docker Compose runs the application, migrations, PostgreSQL, and Nginx. GitHub Actions runs the build and test suite.

## Testing

Run the integration and browser suites against a disposable database. Both create test records. Seed demo inventory and configure a test administrator in that database before running them.

```sh
npm test
npm run build
npm run test:integration
npx playwright install chromium
npm run test:e2e
```

Unit tests cover pricing and compatibility. PostgreSQL integration tests cover inventory, admin permissions, and signed Stripe test webhooks. Playwright covers customer and staff workflows, including mobile navigation, build sharing, simulated checkout, and contact messages. The integration suite starts its own API on port 3105. Playwright serves the built app on port 3110.

## Project layout

| Path | Contents |
| --- | --- |
| `src/` | Storefront, guided builder, account pages, and staff dashboard |
| `server/` | Express API, inventory queries, compatibility and pricing rules, and document generation |
| `db/` | PostgreSQL migrations |
| `tests/` | API integration checks and Playwright browser tests |
| `deploy/` | Nginx configuration and backup script |
| `docs/` | Architecture, API, deployment, audit notes, and screenshots |

## Scope and limitations

Checkout supports simulation and Stripe test credentials. The repository does not submit supplier purchase orders. Inventory comes from Xodis records in PostgreSQL. Optional demo prices and stock are labeled in the UI. Recommendations depend on available stock and compatibility data, so some budget tiers may share a recommendation or show an over-budget result. Product images use generated model-labeled illustrations unless staff supply licensed photographs.

## Further documentation

- [Architecture and database schema](docs/architecture.md)
- [API reference](docs/api.md)
- [Deployment and backups](docs/deployment.md)
- [Website audit, verification, and known limitations](docs/site-audit.md)
- [Catalog provenance and historical supplier research](docs/suppliers.md)
