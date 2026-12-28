# Step 05 notes: Relational databases and normal forms

Live server: https://learn-mcp-step-05.muhammadnadeemjahangir.workers.dev/mcp
Route: Semester edition
Hours: in class 0 · at home 7 · total 7

## What I built and how to run it

I made an MCP app connecting Claude and ChatGPT with Neon

Run these in `step-05-relational-databases/`:

- `npm install` installs the pinned packages.
- Copy `.dev.vars.example` to `.dev.vars` and `.env.example` to `.env.step-05`, then put the real values in. Git ignores both.
- `npm run typecheck` checks the TypeScript. `npm test` starts its own Postgres on this computer, runs every migration and test, and deletes it.
- `npm run db:migrate:dev` runs the new migrations on the dev branch. Add `-- 1` to stop after file 0001, and so on.
- `npm run db:anomalies` shows the three problems of the flat table, and changes nothing.
- `npm run db:migrate:step` runs the migrations on the `step-05` branch, which the online server uses.
- `npm run db:seed:dev -- <company ID>` and `npm run db:seed:step -- <company ID>` copy the demo sales into a company.
- `npm run migrate:local` makes the sign-in tables on this computer, and `npm run dev` starts the server.
- `npm run deploy:first` publishes the first time. After that, use `npm run deploy`.

## My decisions

Why we keep `unit_price`: Because one is the price of the product and other is the price when product is sold.

## The walkthrough: from a spreadsheet to 3NF

*Written by Claude, as instruction 5 of the step asks. The SQL is in `db/migrations/`.*

**The start: `0001_flat_sales.sql`.** The spreadsheet has 279 rows, one for each order line. It has three problems:

| Problem | What happens in this table |
| --- | --- |
| Update anomaly | Karachi Foods moved. 27 rows still say Karachi and 24 say Hyderabad, so one customer has two cities |
| Insert anomaly | A new product, Honey 500g, can't be saved until somebody orders it, because every row needs an order |
| Delete anomaly | Saffron 1g was sold once, in SO-1071. Delete that order and the product's name and price are gone |

**1NF: one value in each cell (`0002`).** Broken by `product_name`, `category`, `unit_price` and `quantity`. For example, row 16 holds `Biscuits Family Box; Dish Soap 500ml` and `780; 235`, which can't be added up. Now each product in an order has its own row: 279 rows become 292. The key is the order number and the product name together.

**2NF: every column depends on the whole key (`0003`).** The order date and the customer columns depend only on the order. The category depends only on the product. So the one table becomes three: 123 orders, 18 products and 292 order lines. Only `quantity` and `unit_price` need both the order and the product.

**3NF: no column depends on a column that isn't the key (`0004`).** In the orders table, the customer's name and city depend on the customer's email, not on the order. So customers get their own table, and an order only points to one. Karachi Foods now has one city, Hyderabad, taken from its newest order. Categories also get a table. 3NF doesn't demand that one: it stops the same product being `Groceries` in one row and `Beverages` in another.

**The copy on purpose.** `order_items.unit_price` looks like a repeat of `products.price`, but it is a different fact: the price on the day of the sale. Basmati Rice sold at 1,850 until 19 May and at 1,990 from 12 August. If old orders read today's price, last year's revenue would change.

**The company in every key.** Each primary key starts with `org_id`, and so does each foreign key. An order in one company can't point at a customer in another, because Postgres refuses the row.

```mermaid
erDiagram
    customers ||--o{ orders : places
    orders ||--|{ order_items : contains
    products ||--o{ order_items : "is sold in"
    categories ||--o{ products : groups

    customers {
        text org_id PK
        bigint customer_id PK
        text name
        text email "unique in a company"
        text city
    }
    categories {
        text org_id PK
        bigint category_id PK
        text name "unique in a company"
    }
    products {
        text org_id PK, FK
        bigint product_id PK
        bigint category_id FK
        text name "unique in a company"
        numeric price "today's price"
    }
    orders {
        text org_id PK, FK
        bigint order_id PK
        text order_no "unique in a company"
        bigint customer_id FK
        date order_date
    }
    order_items {
        text org_id PK, FK
        bigint order_id PK, FK
        bigint product_id PK, FK
        integer quantity
        numeric unit_price "price on the day of sale"
    }
```

## Practice

Practice:

## Reflection

- What I learned: Somebody could update some of the 51 rows and miss others, so the same customer would have two cities and nobody would know which one is right.
- What was hard, and how I got past it: I didnt stuck but yes , testing took more time.
- What I will learn next on my own: Neon Production
