# API reference

Requests and responses are JSON unless specified. Errors have an `error` string. Account routes use the `xodis_session` HTTP-only cookie. Admin routes additionally check the current account role. Pricing data uses integer cents and rates use basis points.

| Method and path | Input and behavior |
| --- | --- |
| GET `/api/health` | Checks database readiness. |
| GET `/api/catalog` | Categories, suppliers, presets, checkout availability, and component records for optional comma-separated `ids`. |
| POST `/api/catalog/search` | Paginated full-text and faceted search with an optional build for fit checks. Manufacturer, supplier, and technical filter values accept arrays. `priceBands` accepts predefined price-range keys. |
| GET `/api/catalog/filter-options?category=ram` | Available manufacturer and technical checklist values for the selected category. |
| POST `/api/catalog/filter-options` | With optional `category`, `manufacturer`, and `specs`, returns checklist values that match selections in the other groups. |
| GET `/api/products/:id` | Enabled component and store-scoped offers with freshness, including outdated observations for reference. |
| POST `/api/recommendations` | `{budget,workload,resolution,games}`. Returns a current recommendation and six budget tiers. |
| POST `/api/quote/document` | Same input as quote, generates a PDF estimate. |
| GET `/api/orders/:id/invoice` | PDF for a paid test or simulated order. Owner or full administrator. |
| GET `/api/service-history` | Signed-in customer's linked tickets, events and warranties. |
| POST `/api/demo/login` | Opens restricted recruiter session when portfolio mode is enabled. |
| GET `/api/demo/dashboard` | Public catalog totals and fictional read-only examples for the portfolio account. |
| POST `/api/checkout/simulate` | Test order from a validated quote and authenticated customer. Portfolio mode only. |
| GET/PUT `/api/admin/bundles` | List or record a store-specific manual Micro Center bundle observation. |
| PUT `/api/admin/orders/:id/costs` | `{procurement,assembly}` actual amounts in cents, or null to clear. |
| POST `/api/admin/orders/:id/warranty` | `{coverage,expires_on}` for a paid test order. |
| POST `/api/quote` | `{parts:[{component_id,quantity}],code?}`. Returns estimates, component availability, warnings and purchase eligibility. |
| GET `/api/account` | Current account or null. |
| POST `/api/register`, `/api/login` | `{email,password}`. Sets session cookie. |
| POST `/api/logout` | Revokes the current session. |
| GET `/api/builds` | Owned saved builds. |
| GET `/api/builds/:id` | Owner or explicitly shared build with parts. |
| POST `/api/builds` | `{id?,name,shared,parts}`. Omit ID to create. |
| POST `/api/service` | `{kind,email,message,preferred_at?}`. Repair requires a future ISO UTC datetime. |
| POST `/api/checkout` | `{parts,code?,requestId,expectedTotal}`. Requires session and configured test checkout. Returns Stripe Checkout URL. |
| POST `/api/stripe/webhook` | Signed raw Stripe request body. Payment is confirmed transactionally. |
| GET `/api/orders` | Customer order history and timeline. |
| GET `/api/admin` | Dashboard snapshots and test analytics. |
| PUT `/api/admin/settings` | `markup_bps`, `assembly`, `shipping`, `tax_bps`, `minimum_margin_bps`, `micro_center_location`. |
| PUT `/api/admin/components` | Upsert a component, a JSON array, or `{csv}`. |
| PATCH `/api/admin/components/:id` | `{enabled}` toggles storefront visibility. |
| GET `/api/admin/components` | Search and page through management records. |
| GET `/api/admin/catalog-stats` | Total, enabled and sourced products by category. |
| PUT `/api/admin/offer-price/:id` | Set `{price}` in cents, or null to clear the override. |
| POST `/api/admin/suppliers/:id/sync` | Refresh a configured authorized feed. |
| GET `/api/admin/supplier-runs` | Recent synchronization activity and enabled feeds. |
| PUT `/api/admin/offers` | Import up to 100 manual observations from JSON or `{csv}`. Each requires `component_id`, `supplier_id`, `sku`, `price`, `stock`. Optional `original_price`, `shipping`, `product_url`, `location`. Micro Center requires location. |
| PUT `/api/admin/suppliers/:id` | `{interval_minutes}`, between 5 and 1440. |
| GET `/api/admin/history/:id` | Recent observations for a component ID. |
| PUT `/api/admin/discounts` | `{code,bps,active}`. |
| PUT `/api/admin/service/:id` | `{status}` is new, confirmed or closed. |
| POST `/api/admin/orders/:id/approve` | Records an approval for eligible test procurement. |
| POST `/api/admin/orders/:id/advance` | `{stage}` is the expected current stage, from 1 to 8. |

## Authorized feed contract

Set `AUTHORIZED_FEEDS` to a JSON object mapping supplier IDs to absolute filenames, such as `{"micro-center":"/feeds/micro-center.json"}`. Mount the feeds read-only. The producer must obtain data through an authorized method, validate and map vendor SKUs to existing catalog IDs, and atomically replace the file. A feed is an authoritative snapshot for the SKU, location and supplier identities it manages. Any previously observed feed offer omitted from a later snapshot is marked unavailable.

Each file contains a JSON array. Use the manual offer fields above plus an ISO UTC `observed_at`. Include `original_price` and `product_url` as null when unknown, `shipping` as zero for store pickup, and `location` as an empty string for a location-independent supplier. Checkout requires fresh observations from the authorized producer. This repository includes the file adapter. Provider-specific authenticated clients and feed producers require approval and credentials.
