CREATE TABLE accounts (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), email text UNIQUE NOT NULL,
 password_hash text NOT NULL, role text NOT NULL DEFAULT 'customer' CHECK (role IN ('customer','admin')),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE sessions (
 token_hash text PRIMARY KEY, account_id uuid NOT NULL REFERENCES accounts ON DELETE CASCADE,
 expires_at timestamptz NOT NULL
);
CREATE INDEX sessions_expiry ON sessions(expires_at);
CREATE TABLE components (
 id text PRIMARY KEY, category text NOT NULL CHECK(category IN ('cpu','gpu','motherboard','ram','nvme','sata','psu','case','air','aio','fan','os')),
 manufacturer text NOT NULL, model text NOT NULL, sku text NOT NULL UNIQUE, name text NOT NULL,
 description text NOT NULL DEFAULT '', warranty text NOT NULL DEFAULT '', specs jsonb NOT NULL,
 image_url text, image_credit text, CHECK ((image_url IS NULL) = (image_credit IS NULL)),
 UNIQUE(manufacturer,model), CHECK(jsonb_typeof(specs)='object')
);
CREATE INDEX components_category ON components(category);
CREATE TABLE suppliers (
 id text PRIMARY KEY, name text NOT NULL, interval_minutes integer NOT NULL DEFAULT 60 CHECK(interval_minutes BETWEEN 5 AND 1440),
 last_attempt timestamptz, last_success timestamptz, last_error text
);
CREATE TABLE offers (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, component_id text NOT NULL REFERENCES components,
 supplier_id text NOT NULL REFERENCES suppliers, sku text NOT NULL, location text NOT NULL DEFAULT '',
 price integer NOT NULL CHECK(price >= 0), original_price integer CHECK(original_price >= price),
 shipping integer NOT NULL DEFAULT 0 CHECK(shipping >= 0), stock integer NOT NULL CHECK(stock >= 0),
 source text NOT NULL CHECK(source IN ('demo','manual','authorized')), product_url text,
 observed_at timestamptz NOT NULL DEFAULT now(), UNIQUE(supplier_id,sku,location)
);
CREATE INDEX offers_lookup ON offers(component_id,source,location,observed_at DESC);
CREATE TABLE offer_history (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, offer_id bigint NOT NULL REFERENCES offers,
 price integer NOT NULL, shipping integer NOT NULL, stock integer NOT NULL, source text NOT NULL,
 observed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX history_offer_at ON offer_history(offer_id,observed_at DESC);
CREATE TABLE store_settings (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton), markup_bps integer NOT NULL DEFAULT 1500,
 assembly integer NOT NULL DEFAULT 12900, shipping integer NOT NULL DEFAULT 3500,
 tax_bps integer NOT NULL DEFAULT 0, minimum_margin_bps integer NOT NULL DEFAULT 500,
 micro_center_location text NOT NULL DEFAULT ''
);
INSERT INTO store_settings DEFAULT VALUES;
CREATE TABLE discounts (
 code text PRIMARY KEY, bps integer NOT NULL CHECK(bps BETWEEN 1 AND 5000), active boolean NOT NULL DEFAULT true
);
CREATE TABLE builds (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), account_id uuid NOT NULL REFERENCES accounts,
 name text NOT NULL, shared boolean NOT NULL DEFAULT false, updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX builds_owner ON builds(account_id,updated_at DESC);
CREATE TABLE build_parts (
 build_id uuid REFERENCES builds ON DELETE CASCADE, component_id text REFERENCES components,
 quantity integer NOT NULL CHECK(quantity BETWEEN 1 AND 8), PRIMARY KEY(build_id,component_id)
);
CREATE TABLE orders (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), account_id uuid NOT NULL REFERENCES accounts,
 request_id uuid NOT NULL, stage smallint NOT NULL DEFAULT 0 CHECK(stage BETWEEN 0 AND 9),
 quote jsonb NOT NULL, checkout_session text UNIQUE, paid_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(account_id,request_id)
);
CREATE INDEX orders_account ON orders(account_id,created_at DESC);
CREATE TABLE order_events (
 order_id uuid REFERENCES orders, stage smallint NOT NULL CHECK(stage BETWEEN 0 AND 9),
 created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(order_id,stage)
);
CREATE TABLE stripe_events (id text PRIMARY KEY, received_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE purchase_reviews (
 order_id uuid PRIMARY KEY REFERENCES orders, approved_by uuid NOT NULL REFERENCES accounts,
 approved_at timestamptz NOT NULL DEFAULT now(), procurement_snapshot jsonb NOT NULL
);
CREATE TABLE service_requests (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), email text NOT NULL,
 kind text NOT NULL CHECK(kind IN ('repair','support')), message text NOT NULL, preferred_at timestamptz,
 status text NOT NULL DEFAULT 'new' CHECK(status IN ('new','confirmed','closed')),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX service_slot ON service_requests(preferred_at) WHERE status='confirmed' AND kind='repair';
CREATE TABLE audit_log (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, actor uuid REFERENCES accounts,
 action text NOT NULL, record text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE mail_outbox (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, recipient text NOT NULL,
 subject text NOT NULL, body text NOT NULL, sent_at timestamptz, next_attempt timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX mail_pending ON mail_outbox(next_attempt) WHERE sent_at IS NULL;
