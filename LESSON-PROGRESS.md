# Lesson progress

- Step: 07 is finished (2026-12-30); the next step is 08, search by meaning with pgvector
- Last piece finished: Step 07 is tested in Claude and ChatGPT, and its notes are written
- Next: check that `step-07-done` is on GitHub, then open Step 08 (it ends with a defence video, and the form is updated after it)
- Understood: a removed member is refused because the database is checked, even with a live token; with a database per company, every table change must be repeated in each one; why the database needs its own lock when more tools are added; a write is saved whole or not at all; why the server doesn't log in as the owner; why the cache is off; why the price comes from `products`
- Not graded, optional: the practice questions of Steps 05, 06 and 07
- Check again later: outsiders are stopped by sign-in and the token, not a firewall; a role belongs to one person in one company, not to the company; the check runs on every call, not only at sign-in; products and prices belong to one company, so a change must never show up in another; a separate database is still relational, and is the stronger isolation; row-level security is the lock and the data matrix only tests it; why the matrix misses a query with no company filter; why sending a prompt again makes a second order; 3NF by name; why unit_price is a copy on purpose
