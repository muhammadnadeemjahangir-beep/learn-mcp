-- Which kind of customer each company is, and where its business data lives. "shared" uses the
-- shared tables. "enterprise" names the Hyperdrive binding that leads to its own database.
-- The last rule stops an enterprise company without a database, and a shared one with one.
create table "tenant" ("orgId" text not null primary key references "organization" ("id") on delete cascade, "tier" text not null default 'shared' check ("tier" in ('shared', 'enterprise')), "database" text, check (("tier" = 'enterprise') = ("database" is not null)));

insert into "tenant" ("orgId") select "id" from "organization";
