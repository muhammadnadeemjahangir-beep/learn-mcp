-- LEAST PRIVILEGE: the server gets a login of its own, with only the rights its tools use.
-- The owner role still runs these migrations. The server never uses it again.
--
-- The role is made here and not in the Neon Console on purpose: a role made there
-- joins neon_superuser and gets BYPASSRLS, which would skip every row-level
-- security policy.
--
-- It has no password yet, so nobody can log in with it. "npm run connector:dev" and
-- "npm run hyperdrive:create" set a random one, which is never in this repo.
DO $$
BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sales_connector') THEN
		CREATE ROLE sales_connector LOGIN;
	END IF;
END
$$;
ALTER ROLE sales_connector NOBYPASSRLS NOCREATEDB NOCREATEROLE;

GRANT USAGE ON SCHEMA public, staging TO sales_connector;

-- The tools read every business table...
GRANT SELECT ON customers, categories, products, orders, order_items, staging.flat_sales TO sales_connector;
-- ...and create_order adds an order with its lines. No tool changes or deletes a
-- row, so there is no UPDATE or DELETE. A later tool that needs one gets it in its
-- own migration, where a reviewer can see it.
GRANT INSERT ON orders, order_items TO sales_connector;
