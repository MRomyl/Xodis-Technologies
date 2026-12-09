ALTER TABLE offers ADD COLUMN override_price integer CHECK (override_price>=0),
 ADD COLUMN override_at timestamptz;
CREATE VIEW catalog_offers AS
 SELECT id,component_id,supplier_id,sku,location,COALESCE(override_price,price) price,
 CASE WHEN original_price>=COALESCE(override_price,price) THEN original_price END original_price,
 shipping,stock,source,product_url,observed_at,ships,override_price IS NOT NULL price_overridden,override_at
 FROM offers;
