ALTER TABLE orders ADD COLUMN actual_procurement integer CHECK(actual_procurement>=0),
 ADD COLUMN actual_assembly integer CHECK(actual_assembly>=0);
