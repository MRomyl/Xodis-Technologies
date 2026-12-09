ALTER TABLE components DROP CONSTRAINT components_category_check;
ALTER TABLE components ADD CHECK (category IN ('cpu','gpu','motherboard','ram','nvme','sata','psu','case','air','aio','fan','os','thermal','accessory','network','monitor','peripheral'));
ALTER TABLE components ADD COLUMN enabled boolean NOT NULL DEFAULT true,
 ADD COLUMN source_url text, ADD COLUMN source_name text, ADD COLUMN released_on date,
 ADD COLUMN search_document tsvector GENERATED ALWAYS AS
 (to_tsvector('simple', manufacturer || ' ' || model || ' ' || name || ' ' || sku)) STORED;
CREATE INDEX components_search_idx ON components USING gin(search_document) WHERE enabled;
CREATE INDEX components_browse_idx ON components(category,lower(manufacturer),name,id) WHERE enabled;
CREATE INDEX components_specs_idx ON components USING gin(specs jsonb_path_ops) WHERE enabled;
CREATE UNIQUE INDEX component_manufacturer_model_key ON components(lower(trim(manufacturer)),lower(trim(model)));
ALTER TABLE offers ADD COLUMN ships boolean;
