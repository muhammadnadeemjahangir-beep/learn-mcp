-- Each company's own settings: rules kept as data, so no company needs its own code.
-- One row for each company. A company with no row has no settings yet, and the tools
-- say so. They never guess a default.
CREATE TABLE company_settings (
	org_id text PRIMARY KEY CHECK (org_id <> ''),
	currency text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
	fiscal_year_start_month int NOT NULL CHECK (fiscal_year_start_month BETWEEN 1 AND 12),
	sales_threshold numeric(14, 2) NOT NULL CHECK (sales_threshold >= 0),
	updated_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE company_settings IS 'One row for each company: how it wants its sales figures';
COMMENT ON COLUMN company_settings.sales_threshold IS 'An order of this total or more counts as a large order';

ALTER TABLE company_settings ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
CREATE POLICY same_company ON company_settings
	USING (org_id = current_setting('app.tenant_id', true))
	WITH CHECK (org_id = current_setting('app.tenant_id', true));
REVOKE TRUNCATE ON company_settings FROM CURRENT_USER;

-- update_company_settings adds or changes the company's one row. Nothing deletes it.
GRANT SELECT, INSERT, UPDATE ON company_settings TO sales_connector;
