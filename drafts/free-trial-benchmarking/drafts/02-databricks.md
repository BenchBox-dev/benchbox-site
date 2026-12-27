---
blogpost: true
date: [TODO: set on publication]
author: Joe Harris
series: free-trial-benchmarking
post_number: 2
type: tutorial
tags: [benchmarking, benchbox, tutorial, databricks, free-trial, spark]
meta_description: "Benchmark Databricks' 28-day $400 trial with BenchBox across SQL Warehouse and Spark DataFrame modes, business email limits, and dual DBU plus VM billing."
hold: "Pending live vendor verification and real BenchBox runs (2027 schedule)"
---

# Free trial benchmarking: Databricks

> Databricks offers up to $400 in trial credits valid for 28 days from sign-up. Use a business email if you need more than 50 DBU/hr, and prefer SQL Warehouses over All-Purpose clusters to stretch your budget.

**TL;DR**: Databricks grants up to $400 in DBU (Databricks Unit, Databricks' normalized compute billing unit) credits for 28 days. Personal email sign-ups cap compute at 50 DBU/hr. BenchBox supports both Databricks SQL (`--platform databricks`) and Spark DataFrame mode (`--platform databricks-df`), while your cloud provider bills underlying VMs and storage separately.

> [!NOTE]
> Verify current trial terms, per-DBU rates, and payment requirements on Databricks' pricing pages before signing up. For shared BenchBox installation, MCP setup, and comparison workflows, see the [series introduction](00-series-intro.md).

---

## Check Databricks trial limits and signup tiers

Databricks provides up to $400 in DBU credits for 28 days on AWS, Azure, or GCP[^1]:

| Aspect | Personal email | Business email |
| --- | --- | --- |
| Max compute | 50 DBU/hr | Higher workspace quota |
| GPU access | No | Available by cloud quota |
| External network | Limited | Full |
| Best fit | Learning, small tests | Full evaluation |

| Aspect | Free Trial | Free Edition[^3] |
| --- | --- | --- |
| Target | Business evaluation | Students, hobbyists |
| Duration | 28 days (credits) | Ongoing |
| Credits | Up to $400 | None (fair usage) |
| Commercial use | Yes | No |

Post-trial billing depends on your signup path[^1]: direct `databricks.com` trials pause until you add a payment method, and Databricks deletes workspace assets (notebooks, jobs, dashboards) 60 days later if you do not upgrade. AWS Marketplace trials switch automatically to pay-as-you-go billing on your AWS account.

---

## Choose SQL Warehouses and pace your 28 days

SQL Warehouses (built for BI and SQL queries) and Jobs Compute cost substantially less per DBU than interactive All-Purpose clusters (built for notebooks); check your cloud tier's rate card before budgeting[^2]. Trial credits cover DBUs only; your AWS, Azure, or GCP account still bills separately for underlying VMs and storage.

Pace the 28-day clock across four stages: validate SF 0.01 (~10 MB) on a 2X-Small or X-Small SQL Warehouse with Unity Catalog (Databricks' governance and file-staging layer) volume staging configured on days 1-2, capture an SF 1 SQL baseline on days 3-5, compare a second warehouse size or `databricks-df` on days 6-10, and run SF 10 or `--queries` subsets with remaining credits.

---

## Install Databricks extras and set credentials

Install the extra matching your execution mode (check drivers via MCP with `check_dependencies(platform="databricks")` or `databricks-df`):

```bash
# SQL Warehouse mode (--platform databricks)
uv add "benchbox[databricks]"

# DataFrame mode (--platform databricks-df), includes databricks-connect
uv add "benchbox[cloud-spark-databricks]"
```

Run `uv run benchbox setup --platform databricks` to save your workspace host, personal access token, SQL Warehouse HTTP path (found under **SQL Warehouses -> your warehouse -> Connection Details**), Unity Catalog `catalog`, `schema`, and staging volume path once, or export:

```bash
export DATABRICKS_HOST="https://your-workspace.cloud.databricks.com"
export DATABRICKS_TOKEN="your-personal-access-token"
```

---

## Run TPC-H on Databricks

Set a short auto-stop timeout (for example, 10 minutes) on your SQL Warehouse before starting. Preview locally at $0, validate SF 0.01, then run SF 1 (if you saved `http_path`, `catalog`, and `schema` via `benchbox setup`, you can omit the repeated `--platform-option` flags):

```bash
# Preview locally
uv run benchbox run --platform databricks --benchmark tpch --scale 0.01 \
  --platform-option http_path=/sql/1.0/warehouses/your-warehouse-id \
  --platform-option catalog=main --platform-option schema=benchbox \
  --dry-run ./preview

# Validate SF 0.01
uv run benchbox run --platform databricks --benchmark tpch --scale 0.01 \
  --acknowledge-billable-platform --output ./benchmark_runs/databricks-sf001

# Baseline SF 1 on SQL Warehouse
uv run benchbox run --platform databricks --benchmark tpch --scale 1 \
  --acknowledge-billable-platform --output ./benchmark_runs/databricks-sf1-sql
```

### Run optional Spark DataFrame mode (`databricks-df`)

`databricks-df` runs over a cluster configured for Databricks Connect (remote Spark execution). Set your target cluster ID (`DATABRICKS_CLUSTER_ID` or your Databricks Connect profile) and ensure Unity Catalog volume staging is configured before running:

```bash
export DATABRICKS_CLUSTER_ID="your-spark-cluster-id"
uv run benchbox run --platform databricks-df --benchmark tpch --scale 1 \
  --acknowledge-billable-platform --output ./benchmark_runs/databricks-sf1-df

# Compare SQL Warehouse vs DataFrame runs
uv run benchbox compare \
  ./benchmark_runs/databricks-sf1-sql/<result>.json \
  ./benchmark_runs/databricks-sf1-df/<result>.json
```

Pass `--queries Q2,Q8,Q9,Q21` to test a narrow subset while tuning.

---

## Avoid Databricks billing traps

- **Dual billing (DBUs plus cloud VMs)**: Monitor both the Databricks Account Console usage view and your AWS, Azure, or GCP billing dashboard so VM and storage charges do not surprise you.
- **Idle warehouses and clusters**: Set short auto-stop on every SQL Warehouse and short auto-termination on any Spark cluster used for `databricks-df`.

### Export results and terminate compute before day 28

Archive your JSON result files and query profiles, stop all SQL Warehouses and Spark clusters, clear temporary Unity Catalog volumes and cloud staging buckets, and note the 60-day post-trial deletion clock on direct signups.

---

## References

[^1]: [Databricks Free Trial](https://docs.databricks.com/aws/en/getting-started/free-trial) - Databricks Documentation
[^2]: [Databricks Pricing](https://www.databricks.com/product/pricing) - Databricks
[^3]: [Free Trial vs Free Edition](https://docs.databricks.com/aws/en/getting-started/free-trial-vs-free-edition) - Databricks Documentation

---

*Questions or feedback? [Open an issue](https://github.com/BenchBox-dev/BenchBox/issues) or join the discussion.*
