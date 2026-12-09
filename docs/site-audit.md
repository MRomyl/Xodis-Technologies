# Xodis audit and development plan

## Baseline

Audited December 8, 2026 against the running demo on port 3000, its PostgreSQL schema and the repository. The baseline has 542 products, including 523 sourced records. It has six manual and 23 demonstration offer observations, and zero authorized retailer observations. Four migrations were applied. Existing unit and PostgreSQL integration tests cover pricing, fit checks, authentication, CSV imports, supplier jobs and reconciliation of signed Stripe test events.

| Area | Findings and priorities |
| --- | --- |
| Storefront | The home page introduces custom PCs and repair. Two presets exist, with no budget finder or workload recommendations. Catalog cards have expandable specs, but no stable product URLs or comparison tray. |
| Builder | Fit checks already cover sockets, memory, clearance, connectors, cooling and power. Shared builds use UUID URLs with an ownership and visibility check. Alternatives currently reopen the picker. Fit can remain unknown where source data lacks physical or firmware specs. |
| PostgreSQL | Catalog, offers, history, orders and audit trails are separate and indexed. Order snapshots use integer cents. Missing business entities include bundle quotes, assembly cost, repair activity, and warranty records. |
| Supplier integrations | Scheduled authorized file feeds, manual imports and overrides are implemented. No production retailer feed is configured. Authorized stale offers are excluded from checkout and search. Manual observations have provenance but no business freshness policy. Micro Center's public bundle page is store-specific and its site terms do not provide a redistribution feed. |
| Security and QA | Argon2, hashed session tokens, origin checks, request validation and signed Stripe test webhooks are in place. Full admin access is unsuitable for anonymous portfolio users. There is no committed browser suite or isolated simulated checkout. Verify permissions, stale pricing, order totals and demo isolation before characterizing changes as ready. |

## Implementation priorities

1. **Storefront and decision support.** Add product details, component comparison, budget recommendations, and a workload wizard. Make unavailable prices and performance evidence explicit. Preserve the underlying selection and share mechanics.
2. **Pricing and operations.** Add supplier bundle support, cost and profit tracking, printable/downloadable documents, repair history and warranty records. Keep retailer integration credential-gated and purchasing manual.
3. **Recruiter demo and verification.** Provide a restricted demo dashboard and an explicitly simulated checkout path. Add browser tests to CI, exercise mobile and desktop journeys, and document results, installation and limitations.

## Source evidence

- [Catalog origins and record counts](catalog-expansion.md) and [supplier access matrix](suppliers.md).
- [Micro Center bundles](https://www.microcenter.com/site/content/bundle-and-save.aspx) and [site terms](https://www.microcenter.com/site/customer-support/terms-conditions-site.aspx).
- [Best Buy API registration](https://developers.bestbuy.com/) and [Stripe Checkout fulfillment](https://docs.stripe.com/checkout/fulfillment).

## Delivered and verified

- Storefront and builder now provide four homepage pathways, a budget and workload wizard, six budget tiers, product details, four-part comparison, share links, supplier freshness labels, and better mobile navigation and keyboard access. The initial bundle lazy-loads the recommendation wizard and staff dashboard. Product URLs have model-specific titles, descriptions, canonicals and sitemap entries. Portfolio pages use a no-index policy.
- PostgreSQL now records store bundle observations, assembly expense, the payment mode, linked repair status history and warranty records. Checkout recalculates fit and availability server-side. Simulated orders use a distinct payment mode and are excluded from procurement approval. Quotes and invoices are downloadable test PDFs.
- The recruiter session reads public catalog totals and explicitly fictional example amounts. The real admin API, order history, repair writes and other account actions reject that role.
- Confirmed unit pricing and integrated-display checks, fresh migrations, bundle allocation, manual/authorized feed behavior, price overrides, CSV import validation, signed Stripe test webhook replay, order approval safeguards, and customer-scoped invoice and warranty retrieval with PostgreSQL fixtures.
- Playwright covers mobile navigation, product details, comparison, recommendation, build sharing, quote and invoice downloads, simulated checkout, customer service history, support intake, staff dashboard sections, permission boundaries, error pages, checklist dependencies, selected-part prices, and CPU cooler exclusivity. The npm dependency audit found zero advisories in the installed dependency snapshot.

## Known limits

- No authorized live retailer credentials or approved feed files were available. The site distinguishes simulated, manual, authorized and outdated observations. Authorized offers expire according to supplier refresh settings. Manual component offers expire after seven days and manually recorded bundles expire after 24 hours. Older observations remain visible on the product detail page. A store bundle can be used only when it matches the selected CPU, motherboard, memory and preferred Micro Center location. It is never submitted to a supplier by the app.
- Recommendations search a bounded set of priced and compatible parts, use hardware attributes as heuristics, and never estimate FPS or certify game settings. In the current demo, the least expensive complete build exceeds $750, and higher tiers can reuse the same build when the catalog has no meaningfully stronger priced option.
- Stripe-hosted payment entry, external SMTP delivery, real supplier stock, and production deployment were not verified. Verification used local Stripe signatures and an isolated simulated checkout. Browser coverage exercises representative workflows; it does not enumerate every repeated admin control or every catalog SKU. The local audit is not an independent penetration test.
- Warranty coverage is explicitly recorded by staff. Guest tickets are not attached to accounts retroactively by matching an unverified email address. Staff can record actual order costs in cents. Profit still estimates payment fees and shipping, and the app does not provide jurisdiction-specific tax filing.
