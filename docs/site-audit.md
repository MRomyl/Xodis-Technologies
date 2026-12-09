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
