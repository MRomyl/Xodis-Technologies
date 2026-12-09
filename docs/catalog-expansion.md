# Catalog expansion

The December 8, 2026 snapshot supplies 523 sourced records. Combined with the 18 original demo products, the stock installation has 541 catalog records. Database setup imports the snapshot idempotently and preserves existing product IDs, carts and saved configurations.

| Category | Sourced additions | Requested target |
| --- | ---: | ---: |
| CPU | 437 (28 desktop, 409 server) | 100+ |
| GPU | 15 (10 desktop, 5 PCIe datacenter) | 200+ |
| Motherboard | 16 | 150+ |
| RAM | 13 | 150+ |
| Storage | 15 | 100+ |
| PSU | 12 | 100+ |
| Case | 15 | 100+ |
| Coolers | 0 additional | 100+ |
| Case fans | 0 additional | 75+ |
| Operating systems and accessories | 0 additional | No numerical target |

The server processors cover multiple socket generations but many records lack exact sockets and firmware support. Treat those parts as reference entries until an administrator supplies the relevant board support information and an offer. Thermal paste, accessories, network cards, monitors and peripherals have importable categories. The snapshot contains no entries for those categories.

## Data sources and terms

- **TechFuelHQ PC Builder Parts Dataset (CC BY 4.0)** contributed 109 desktop records. Xodis mapped the source fields to its catalog schema and excluded overlaps and GPU entries lacking an identifiable retail board. The source includes secondary research, so these records remain attributed to the publisher. Individual manufacturer specifications were not re-audited for every row. [Dataset and license](https://github.com/iBlessi/pc-builder-parts) · [TechFuelHQ PC Builder](https://techfuelhq.com/tools/pc-builder/)
- **Compute Specs DB (MIT)** contributed 414 records. Xodis selected validated AMD EPYC and Intel Xeon records and validated PCIe accelerators, excluded module-only accelerators, deduplicated identities and mapped numeric fields. Its validated flag denotes manufacturer-source checking by Compute Specs DB. [Sources and validation](https://computespecsdb.com/about)
- **Manufacturer product pages** can fill critical gaps such as CPU support lists, cooler clearance, and exact module part numbers. AMD and Intel publish processor specifications for reference. Their public pages are not a license grant for bulk republishing product media. [AMD specifications](https://www.amd.com/en/products/specifications/processors.html) · [Intel ARK export guidance](https://www.intel.com/content/www/us/en/support/articles/000027710/processors.html)
- **TechPowerUp** provides normalized datasets through its licensing program. **Open Icecat** can supply product content after registration and a review of content terms and coverage. Neither is connected to this snapshot. [TechPowerUp licensing](https://www.techpowerup.com/database-licensing/) · [Icecat interface](https://iceclog.com/wp-content/uploads/2018/12/Open-Catalog-Interface.pdf)

Data licenses are included next to the transformed snapshot in `data/catalog/`. Internal identifiers beginning with `TF-` or `CSD-` are Xodis import identifiers. The `model` field retains the source's model name and can be updated to an exact MPN when confirmed.

## Availability and purchasing

Prices and retailer stock are independent of specifications. The snapshot creates zero retailer offers. Imported product entries display their source and show that pricing and stock are unavailable until a supplier observation is added. Demo offers remain visibly labeled, and checkout requires complete compatibility, availability and valid test Stripe configuration.

The [supplier matrix](suppliers.md) covers Micro Center authorization, Best Buy developer keys, Amazon Associates access, Newegg's seller versus affiliate permissions, and reseller onboarding for Ingram Micro, TD SYNNEX and D&H. Micro Center location-specific offers require a matching preferred store in the application. The integration only reads explicit authorized feed files. No retailer client or live feed credentials are configured by this expansion.

## Admin CSV

Paste CSV in the Catalog or Suppliers tab. Prices are integer US cents. Use a decimal-free nonnegative integer stock quantity. For component imports, encode the specs as JSON with CSV-escaped quotes:

```csv
id,category,manufacturer,model,sku,name,specs
existing-component,fan,Your Manufacturer,Actual Model,ACTUAL-MPN,Actual Product,"{""size"":120}"
```

Offers accept `component_id,supplier_id,sku,location,price,original_price,shipping,stock,product_url,ships`. Include a Micro Center location, and set `ships` to `true`, `false`, or blank when unknown. Bulk import is atomic and capped at 250 components or 100 offers per request. Remove a component from the storefront using its disable action. Saved builds retain the reference while checkout flags the product. Price overrides are independent of the feed observation and survive synchronization. Clear an override by saving a blank price from the offer history panel.
