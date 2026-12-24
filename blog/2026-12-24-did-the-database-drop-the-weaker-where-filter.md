---
blogpost: true
date: December 24, 2026
author: Joe Harris
series: benchbox-in-action
post_number: 9
requires_release: 0.6.0
type: technical-challenge
tags: benchmarking, benchbox, duckdb, read-primitives, query-optimization, sql, methodology
meta_description: "SQL written by tools and AI agents can stack filters that add nothing. BenchBox v0.6.0 shows whether your database drops the extra ones, and what they cost when it does."
---

# Did the database drop the weaker WHERE filter?

> Two queries can return the same answer and do different work. BenchBox v0.6.0 shows you the difference.

**TL;DR**: Software already writes a great deal of SQL, and AI agents are expected to write much more. Those queries can stack filters that add nothing. BenchBox v0.6.0 can run a stacked query beside a simpler version and show what the database did with each. In our test, DuckDB removed the extra filters every time, but a query with 32 filters still took 2.8 times as long as the simple one.

---

![Bar chart of the extra time DuckDB took on queries with stacked filters, compared with a query using only the strictest filter: 7% with 2 filters, 19% with 4, 43% with 8, 90% with 16, and 180% with 32. DuckDB read 60,175 rows and kept one filter every time.](./images/v060_where_extra_filters.png)

Each bar compares a query that stacks filters on one column with a query that uses only the strictest one. DuckDB reduced every stacked query to that single filter and read the same 60,175 rows. The stacked queries still took longer, and the gap grew with each step.

The likely cause is planning: the database works out how to run a query before it reads any data. In a separate run, DuckDB spent 0.06 milliseconds planning the query with 2 filters and 0.23 milliseconds with 32.

Does it matter? With 32 filters, the extra cost was about 0.3 milliseconds per query. You would never notice that in a report that runs for ten seconds. It can add up on a dashboard that sends thousands of small queries. Planning time depends mostly on the length of the query, not the size of the table, so expect the percentage to shrink as your data grows.

*Data: DuckDB 2.0.1 with 8 threads on an Apple M4 with 16 GB of memory. The [guide](../benchmarks/where-simplification.md#find-the-width-where-behavior-changes) lists every figure.*

## Where extra filters come from

People rarely write filters like these by hand. Tools do. Business intelligence (BI) tools and data pipelines build queries from models and templates, and each layer can add its own filter.

For example, a data model might keep only order lines with a quantity above 10. A report built on that model asks for quantities above 25. The tool puts both rules in the query:

```sql
WHERE l_quantity > 25 AND l_quantity > 10
```

Each rule makes sense where it was defined, so the overlap shows up only in the generated query. Every quantity above 25 is also above 10, so the second filter does nothing. You can see that at a glance, but some databases miss it. Phil Eaton [tested how well databases simplify filters](https://theconsensus.dev/p/2026/12/13/databases-dont-simplify-where-filters.html) and found that PostgreSQL 19, SQLite 3.55, and MySQL 26.10 did not spot a pair like this.

## Software already writes much of our SQL

BI tools alone produce an enormous number of queries. [Snowflake studied](https://www.vldb.org/pvldb/vol18/p5126-bress.pdf) 667 million that the most popular ones sent to its platform in just two weeks.

Generated queries are not always tidy. Researchers who [studied more than 60,000 sets of Tableau users' data and reports](https://www.cs.cit.tum.de/fileadmin/w00cfj/dis/papers/getreal.pdf) reported that they are wordier than handwritten ones and "can contain unnecessary and duplicated expressions".

[Amazon's Redshift team](https://www.vldb.org/pvldb/vol17/p3694-saxena.pdf) explains why: tools often take the easy way to generate a query, not the way that is easiest for the database to run. It calls the result "lazy SQL", and says databases need to get better at handling it.

## Agents will write even more

AI agents are the next big source of queries, and the change is happening fast. At the analytics company [Mixpanel](https://mixpanel.com/blog/agent-vs-human-queries), agents ran 15% of customers' ad hoc queries in June 2026. By November, they ran 63%: 6.9 million queries, against 4.1 million run by people. Those queries go through Mixpanel's own tools, so they are not necessarily SQL, but they show how quickly people are handing their questions to agents.

Databases should expect the same. Researchers at UC Berkeley say agents are ["likely to become the dominant workload for data systems"](https://arxiv.org/abs/2509.00997).

Agents also repeat themselves. When the Berkeley team compared 50 separate attempts at the same task, often fewer than one in five of the steps in the queries were unique.

We have not seen data on how often agents stack filters, but it is easy to see how it could happen. An agent queries a view that already keeps only quantities above 10, does not know that, and adds a filter of its own.

A person might spot the extra filter in a code review. Few people will review millions of generated queries, so the database is the last chance to clean them up.

## Check one of your own queries

Copy a query that one of your tools or agents generated and put `EXPLAIN` in front of it. The database shows how it plans to run the query, without running it. Here is part of what DuckDB shows for the filters above:

```text
Seq Scan
  Table: lineitem
  Filters: l_quantity > 25.00
```

Only the stricter filter is left. Most databases have a similar command, though the output looks different and some leave out the filters.

`EXPLAIN` answers the question for one query. BenchBox also confirms that the answers match, counts the rows read, and lets you repeat the test after an upgrade.

## Test it with BenchBox

BenchBox runs each query beside a simpler one that should give the same answer. Start with these two:

| Generated filters | Simpler version |
|---|---|
| `l_quantity > 25 AND l_quantity > 10` | `l_quantity > 25` |
| `l_quantity > 30 AND l_quantity < 20` | `1 = 0` |

No number is both above 30 and below 20, so the simpler version of the second pair is a condition that is never true. A tool can produce this one when a report asks for data that its model already excludes.

[Install BenchBox](../usage/installation.md) v0.6.0 with DuckDB support, then run:

```bash
benchbox run --platform duckdb --benchmark read_primitives \
  --scale 0.01 --seed 42 --iterations 2 --non-interactive \
  --queries optimizer_simplify_redundant_lower,optimizer_simplify_impossible_range \
  --benchmark-option paired=true --capture-plans --analyze-plans \
  --benchmark-option pair_widths=2,4,8,16,32
```

`paired=true` runs the two versions side by side. The two plan options record which filters DuckDB kept and how many rows it read. `pair_widths` repeats the first test with 2 to 32 filters, as in the chart. `--scale 0.01` creates only about 10 MB of data, so the run takes seconds.

## What DuckDB did

**The weaker filter.** Both versions counted 30,085 rows. DuckDB dropped the `> 10` check but still read all 60,175 rows in the table.

**The impossible range.** Both versions counted zero rows. A database could read the whole table to find that out. DuckDB saw that nothing could match and skipped the table.

The answers alone would not have told you either of these things. The guide shows [where to find them in your own results](../benchmarks/where-simplification.md#read-the-evidence), and how to confirm that both queries reached the database as written.

## How other databases compare

Phil Eaton's article covers the same two kinds of filter. This table combines his findings, for tables without an index:

| Database | Drops the weaker filter? | Skips the table for an impossible range? |
|---|---|---|
| DuckDB, ClickHouse, DataFusion | Yes | Yes |
| CockroachDB | Not stated | Yes |
| PostgreSQL 19 | No | Only with `constraint_exclusion` on |
| MySQL 26.10, SQLite 3.55 | No | No |

If you use PostgreSQL, test [`constraint_exclusion`](https://www.postgresql.org/docs/current/runtime-config-query.html#GUC-CONSTRAINT-EXCLUSION) before you turn it on everywhere. It adds planning time to every query, which simple queries notice most.

## When to use this

**A tool or an agent writes your queries.** Look at the SQL behind a slow report, pipeline step, or agent task. If its filters overlap, you may be able to remove one in the model or template, or tell the agent which filters a view already applies. To see what the overlap costs, run the test with about as much data as you have. If the rows read stay the same, look at planning time before you tune how the database reads tables.

**You are about to upgrade your database.** Save a result before the upgrade, then run the same command afterwards. If the new version starts reading the table for the impossible range, you have found extra work that a correct answer would hide.

The [guide to `WHERE` filters](../benchmarks/where-simplification.md) covers more kinds of filter. If your database does something surprising, [open an issue](https://github.com/BenchBox-dev/BenchBox/issues) and show us.
