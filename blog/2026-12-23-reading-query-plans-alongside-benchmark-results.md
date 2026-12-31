---
blogpost: true
date: December 23, 2026
author: Joe Harris
series: trusting-benchmark-results
post_number: 2
requires_release: 0.6.0
type: technical-challenge
tags: benchbox, query-plans, duckdb, polars, results-explorer, mcp, methodology
meta_description: "Save each query's plan next to its timing with BenchBox v0.6.0, then compare runs to see whether a slower query means the database changed how it ran."
---

# Reading query plans alongside benchmark results

> A timing tells you a query got slower. A query plan helps you work out why.

**TL;DR**: A query plan is the list of steps a database chooses to answer a query. Add `--capture-plans` to a BenchBox v0.6.0 run to save every plan next to its timing. When a query slows down, compare the plans: if they match, look for another cause, such as different hardware.

---

![Bar chart of the change in median time for the 22 TPC-H queries between two DuckDB 2.0.1 runs. Twenty-one queries were slower, by 6% to 34%, and query 14 was 3% faster. All 22 query plans were the same in both runs.](./images/v060_query_plans_same_plan_slower.png)

This chart compares two published runs of TPC-H, a standard set of 22 analytical queries. Both used DuckDB 2.0.1 and the same amount of data, yet 21 of the 22 queries were slower in the second run, by up to 34%.

The timings alone point to the database. But DuckDB chose the same plan for all 22 queries. What did change was the test machine, which had a different processor, and the BenchBox version. Those are the places to look first.

*Data: median of three timed runs per query at about 100 MB, from the [first](https://benchbox.dev/results/r/tpch-duckdb-sf0.1-20261206-b2a8a07f) and [second](https://benchbox.dev/results/r/tpch-duckdb-sf0.1-20261217-544f93f3) results.*

## What a query plan shows

The same query can run in many ways. The database picks one, and its choice can change after an upgrade, a new setting, or a change in the data.

Here is a shortened plan for TPC-H query 5, which adds up sales by country within one region:

```text
Sort
└── Aggregate
    └── Join
        ├── Join
        │   ├── Scan (lineitem)
        │   └── Join
        │       ├── Scan (orders)
        │       └── Join
        │           ├── Scan (customer)
        │           └── Join
        │               ├── Scan (nation)
        │               └── Scan (region)
        └── Scan (supplier)
```

Read it from the most indented lines outwards. A **scan** reads a table, a **join** matches rows from two inputs, and an **aggregate** computes totals. DuckDB starts with the two smallest tables, `nation` and `region`, then adds customers, orders, and order lines. An upgrade that made it start with `lineitem`, the largest table, would show up here.

## Save and compare plans

Run the benchmark twice, before and after the change you want to test. Use a new, empty folder for each run:

```bash
BENCHBOX_RESULTS_DIR=before benchbox run --platform duckdb \
  --benchmark tpch --scale 0.1 --seed 42 --capture-plans

# Upgrade the database or change a setting, then run it again
BENCHBOX_RESULTS_DIR=after benchbox run --platform duckdb \
  --benchmark tpch --scale 0.1 --seed 42 --capture-plans
```

`--scale 0.1` creates about 100 MB of data. The same `--seed` gives both runs the same query values, so you can compare them.

Each folder now holds a result file and a matching `.plans.json` file. Compare the two results:

```bash
BEFORE=$(ls before/*.json | grep -v plans.json)
AFTER=$(ls after/*.json | grep -v plans.json)
benchbox compare "$BEFORE" "$AFTER" --include-plans
```

BenchBox lists how many plans changed and how similar the old and new versions are. The time change in that plan table comes from a single run of each query, so it can differ from the median used in the chart above. To read one plan in full:

```bash
benchbox show-plan --run "$AFTER" --query-id Q5
```

BenchBox collects plans after the timed queries finish, so your query timings are unaffected. The whole run takes slightly longer. In our DuckDB tests with about 1 GB of data (three pairs of runs each), the median increase was 1.6% for TPC-H and 2.1% for TPC-DS, a larger set of queries; the first pair in each set was 13% to 15% slower on a cold machine.

## Find the slow step

By default, BenchBox saves the plan the database *expects* to use, without running the query again. To see how long each step took and how many rows it handled, add `--analyze-plans`:

```bash
benchbox run --platform duckdb --benchmark tpch --scale 0.1 \
  --queries 5 --capture-plans --analyze-plans
```

This runs each query one more time after the timed runs, so `--queries 5` limits the benchmark to the query you care about. It works with DuckDB, MotherDuck, PostgreSQL, and GizmoSQL.

## Browse published plans

You can read plans on [benchbox.dev/results](https://benchbox.dev/results/) without installing anything. Open a result that includes them, such as [this DuckDB run](https://benchbox.dev/results/r/tpch-duckdb-sf1.0-20261217-948e6362), and select **View query plans**.

![Results Explorer showing the plan for TPC-H query 1 in a published DuckDB run, with each step of the plan listed as a tree.](./images/v060_query_plans_explorer_hero.png)

AI assistants can read plans from your own runs through BenchBox's [MCP server](../reference/mcp.md), which lets them call BenchBox directly.

## What a matching plan can miss

BenchBox compares the main steps, their order, table names, join types and conditions, separate filter steps, grouping, sorting, and limits. Two plans can match even if the database filtered rows differently while reading a table, or used an index in one run and read the whole table in the other. If the plans match but the timings still puzzle you, run both versions again with `--analyze-plans`, then read the two plans side by side with `show-plan --format json` (the default tree view leaves out per-step timings and row counts, which live in the JSON output and `.plans.json` file). `compare` does not compare step timings.

Plan support depends on the engine. For Polars, BenchBox saves the plan as text. You can read it with `show-plan`, but `compare` can't compare it. It says no plans were found, even when they were saved. pandas and cuDF run each step as written, so there is no plan to save, and BenchBox does not capture plans from Dask. The [query plan guide](../features/query-plan-analysis.md) lists what each engine supports, and the [command reference](../reference/cli/query-plans.md) shows how to track a plan across many runs.

Try it on a query that has slowed down for you, and [open an issue](https://github.com/BenchBox-dev/BenchBox/issues) if the plan leaves you stuck.
