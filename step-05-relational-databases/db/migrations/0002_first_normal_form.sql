-- FIRST NORMAL FORM: one value in each cell, and no repeating groups.
-- Broken by: product_name, category, unit_price and quantity, in the rows that
-- pack several products into one cell ('Dish Soap 500ml; Sugar 1kg').
-- Fix: one row for each product in an order. Price and quantity become numbers.
CREATE TABLE staging.sales_1nf (
	org_id text NOT NULL,
	order_no text NOT NULL,
	product_name text NOT NULL,
	order_date date NOT NULL,
	customer_name text NOT NULL,
	customer_email text NOT NULL,
	customer_city text NOT NULL,
	category text NOT NULL,
	unit_price numeric(12, 2) NOT NULL,
	quantity integer NOT NULL,
	-- An order and a product together name one row. This is a composite key.
	PRIMARY KEY (org_id, order_no, product_name)
);

-- unnest() walks the four lists side by side: first price with first product, and
-- so on. If a cell had fewer values than the others, NOT NULL would stop the migration.
INSERT INTO staging.sales_1nf
	(org_id, order_no, product_name, order_date, customer_name, customer_email, customer_city, category, unit_price, quantity)
SELECT
	f.org_id, f.order_no, trim(line.product_name), f.order_date,
	trim(f.customer_name), lower(trim(f.customer_email)), trim(f.customer_city),
	trim(line.category), trim(line.unit_price)::numeric, trim(line.quantity)::integer
FROM staging.flat_sales AS f
CROSS JOIN LATERAL unnest(
	string_to_array(f.product_name, ';'),
	string_to_array(f.category, ';'),
	string_to_array(f.unit_price, ';'),
	string_to_array(f.quantity, ';')
) AS line (product_name, category, unit_price, quantity);
