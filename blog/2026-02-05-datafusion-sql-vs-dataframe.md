---
blogpost: true
date: February 5, 2026
author: Joe Harris
tags: benchbox, mcp, datafusion, sql, dataframe, tpch
meta_description: "Use the BenchBox MCP to execute benchmarks, compare results, and investigate performance outliers - without leaving Claude Code."
---

# Explore SQL vs DataFrame performance with the BenchBox MCP and Claude Code

Use the BenchBox MCP to execute benchmarks, compare results, and investigate performance outliers - without leaving Claude Code.

> [!NOTE]
> **Originally published on Oxbow Research**
>
> I first published this article on Oxbow Research on February 5, 2026. I’ve [retired Oxbow Research](https://joeharris76.com/2026/12/retiring-oxbow-research.html) and moved my writing about benchmarking and analytics to the BenchBox blog. This article reflects what was known at the time. The commands and results refer to DataFusion 51.0.0 and BenchBox 0.1.2.

TL;DR: This post shows how the BenchBox MCP server (using Claude Code) automates benchmark discovery, execution, and investigative analysis. Using 5 simple prompts, I run and compare TPC-H at scale factor 1 with DataFusion's SQL and DataFrame support. I discover that TPC-H query 19 is 150% slower in DataFrame mode vs SQL. Root cause: the SQL optimizer extracts common join conditions from OR branches while the DataFrame API's explicit join-then-filter approach prevents the same optimization.

<span id="§what-im-demonstrating"></span>

## What I'm demonstrating

BenchBox exposes a Model Context Protocol (MCP) server that lets AI assistants interact with the benchmarking framework conversationally. You ask questions in plain language; the assistant calls BenchBox tools behind the scenes, exploring platforms, running benchmarks, comparing results, investigating anomalies. This post walks through one such session. I start with a question, explore the platform catalog, execute benchmarks, and follow an unexpected result down to its root cause.

Here are my 5 simple prompts for the agent:

1. *"Which BenchBox platforms support both SQL and DataFrame execution and can run locally on this computer?"*
2. *"Run TPC-H sf1 Power testing with DataFusion using both SQL and DataFrame modes. Compare the runs and flag differences >10%."*
3. *"Show me the BenchBox head-to-head visualization comparing the results."*
4. *"Identify the query with largest performance regression. Explain what is different in the DataFrame and SQL executions."*
5. *"Write a technical analysis of the SQL vs DataFrame executions for this query. Use a diagram to show where they diverge"*

---

<span id="§install-benchbox-and-setup-mcp-server"></span>

## Install BenchBox and setup MCP server

Create a virtual environment and install BenchBox with MCP support:

```text
# Create uv virtual environment
uv venv ~/mcp_test/.venv
# Install benchbox with MCP extra
uv pip install --python ~/mcp_test/.venv/bin/python "benchbox[mcp]"
# Create project-level MCP server config
echo '{"mcpServers":{"benchbox":{"command":"~/mcp_test/.venv/bin/benchbox-mcp","args":[]}}}' > ~/mcp_test/.mcp.json
```

*Sidebar*: Claude asks for approval to use the BenchBox MCP tool, either every time (1) or the first time (2).

> ```text
> Tool use
> benchbox - Read-only discovery tool() (MCP)
> List all available database platforms.
>        Returns information about each platform including:…
> Do you want to proceed?
> ❯ 1. Yes
> 2. Yes, and don't ask again for benchbox - Read-only discovery tool commands in ~/mcp_test
> 3. No
> ```

---

<span id="§exploring-the-platform-catalog"></span>

## Exploring the platform catalog

**Prompt:**

***"Which BenchBox platforms support both SQL and DataFrame execution and can run locally on this computer?"***

**Response:**

> Platforms Supporting Both SQL and DataFrame
>
> Of BenchBox's 37 platforms, 13 support both SQL and DataFrame execution. Filtering to those that can run locally (not cloud/managed services):
>
> | Platform | Category | Dependencies | Status |
> | --- | --- | --- | --- |
> | **DataFusion** | Analytical | datafusion, pyarrow | **Ready to run** |
> | **PySpark** | DataFrame | pyspark | Missing pyspark |
>
> **DataFusion is the only one ready today**
>
> It's installed and available on this system with all dependencies met (`datafusion + pyarrow 23.0.0`). It runs natively on ARM64 and is Arrow-native, so it's a natural fit for your Apple Silicon Mac (10-core, 16GB).
>
> PySpark can run locally in standalone mode, but would need `pyspark` installed (`uv pip install "benchbox[dataframe-pyspark]"`).
>
> **Why not the others?**
>
> The remaining 11 dual-mode platforms (Databricks, Athena Spark, Dataproc, EMR Serverless, Glue, Fabric Spark, Synapse Spark, Snowpark Connect, Quanton, etc.) are all cloud/managed services — they require remote infrastructure and credentials, not local execution.
>
> **Notable local-only platforms (single mode)**
>
> For context, you also have these local platforms ready but they only support one mode:
>
> - **DuckDB** (`v1.4.4`) — SQL only
> - **Polars** (`v1.38.1`) — DataFrame only
>
> So if you want to compare SQL vs. DataFrame execution on the same engine locally, DataFusion is your only option right now.

I'll use DataFusion for this investigation, keeping the SQL-vs-DataFrame comparison on the same local engine, removing cloud infrastructure variance.

---

<span id="§running-the-benchmarks"></span>

## Running the benchmarks

**Prompt:**

***"Run TPC-H sf1 Power testing with DataFusion using both SQL and DataFrame modes. Compare the runs and flag differences >10%. These benchmarks will run locally so do not run them in parallel."***

**Response:**

> **Results: DataFusion SQL vs DataFrame — TPC-H SF1**
>
> Both runs completed all 22 queries with 3 measurement iterations on DataFusion 51.0.0.
>
> **Overall**
>
> | Metric | SQL | DataFrame | Delta |
> | --- | --- | --- | --- |
> | Geo Mean | 70.9 ms | 59.5 ms | -16.1% (DF faster) |
> | Total Time | 1,848 ms | 1,573 ms | -14.9% |
> | Power@Size | 48,940 | 60,279 | +23.2% |
>
> DataFrame mode is ~16% faster overall, with a materially higher TPC-H Power metric.
>
> **Queries Exceeding 10% Difference (16 improved, 3 regressed, 3 stable)**
>
> **DataFrame wins (16 queries):**
>
> | Query | SQL (ms) | DF (ms) | Change | Notes |
> | --- | --- | --- | --- | --- |
> | Q18 | 332 | 94 | -71.7% | Largest improvement |
> | Q22 | 56 | 21 | -62.5% |  |
> | Q5 | 114 | 43 | -62.3% |  |
>
> **SQL wins (3 queries):**
>
> | Query | SQL (ms) | DF (ms) | Change | Notes |
> | --- | --- | --- | --- | --- |
> | Q19 | 55 | 140 | +154.5% | Largest regression |
> | Q12 | 52 | 114 | +119.2% |  |
> | Q21 | 106 | 206 | +94.3% |  |
>
> **Key Takeaways**
>
> 1. **DataFrame mode is broadly faster** — 16 of 22 queries improved, many substantially. The DataFrame API bypasses SQL parsing and can express optimizations more directly to the execution engine.>
> 2. **Three significant regressions stand out** — Q19, Q12, and Q21 are all dramatically slower in DataFrame mode (2-2.5x). These likely involve query patterns where the hand-written DataFrame code generates a les>s >optimal plan than what the SQL optimizer produces. Q19
>
> involves complex disjunctive predicates (OR conditions), Q12 has ordered aggregation, and Q21 involves multi-level correlated subqueries — all patterns where SQL optimization heuristics can outperform manual >DataFrame construction.
>
> 1. **Q18 is the standout improvement** — 332ms (SQL) vs 94ms (DF), a 3.5x improvement. This large-order query with HAVING clause and nested aggregation appears to benefit significantly from the DataFrame API's more direct expression of the computation.

The biggest percentage regression is Q19: DataFrame mode is 2.55x slower (+154.5%). I will investigate Q19.

---

<span id="§visual-comparison-of-sql-vs-dataframe"></span>

## Visual comparison of SQL vs DataFrame

**Prompt:**

***"Show me the BenchBox head-to-head visualization comparing the results."***

**Response:**

> ![Terminal comparison of SQL and DataFrame on DataFusion 51.0.0: totals, latency distributions and a heatmap for all 22 TPC-H queries.](./images/oxbow-datafusion-sql-vs-dataframe.png)
>
> *The original terminal output, shown in color.*

Most queries improved in DataFrame mode, but Q19, Q12, and Q21 are large regressions that dominate the risk profile.

---

<span id="§investigating-the-largest-regression-q19"></span>

## Investigating the largest regression (Q19)

**Prompt:**

***"Identify the query with largest performance regression. Explain what is different in the DataFrame and SQL executions."***

**Response:**

> **Q19: Discounted Revenue — Root Cause Analysis**
>
> **The Query**
>
> Q19 computes revenue for parts matching three independent sets of conditions joined by OR. Each branch requires a join between lineitem (6M rows) and part (200K rows), plus brand/container/quantity/size filters.
>
> **What the SQL Optimizer Does**
>
> The SQL version uses an implicit comma-join with the join predicate inside the OR:
>
> ```text
> FROM lineitem, part
> WHERE (p_partkey = l_partkey AND p_brand = 'Brand#12' AND ...)
>   OR (p_partkey = l_partkey AND p_brand = 'Brand#23' AND ...)
>   OR (p_partkey = l_partkey AND p_brand = 'Brand#34' AND ...)
> ```
>
> DataFusion's SQL optimizer can analyze this structure and:
>
> 1. **Extract the common join predicate** — `p_partkey = l_partkey` appears in all three OR branches, so it's factored out as the hash join condition
> 2. **Extract common filter predicates** — `l_shipmode IN ('AIR', 'AIR REG')` and `l_shipinstruct = 'DELIVER IN PERSON'` are identical across all branches and get pushed down to a lineitem scan filter
> 3. **Push part-side predicates filter** — `p_brand IN ('Brand#12','Brand#23','Brand#34')` and `p_size BETWEEN 1 AND 15` (the union of all size ranges) can be used to filter the part scan
>
> This dramatically shrinks both sides of the join before it executes.
>
> **What the DataFrame Code Does**
>
> ```text
> lineitem.join(part, left_on="l_partkey", right_on="p_partkey")
>    .filter(
>        col("l_shipmode").is_in(ship_modes)
>        & (col("l_shipinstruct") == lit("DELIVER IN PERSON"))
>        & (  (branch1) | (branch2) | (branch3)  )
>    )
> ```
>
> The join is specified correctly, but the entire filter is applied post-join as a single compound expression. The optimizer sees:
>
> ```text
> HashJoin(lineitem, part, on=l_partkey=p_partkey)
>  → Filter(complex_disjunction)
> ```
>
> The problem is predicate pushdown through disjunctions is hard. While the top-level l_shipmode and l_shipinstruct predicates sit outside the OR (the DataFrame code does structure this well), the OR branches >themselves contain predicates on both sides of the join (p_brand from part, l_quantity from lineitem). The optimizer can't cleanly decompose and push these mixed-table predicates down through the OR.
>
> **The Result**
>
> | What | SQL | DataFrame |
> | --- | --- | --- |
> | lineitem rows entering join | Pre-filtered (~908K) | Full 6M |
> | part rows entering join | Pre-filtered (~small) | Full 200K |
> | Join output to filter | Small | Large |
> | Runtime | 55ms | 140ms |
>
> **The Fix**
>
> The DataFrame code could be restructured to match what the SQL optimizer does automatically — pre-filter both tables, then join, then apply the residual OR:
>
> ```text
> # Pre-filter common predicates BEFORE the join
> li = lineitem.filter(
>    col("l_shipmode").is_in(ship_modes)
>    & (col("l_shipinstruct") == lit("DELIVER IN PERSON"))
> )
> pt = part.filter(
>    col("p_brand").is_in([brand1, brand2, brand3])
>    & (col("p_size") >= lit(1))
>    & (col("p_size") <= lit(15))
> )
> # Join the reduced inputs, then apply branch-specific filters
> result = (
>    li.join(pt, left_on="l_partkey", right_on="p_partkey")
>    .filter(branch1 | branch2 | branch3)
>    ...
> )
> ```
>
> This is the fundamental tradeoff: SQL optimizers have decades of research on predicate extraction and pushdown through disjunctions. DataFrame APIs express computation imperatively, putting the optimization burden on the developer. Q19 is a textbook case — its deeply nested OR-of-AND structure is exactly the pattern where SQL optimizers shine and naive DataFrame construction falls short.

The SQL optimizer extracts the common join condition from OR branches and pushes filters down. In this plan shape, DataFusion's DataFrame path cannot do the same rewrite once the join is explicitly fixed before the filter.

<span id="§the-predicate-extraction-gap"></span>

### The predicate extraction gap

**Prompt:**

***"Write a technical analysis of the SQL vs DataFrame executions for this query. Use a diagram to show where they diverge."***

**Response:**

> **Compilation Path Divergence**
>
> ```text
>         SQL Path                        DataFrame Path
>         ────────                        ──────────────
>    FROM lineitem, part             lineitem.join(part, partkey)
>    WHERE (key=key AND ...)         .filter(common & (b1|b2|b3))
>       OR (key=key AND ...)                    │
>       OR (key=key AND ...)                    │
>              ▼                                ▼
> ┌──────────────────────────┐      ┌──────────────────────────┐
> │ Parser → CrossJoin       │      │ Builder → InnerJoin      │
> │ Join key INSIDE the OR   │      │ Join key ALREADY SET     │
> └────────────┬─────────────┘      └────────────┬─────────────┘
>             ▼                                 │
> ┌──────────────────────────┐        (rule does not fire:
> │ ExtractEquijoinPredicate │         join already resolved)
> │                          │                   │
> │ Finds partkey = partkey  │                   │
> │ in ALL branches → hoist  │                   │
> │ as join key              │                   │
> └────────────┬─────────────┘                   │
>             ▼                                 ▼
> ┌──────────────────────────┐      ┌──────────────────────────┐
> │ PushDownFilter           │      │ PushDownFilter           │
> │                          │      │                          │
> │ Clean single-table preds │      │ OR branches mix both     │
> │ after join key removed:  │      │ tables (p_brand AND      │
> │ • shipmode → lineitem    │      │ l_quantity) so cannot    │
> │ • shipinstruct → lineitem│      │ push to either side      │
> │ • p_size >= 1 → part     │      │                          │
> │ • p_brand IN → part      │      │ Only top-level ANDs push:│
> │                          │      │ • shipmode → lineitem    │
> │ Both scans filtered      │      │ • shipinstruct → lineitem│
> └────────────┬─────────────┘      └────────────┬─────────────┘
>             ▼                                 ▼
>   HashJoin(partkey)                 Filter(OR(b1,b2,b3))
>   ├─ Scan lineitem [2 preds]       └─ HashJoin(partkey)
>   │    ~908K rows                     ├─ Scan lineitem [2 preds]
>   └─ Scan part [2 preds]              │    ~908K rows
>        ~small subset                  └─ Scan part [no filter]
>                                             200K rows
>             ▼                                 ▼
>           55 ms                            140 ms
> ```
>
> **Where the gap opens**
>
> The critical moment is **ExtractEquijoinPredicate**. This optimizer rule scans the WHERE clause for equijoin conditions. In SQL mode, it finds `p_partkey = l_partkey` buried inside all three OR branches and hoists it out as the join key. The remaining predicate, now free of the join condition, becomes a simpler OR-of-filters that PushDownFilter can decompose more aggressively.
>
> In DataFrame mode, this rule never fires because the join is already explicit. The developer did the right thing by specifying the join key directly, but in doing so, they prevented the optimizer from ever seeing the predicate structure that SQL mode exploits.
>
> The second gap is in PushDownFilter. DataFusion's filter pushdown can extract common factors from OR branches using the identity `(A∧B) ∨ (A∧C) → A ∧ (B∨C)`. In SQL mode, after the join condition is extracted, the remaining branches are cleaner, containing single-table predicates that factor neatly. In DataFrame mode, each OR branch still contains predicates from both tables (`p_brand` from part, `l_quantity` from lineitem), which prevents the optimizer from attributing them to one side of the join.
>
> The net effect: SQL mode filters the part table down to a small subset (3 brands, size 1-15) before joining. DataFrame mode joins all 200K part rows against the filtered lineitem, producing a much larger intermediate result that the OR filter must then evaluate row by row.
>
> **External confirmation**
>
> From DataFusion's push_down_filter.rs ([push_down_filter.rs](https://github.com/apache/datafusion/blob/main/datafusion/optimizer/src/push_down_filter.rs))
>
> ```text
> "For expressions like (A AND B) OR (C AND D), the optimizer transforms to: ((A AND B) OR (C AND D)) AND (A OR C)"
> ```
>
> The optimizer can only extract common factors across OR branches. It cannot recognize that a join condition appears in every branch, hoist it out, and convert the pattern to JOIN ON key WHERE (filters1 OR filters2 OR filters3).
>
> From the DataFusion blog [(optimizing-sql-dataframes-part-one](https://datafusion.apache.org/blog/2025/06/15/optimizing-sql-dataframes-part-one)):
>
> ```text
> Both [SQL and DataFrame] are translated into the same LogicalPlan... the DataFrame API builds the LogicalPlan directly using LogicalPlanBuilder.
> ```
>
> The same optimizer processes both paths, but the initial plan structure determines what optimizations are possible. SQL's implicit join gives the optimizer more room to restructure; DataFrame's explicit join is a constraint the optimizer respects.

This gap is caused by the difference in how query APIs are interpreted before execution, it is not caused by any specific DataFrame API overhead.

---

<span id="§learnings"></span>

## Learnings

The BenchBox MCP enables Claude Code to quickly compare DataFusion's SQL vs DataFrame modes, identify Q19 as a 2.55x regression (+154.5%), and trace the source to predicate pushdown during query planning. A future post will contrast this with letting Claude Code try this _without_ the MCP (spoiler: slow, confident, and wrong).

This is a DataFusion-specific result, not a blanket statement about DataFrame APIs. Polars, PySpark, etc. all have different optimization capabilities and can make different planning choices on the same logical query shape.

For Q19 on DataFusion, SQL is faster because the optimizer extracts shared predicates from `OR` branches and pushes filters earlier. DataFusion's DataFrame path starts from the user-expressed plan shape, and does not get the SQL-only rewrites.

However, DataFrame is actually faster for relatively straightforward queries. 16 of the 22 TPC-H queries ran more quickly, including a 3.5x improvement on Q18. The impact of the optimization difference is query-specific.

My recommendation today: on DataFusion, prefer SQL for OR-heavy multi-table predicates like Q19, Q12, and Q21. Use DataFrame mode when query construction ergonomics matter and your workload resembles the 16 queries where DataFrame won.

Note that this is not a permanent DataFusion limitation. DataFusion is moving forward quickly and the optimizer keeps evolving. This specific gap could close in future releases.

---

<span id="§benchbox-test-environment"></span>

## BenchBox test environment

| Component | Detail |
| --- | --- |
| **Hardware** | Apple Mac mini M4 (10-core, 16GB unified memory) |
| **DataFusion** | 51.0.0 |
| **BenchBox** | 0.1.2 |
| **Python** | 3.12 |
| **OS** | MacOS Tahoe 26.2 |
| **Benchmark** | TPC-H SF1 (~1GB, 8.6M rows) |
| **Phases** | load, power (3 iterations with warmup) |
| **Tuning** | None |

**BenchBox CLI equivalent**:

```text
$ benchbox run --platform datafusion --benchmark tpch --scale 1 --phases load,power
$ benchbox run --platform datafusion-df --benchmark tpch --scale 1 --phases load,power
```

**BenchBox raw results** ([gist](https://gist.github.com/joeharris76/be6f7069b758163fc111b1f4a6c888a1)):

- [DataFusion SQL](https://gist.github.com/joeharris76/be6f7069b758163fc111b1f4a6c888a1#file-tpch_sf1_datafusion_sql_20260212_172405_mcp_6e9f667a-json)
- [DataFusion DataFrame](https://gist.github.com/joeharris76/be6f7069b758163fc111b1f4a6c888a1#file-tpch_sf1_datafusion_df_20260212_172419_mcp_b5db4a85-json)

**Test Limitations**:

- Single-node, Apple Silicon, default DataFusion configuration, TPC-H Power test only
- TPC-H DataFrame queries were created for BenchBox and are not officially provided.
- BenchBox's DataFrame Q19 may not represent the best possible translation of the SQL query.
- BenchBox's DataFusion integration reads from parquet files and operates in-memory.

---

<span id="§try-it-yourself"></span>

## Try it yourself

The full investigation, from platform discovery to query plan analysis, took one session. Connect the BenchBox MCP server to your AI assistant and start with a question like "Which platforms support both SQL and DataFrame execution?"

Or run directly via CLI:

```text
$ uv run benchbox run --platform datafusion --benchmark tpch --scale 1
$ uv run benchbox run --platform datafusion-df --benchmark tpch --scale 1
$ uv run benchbox compare --head-to-head --runs {run_id_sql} {run_id_df}
```

If you find that you cannot reproduce this, [please open an issue](https://github.com/BenchBox-dev/benchbox/issues) with your run result JSON files attached. The key signal to compare is whether Q19 remains above 2x on your hardware and DataFusion version.

---

<span id="§resources"></span>

## Resources

- [BenchBox GitHub Repository](https://github.com/BenchBox-dev/benchbox), Benchmarking framework used for this analysis
- [Apache DataFusion](https://datafusion.apache.org/), extensible query engine written in Rust that uses Apache Arrow as its in-memory format
- [TPC-H Benchmark Specification](https://www.tpc.org/tpch/), TPC-H is a decision support benchmark, official documentation
