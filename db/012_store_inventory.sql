INSERT INTO suppliers(id,name) VALUES('store','Xodis inventory') ON CONFLICT DO NOTHING;
CREATE VIEW store_catalog_offers AS
SELECT o.* FROM catalog_offers o
WHERE o.supplier_id='store' OR (o.supplier_id='demo' AND NOT EXISTS (
  SELECT 1 FROM offers stock WHERE stock.supplier_id='store' AND stock.component_id=o.component_id
));
