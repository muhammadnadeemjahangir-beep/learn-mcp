-- ROW-LEVEL SECURITY: Postgres itself keeps each company's rows apart, even when a
-- query forgets its company filter.
--
-- Each transaction says which company it is for, in app.tenant_id. With no company
-- set, current_setting(..., true) gives null (or '' on a connection that was used
-- before). No row has such a company, so the query sees nothing: it fails closed.
--
-- USING decides which rows can be seen, changed and deleted.
-- WITH CHECK decides which rows can be written, so nobody can save a row for
-- another company.
--
-- FORCE makes the policy apply to the owner of the table too. That is why the policy
-- is for every role and not only for sales_connector, and why the owner's scripts
-- set the company as well. (On Neon, neondb_owner has BYPASSRLS and skips all of
-- this. So the server must never log in as the owner.)
--
-- A later migration that reads or changes rows has to set the company first:
-- SELECT set_config('app.tenant_id', '...', true);

-- The other tables refuse an empty company already, directly or through a foreign key.
ALTER TABLE staging.flat_sales ADD CHECK (org_id <> '');

ALTER TABLE customers ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
CREATE POLICY same_company ON customers
	USING (org_id = current_setting('app.tenant_id', true))
	WITH CHECK (org_id = current_setting('app.tenant_id', true));

ALTER TABLE categories ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
CREATE POLICY same_company ON categories
	USING (org_id = current_setting('app.tenant_id', true))
	WITH CHECK (org_id = current_setting('app.tenant_id', true));

ALTER TABLE products ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
CREATE POLICY same_company ON products
	USING (org_id = current_setting('app.tenant_id', true))
	WITH CHECK (org_id = current_setting('app.tenant_id', true));

ALTER TABLE orders ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
CREATE POLICY same_company ON orders
	USING (org_id = current_setting('app.tenant_id', true))
	WITH CHECK (org_id = current_setting('app.tenant_id', true));

ALTER TABLE order_items ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
CREATE POLICY same_company ON order_items
	USING (org_id = current_setting('app.tenant_id', true))
	WITH CHECK (org_id = current_setting('app.tenant_id', true));

ALTER TABLE staging.flat_sales ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
CREATE POLICY same_company ON staging.flat_sales
	USING (org_id = current_setting('app.tenant_id', true))
	WITH CHECK (org_id = current_setting('app.tenant_id', true));

-- TRUNCATE empties a whole table and no policy applies to it. sales_connector never
-- had the right. Now the owner gives it up too.
REVOKE TRUNCATE ON customers, categories, products, orders, order_items, staging.flat_sales FROM CURRENT_USER;
