CREATE TABLE supplier_sync_runs (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 supplier_id text NOT NULL REFERENCES suppliers(id),
 trigger text NOT NULL CHECK(trigger IN ('scheduled','manual')),
 started_at timestamptz NOT NULL,
 finished_at timestamptz NOT NULL DEFAULT now(),
 error text
);
CREATE INDEX supplier_sync_runs_recent ON supplier_sync_runs(finished_at DESC,id DESC);
