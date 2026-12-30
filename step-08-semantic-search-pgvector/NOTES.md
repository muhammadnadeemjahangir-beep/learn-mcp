# Step 08 notes: Search by meaning with pgvector

Live server: https://learn-mcp-step-08.muhammadnadeemjahangir.workers.dev/mcp
Route: Semester edition
Hours: about 4
Defence video: https://1drv.ms/v/c/6bff392e438d41c8/IQDHxJmS6v_hQJQ84tVs0F6oAQGuD2ae5MghRcruYdrbRbI?e=m3lOYZ

## What I built and how to run it

In this step I built separate policies managed by two different users.

The new search is different because it understands the meaning of the question instead of searching only for exact words. Even if the question and policy use different words, it can still find the related rule.

Run these in `step-08-semantic-search-pgvector/`:

- `npm install` installs the pinned packages.
- Copy `.dev.vars.example` to `.dev.vars`. Make the connection files that `.env.example` describes, and `.env.workers-ai` with a Workers AI token. Git ignores them all.
- `npm run typecheck` checks the TypeScript. `npm test` starts its own Postgres with pgvector and deletes it afterwards.
- `npm run db:migrate:all:dev` and `npm run db:migrate:all` run the missing migrations on every customer's database.
- `npm run embed:step -- <company ID> distributor` and `npm run embed:retailer -- <company ID> retailer` load a company's policies and product embeddings.
- `npm run eval:retrieval` measures the search with the real model, and `npm run eval:retrieval:test` with the test embedder, as CI does.
- `npm run explain:index` shows when Postgres uses the vector index.
- `npm run hyperdrive:create` and `npm run hyperdrive:create:retailer` create the two Hyperdrive configs, and `npm run deploy:first` publishes the first time. After that, use `npm run deploy`.

## Measurements

Twelve questions in `evals/retrieval.json`, measured on 30 December 2026. "Found" counts a right passage that the tool really returns, after the threshold.

| Embedder | Threshold | Found in the top three | Abstained correctly |
| --- | --- | --- | --- |
| bge-m3, the real model | 0.54 | 8 of 10 | 2 of 2 |
| test embedder, in CI | 0.21 | 8 of 10 | 2 of 2 |

| Threshold with bge-m3 | Found | Abstained correctly |
| --- | --- | --- |
| 0.44 | 10 of 10 | 0 of 2 |
| 0.52 | 9 of 10 | 1 of 2 |
| 0.54 | 8 of 10 | 2 of 2 |

- The two questions it misses at 0.54 are the signed PO (0.523) and the used shampoo (0.447). The search ranks the right rule first for both, but below the threshold.
- A limit at 0.54: "Can a customer pay us in US dollars?" isn't covered by any policy, but it scored 0.597 and 0.591 in the two companies, so the search returns rules instead of abstaining. The model has to notice that none of them answers the question.
- Putting the document's name in front of each rule before embedding it brought the right rule into the top three for all ten questions. Without the name it was nine.
- Search by words: for three product codes (`950g`, `1.5L x6`, `the 5L one`), search by meaning put the right product first three times, and search by words twice. So there is no hybrid search.
- Vector index: with 15 passages Postgres doesn't use it. With 20,000 in one company it does, and the search took 29 ms.
- Cost of 1,000 passages: about 5.5 MB for the rows and 8 MB for the index. Embedding them, at about 40 tokens each, takes about 43 of the 10,000 free Neurons a day, or $0.0005 on a paid plan.

## My decisions

- I choose 0.54 because giving a salesperson a wrong policy can create bigger problems than saying the policy does not cover the question.
- So, lowering the threshold improves finding rules but increases the risk of showing irrelevant rules. Those things which are not even part of the policy like it starts doing hallucination.
- I changed the distributor's Ramadan rule because retailer has the discount policy and distributor had no such policy.

## Practice

Practice:

## Reflection

- What I learned: I have learned to manage policies by keeping data separate and secure and make server to respond as per policy.
- What was hard, and how I got past it: It was not hard but yes, i mistakenly submit the wrong screenshot then i retook it and saved it again.
- What I will learn next on my own: I will learn and revise more about hyperdrive and pgvectors.
