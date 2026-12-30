-- SECOND NORMAL FORM: every column depends on the whole key, not on part of it.
-- In sales_1nf the key is (order_no, product_name), inside a company. Broken by:
--   order_date and the customer_ columns, which depend only on order_no
--   category, which depends only on product_name
-- Fix: orders and products get tables of their own. Only quantity and unit_price
-- need both the order and the product, so only they stay on the line.
CREATE TABLE staging.orders_2nf (
	org_id text NOT NULL,
	order_no text NOT NULL,
	order_date date NOT NULL,
	customer_name text NOT NULL,
	customer_email text NOT NULL,
	customer_city text NOT NULL,
	PRIMARY KEY (org_id, order_no)
);

-- DISTINCT makes one row per order. If two lines of an order disagreed about its
-- date or customer, the primary key would refuse the second row.
INSERT INTO staging.orders_2nf
SELECT DISTINCT org_id, order_no, order_date, customer_name, customer_email, customer_city
FROM staging.sales_1nf;

CREATE TABLE staging.products_2nf (
	org_id text NOT NULL,
	product_name text NOT NULL,
	category text NOT NULL,
	price numeric(12, 2) NOT NULL,
	PRIMARY KEY (org_id, product_name)
);

-- The spreadsheet gives one product two categories and several prices. The newest
-- order wins: it is the best guess at what is true today.
INSERT INTO staging.products_2nf
SELECT DISTINCT ON (org_id, product_name) org_id, product_name, category, unit_price
FROM staging.sales_1nf
ORDER BY org_id, product_name, order_date DESC, order_no DESC;

CREATE TABLE staging.order_items_2nf (
	org_id text NOT NULL,
	order_no text NOT NULL,
	product_name text NOT NULL,
	quantity integer NOT NULL,
	unit_price numeric(12, 2) NOT NULL,
	PRIMARY KEY (org_id, order_no, product_name)
);

INSERT INTO staging.order_items_2nf
SELECT org_id, order_no, product_name, quantity, unit_price
FROM staging.sales_1nf;
