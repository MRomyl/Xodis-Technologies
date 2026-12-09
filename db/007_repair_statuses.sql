ALTER TABLE service_requests DROP CONSTRAINT service_requests_status_check;
ALTER TABLE service_requests ADD CHECK(status IN ('new','confirmed','diagnosing','awaiting-parts','ready','closed'));
ALTER TABLE repair_events DROP CONSTRAINT repair_events_status_check;
ALTER TABLE repair_events ADD CHECK(status IN ('new','confirmed','diagnosing','awaiting-parts','ready','closed'));
