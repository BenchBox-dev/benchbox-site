---
blogpost: true
date: [TODO: set on publication]
author: Joe Harris
series: free-trial-benchmarking
post_number: 2
type: tutorial
tags: benchmarking, benchbox, tutorial, databricks, free-trial, spark
meta_description: "How to benchmark Databricks during its 28-day $400 credit trial with BenchBox v0.6.0 across SQL Warehouse and DataFrame modes."
hold: "Pending live vendor verification and real BenchBox runs (2027 schedule)"
---

# Free trial benchmarking: Databricks

> Databricks offers up to $400 in trial credits valid for 28 days from sign-up. Use a business email if you need full compute limits, and prefer SQL Warehouses over All-Purpose clusters to stretch your budget.

**TL;DR**: Databricks grants up to $400 in DBU credits valid for 28 days (verified 2026-12-20). Personal email sign-ups cap compute at 50 DBU/hr. BenchBox supports both Databricks SQL (`--platform databricks`) and Spark DataFrame mode (`--platform databricks-df`), with SQL Warehouses offering lower per-DBU rates than All-Purpose interactive clusters.

> [!NOTE]
> Trial window and post-trial behavior were verified on 2026-12-20 against Databricks documentation. Per-DBU edition rates and credit card requirements require live verification right before publication, and real BenchBox v0.6.0 timings will be recorded before lifting the hold.

---

## What you get

**Trial details (verified 2026-12-20 against Databricks docs[^1]):**

- **Credits**: Up to $400 in DBU credits
- **Duration**: Credits valid for 28 days from the start of the trial[^1]
- **Cloud**: Choose AWS, Azure, or GCP at sign-up

**Personal vs. business email limits[^1]:**

| Aspect           | Personal email        | Business email  |
| ---------------- | --------------------- | --------------- |
| Max compute      | 50 DBU/hr             | Higher workspace quota |
| GPU access       | No                    | Available by cloud quota |
| External network | Limited               | Full            |
| Best fit         | Learning, small tests | Full evaluation |

**Free Trial vs. Free Edition:**[^3]

| Aspect         | Free Trial          | Free Edition        |
| -------------- | ------------------- | ------------------- |
| Target         | Business evaluation | Students, hobbyists |
| Duration       | 28 days (credits)   | Ongoing             |
| Credits        | Up to $400          | None (fair usage)   |
| Commercial use | Yes                 | No                  |

**When the trial ends[^1]:**

Behavior depends on how you signed up. If you signed up directly on databricks.com without adding a payment method, you must add one to keep using Databricks, and workspace assets (notebooks, jobs, dashboards) are deleted 60 days after the trial ends if you do not upgrade. If you signed up through AWS Marketplace, the account switches to pay-as-you-go billed through AWS.

---

## Explore with MCP

Before consuming DBUs, connect `benchbox-mcp` to your AI assistant:

1. **Check drivers:** Run `check_dependencies(platform="databricks")` (for SQL mode) or `check_dependencies(platform="databricks-df")` (for DataFrame mode, which requires `databricks-connect`).
2. **List supported benchmarks:** Call `list_available(category="benchmarks")` or `get_benchmark_info(benchmark="tpch")`.
3. **Preview the run:** Call `run_benchmark(platform="databricks", benchmark="tpch", scale_factor=0.01, dry_run=true)` to inspect tables, queries, and phases without launching a warehouse.

---

## The game plan

### Compute types and DBU rates

Databricks publishes separate DBU rates by cloud, tier, and compute type[^2]. As a general rule, Jobs Compute and SQL Warehouses cost substantially less per DBU than All-Purpose interactive clusters; check the current rate card for your chosen cloud and tier before computing dollar budgets. Remember that Databricks trial credits cover DBUs, while your underlying cloud account (AWS/Azure/GCP) may incur separate VM and storage charges.

### Pacing the 28-day window

1. **Days 1-2 (SF 0.01 validation)**: Configure Unity Catalog staging, run `--dry-run ./preview`, and validate all 22 queries on a 2X-Small or X-Small SQL Warehouse.
2. **Days 3-5 (SF 1 SQL baseline)**: Capture baseline TPC-H SF 1 results on your starting SQL Warehouse size.
3. **Days 6-10 (Scale warehouse or test DataFrame mode)**: Compare a second warehouse size or run `--platform databricks-df` at the same scale factor.
4. **Days 11-28 (SF 10 or targeted query analysis)**: Run larger scale factors or `--queries` subsets with remaining credits.

---

## BenchBox setup

### Install dependencies

```bash
# SQL Warehouse mode (--platform databricks)
uv add "benchbox[databricks]"

# DataFrame mode (--platform databricks-df), includes databricks-connect
uv add "benchbox[cloud-spark-databricks]"
```

### Configure credentials

Run the interactive setup wizard:

```bash
uv run benchbox setup --platform databricks
```

Or export environment variables and pass warehouse details via `--platform-option`:

```bash
export DATABRICKS_HOST="https://your-workspace.cloud.databricks.com"
export DATABRICKS_TOKEN="your-personal-access-token"
```

Find your SQL Warehouse HTTP path in **SQL Warehouses -> your warehouse -> Connection Details**, then pass `http_path`, `catalog`, and `schema` via `--platform-option` (or save them through `benchbox setup --platform databricks`).

---

## Running the benchmarks

### Step 1: Preview locally

```bash
uv run benchbox run --platform databricks --benchmark tpch --scale 0.01 \
  --platform-option http_path=/sql/1.0/warehouses/your-warehouse-id \
  --platform-option catalog=main \
  --platform-option schema=benchbox \
  --dry-run ./preview
```

### Step 2: Validate at SF 0.01

```bash
uv run benchbox run --platform databricks --benchmark tpch --scale 0.01 \
  --platform-option http_path=/sql/1.0/warehouses/your-warehouse-id \
  --platform-option catalog=main \
  --platform-option schema=benchbox \
  --acknowledge-billable-platform \
  --output ./benchmark_runs/databricks-sf001
```

### Step 3: Baseline at SF 1 and optional DataFrame run

```bash
# SQL Warehouse baseline
uv run benchbox run --platform databricks --benchmark tpch --scale 1 \
  --platform-option http_path=/sql/1.0/warehouses/your-warehouse-id \
  --platform-option catalog=main \
  --platform-option schema=benchbox \
  --acknowledge-billable-platform \
  --output ./benchmark_runs/databricks-sf1-sql

# DataFrame mode (requires benchbox[cloud-spark-databricks] and Databricks Connect cluster)
uv run benchbox run --platform databricks-df --benchmark tpch --scale 1 \
  --acknowledge-billable-platform \
  --output ./benchmark_runs/databricks-sf1-df
```

To test a subset of queries during tuning, add `--queries Q2,Q8,Q9,Q21`.

---

## Reproducing and comparing

Compare SQL Warehouse and DataFrame runs, or two warehouse sizes, using:

```bash
uv run benchbox compare \
  ./benchmark_runs/databricks-sf1-sql/<result>.json \
  ./benchmark_runs/databricks-sf1-df/<result>.json
```

You can also inspect saved results via MCP using `get_results` and `analyze_results`. Measured SF 0.01, SF 1, and SF 10 timings and DBU consumption will be added here after verified live runs.

---

## Trial traps to avoid

### 1. Signing up with a personal email for large runs

**The trap**: Personal emails are capped at 50 DBU/hr[^1], restricting cluster sizes.

**The fix**: Sign up with a business email if you plan to evaluate larger warehouses or clusters.

### 2. Using All-Purpose clusters for SQL benchmarks

**The trap**: All-Purpose interactive clusters carry significantly higher per-DBU rates than SQL Warehouses or Jobs Compute[^2].

**The fix**: Use a SQL Warehouse with a short auto-stop timeout (for example, 10 minutes) for SQL benchmarks.

### 3. Overlooking underlying cloud infrastructure charges

**The trap**: Trial credits cover Databricks DBUs, while cloud VMs, storage, and networking bill through your AWS, Azure, or GCP account.

**The fix**: Monitor both the Databricks Account Console usage view and your cloud provider billing dashboard.

### 4. Leaving SQL Warehouses or clusters running

**The trap**: An idle cluster burns DBUs and cloud VM hours until auto-termination triggers.

**The fix**: Set aggressive auto-stop on every SQL Warehouse and auto-termination on any Spark cluster used for `databricks-df`.

### Cleanup checklist before the trial ends

- [ ] Copy all JSON result files from your `--output` directory
- [ ] Export any notebooks or SQL Warehouse query profiles you want to retain
- [ ] Stop all SQL Warehouses and terminate any Spark clusters
- [ ] Clean up temporary Unity Catalog volumes/tables and cloud staging buckets
- [ ] Decide whether to configure paid billing or let the trial expire before the 60-day asset retention window closes

---

## Summary

1. Use a business email when you need more than 50 DBU/hr.
2. Install `benchbox[databricks]` for SQL mode and `benchbox[cloud-spark-databricks]` for `databricks-df`.
3. Configure short auto-stop timeouts, preview with `--dry-run ./preview`, and validate at SF 0.01 before scaling to SF 1 or SF 10.
4. Track both DBU consumption and underlying cloud infrastructure charges throughout the 28-day window.

---

## References

[^1]: [Databricks Free Trial](https://docs.databricks.com/aws/en/getting-started/free-trial) - Databricks Documentation (retrieved 2026-12-20)
[^2]: [Databricks Pricing](https://www.databricks.com/product/pricing) - Databricks
[^3]: [Free Trial vs Free Edition](https://docs.databricks.com/aws/en/getting-started/free-trial-vs-free-edition) - Databricks Documentation

---

*Questions or feedback? [Open an issue](https://github.com/BenchBox-dev/BenchBox/issues) or join the discussion.*
