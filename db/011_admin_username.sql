ALTER TABLE accounts ADD COLUMN username text UNIQUE
 CHECK(username IS NULL OR (role='admin' AND username ~ '^[a-z0-9][a-z0-9_-]{2,31}$'));
CREATE INDEX service_inbox_recent ON service_requests(kind,created_at DESC,id);
