# Supplier research

Reviewed December 8, 2026. Xodis uses a PostgreSQL hardware catalog with a separate offer per supplier, SKU and location. Start with hand-curated specifications and synthetic offers. Import manufacturer or Open Icecat content only with documented redistribution rights and attribution. Match by manufacturer and model number or GTIN. Preserve the provenance of every observation.

| Source | Access and intended use |
| --- | --- |
| [Micro Center stock guide](https://microcenter.zendesk.com/hc/en-us/articles/31775526356887-How-can-I-check-the-Stock-or-Availability-of-an-item) and [site terms](https://www.microcenter.com/site/customer-support/terms-conditions-site.aspx) | Store-specific price and inventory are visible to shoppers. An authorized programmatic feed was not verified. Request written permission and integration documentation before implementing automation. The public site license is for personal viewing. Use a preferred store with manually entered supplier quotes or other separately authorized observations. |
| [Amazon Creators API](https://affiliate-program.amazon.com/creatorsapi/docs/) | Affiliate catalog API requires Associates enrollment, qualifying sales and credentials. Review license, display, caching and intended-use restrictions before using any data for Xodis. Procurement access was not established. |
| [Newegg Marketplace](https://developer.newegg.com/client-library/) and [affiliate tools](https://kb.newegg.com/knowledge-base/affiliate-link-generator) | Seller API manages the authorized seller's listings and stock. Affiliate onboarding is separate. No unrestricted procurement feed was verified. |
| [Best Buy Developer](https://developers.bestbuy.com/) | Public documentation for key-based Products and Stores APIs. Confirm terms, access and stock fields for the intended use before enabling. |
| [Ingram Micro](https://developer.ingrammicro.com/cls/faq) and [price and availability](https://developer.ingrammicro.com/cls/api-documentation) | Partner/customer number and approved sandbox access required. Separate production approval. Supports price and inventory by location. |
| [TD SYNNEX](https://www.tdsynnex.com/na/us/digital-bridge/) and [developer portal](https://developer.tdsynnex.com/api-center/reseller/home?resource=%2F) | EC Express and PartnerFirst customer onboarding. Partner API credentials are required. |
| [D&H](https://www.dandh.com/v4/view?pageReq=xmlSupport) | Reseller automation onboarding. REST and XML price/availability and order services. |
| [Open Icecat](https://www.icecat.org/) | Candidate source of specifications and media under applicable content terms. Coverage and licensing need item-level review. It is a product content catalog. |

Unofficial PCPartPicker exports and scrapers were excluded because authorized reuse and sustained access were not verified. Before enabling any provider, confirm contractual uses, refresh and retention limits, SKU mappings and display rights. Add read-only adapters first. A future write integration requires explicit approval, a payment reconciliation check, landed-cost revalidation and a persistent vendor idempotency key.

## Store-specific bundles

Micro Center advertises store-specific CPU, motherboard and RAM bundles publicly. Xodis supports manually recorded bundle observations for an exact configured store, using administrator-supplied product IDs, price, stock, timestamp and URL. The quote engine uses the observation only when applicable and favorable. These records expire after 24 hours and do not represent an authorized automated Micro Center feed. [Micro Center bundle listings](https://www.microcenter.com/site/content/bundle-and-save.aspx)
