ALTER TABLE accounts DROP CONSTRAINT accounts_role_check;
ALTER TABLE accounts ADD CHECK(role IN ('customer','admin','demo-admin'));
ALTER TABLE store_settings ADD COLUMN assembly_cost int NOT NULL DEFAULT 0 CHECK(assembly_cost>=0);
ALTER TABLE orders ADD COLUMN payment_mode text NOT NULL DEFAULT 'stripe-test' CHECK(payment_mode IN ('stripe-test','simulation'));
ALTER TABLE service_requests ADD COLUMN account_id uuid REFERENCES accounts;
CREATE INDEX service_requests_account ON service_requests(account_id,created_at DESC);
CREATE TABLE repair_events (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 ticket_id uuid NOT NULL REFERENCES service_requests,
 status text NOT NULL CHECK(status IN ('new','confirmed','closed')),
 note text NOT NULL DEFAULT '',
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX repair_events_ticket ON repair_events(ticket_id,id);
CREATE TABLE warranties (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 order_id uuid NOT NULL REFERENCES orders,
 coverage text NOT NULL CHECK(length(trim(coverage)) BETWEEN 1 AND 1000),
 expires_on date NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX warranties_order ON warranties(order_id);
CREATE TABLE supplier_bundles (
 id text PRIMARY KEY,
 label text NOT NULL,
 location text NOT NULL CHECK(length(trim(location))>0),
 sku text NOT NULL,
 cpu_id text NOT NULL REFERENCES components,
 motherboard_id text NOT NULL REFERENCES components,
 ram_id text NOT NULL REFERENCES components,
 price integer NOT NULL CHECK(price>0),
 stock integer NOT NULL CHECK(stock>=0),
 source text NOT NULL CHECK(source IN ('manual','authorized')),
 observed_at timestamptz NOT NULL,
 product_url text NOT NULL,
 enabled boolean NOT NULL DEFAULT true,
 UNIQUE(location,sku)
);
CREATE INDEX bundles_store ON supplier_bundles(location,cpu_id,motherboard_id,ram_id) WHERE enabled;
