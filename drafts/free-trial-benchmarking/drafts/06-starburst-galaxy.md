---
blogpost: true
date: [TODO: set on publication]
author: Joe Harris
series: free-trial-benchmarking
post_number: 6
type: tutorial
tags: benchmarking, benchbox, tutorial, starburst, trino, free-trial
meta_description: "How to benchmark Starburst Galaxy with BenchBox v0.6.0 using local Trino pre-testing, cluster auto-stop, and reproducible result files."
hold: "Pending live vendor verification and real BenchBox runs (2027 schedule)"
---

# Free trial benchmarking: Starburst Galaxy

> Starburst Galaxy offers $500 in trial credits over 30 days on managed Trino. Pre-test your commands on local Trino in Docker, configure aggressive cluster auto-stop, and verify current credit pricing in the Galaxy console before scaling.

**TL;DR**: Starburst Galaxy grants $500 in credits over 30 days (verify current terms before sign-up). Because Starburst Galaxy runs Trino, you can validate queries locally against open-source Trino before starting a billable Galaxy cluster. Credits accumulate while clusters are running, so stopping idle clusters is essential.

> [!NOTE]
> Starburst Galaxy's credit-to-dollar conversion depends on plan tier and contract terms and is not fixed across all accounts. Verify the credit burn rate shown in your Galaxy cluster settings before starting larger scale factors; measured BenchBox v0.6.0 timings will be recorded before lifting the hold.

---

## What you get

**Trial planning figures (verify on Starburst documentation[^1][^2]):**

- **Credits**: $500 (planning figure)
- **Duration**: 30 days
- **Engine**: Managed Trino with ANSI SQL and catalog federation across object storage (S3, GCS, Azure Blob), databases, and lakehouse formats (Delta Lake, Iceberg, Hudi)
- **Billing model**: Universal credits consumed by cluster size and uptime while a cluster is running, not per query[^2]

**When the trial ends[^1]:**

Verify current Free-plan transition and cluster-suspension rules in Starburst Galaxy billing documentation before relying on post-trial access.

---

## Explore with MCP

Before starting a Galaxy cluster, connect `benchbox-mcp` to your AI assistant:

1. **Check drivers:** Call `check_dependencies(platform="starburst")` to confirm the `trino` client and `cloudpathlib` are installed.
2. **Inspect benchmark metadata:** Call `get_benchmark_info(benchmark="tpch")` to inspect table and query details.
3. **Preview without starting compute:** Call `run_benchmark(platform="starburst", benchmark="tpch", scale_factor=0.01, dry_run=true)` or run `--dry-run ./preview` from the CLI.

---

## The game plan

### Pre-test locally with open-source Trino

Because Starburst Galaxy uses the Trino SQL dialect, validate your workflow locally at zero cloud cost before spending Galaxy credits:

```bash
# Start local Trino in Docker for free pre-testing
docker run -d -p 8080:8080 --name trino trinodb/trino
```

### Cluster sizing and credit awareness

Starburst Galaxy displays the exact credit rate per hour for each cluster size inside the cluster creation form[^2]. Because credit-to-dollar rates depend on plan tier, calculate your remaining runway directly from the credit rate shown in your Galaxy UI:

```text
Available cluster-hours = remaining_trial_credits / (cluster_credits_per_hour * dollars_per_credit)
```

### Scaling progression

1. **SF 0.01 on the smallest cluster**: Confirm catalog connectivity, S3/object-storage staging, schema creation, and 22/22 validation.
2. **SF 1 on a small cluster**: Capture a baseline JSON result file and record actual credit consumption from the Galaxy billing dashboard.
3. **SF 1 on a larger cluster**: Measure scaling speedup by increasing worker count while holding dataset size constant.
4. **SF 10**: Run once SF 1 credit consumption confirms comfortable headroom inside the remaining 30-day budget.

---

## BenchBox setup

### Install the Trino extra

```bash
uv add "benchbox[trino]"
```

### Configure credentials

Export the environment variables BenchBox reads for Starburst Galaxy in `v0.6.0`:

```bash
export STARBURST_HOST="your-cluster.trino.galaxy.starburst.io"
export STARBURST_PORT="443"
export STARBURST_USER="your-email@company.com"
export STARBURST_ROLE="accountadmin"
export STARBURST_PASSWORD="your-password"
export STARBURST_CATALOG="benchbox"
```

Create a catalog backed by your object-storage bucket in **Starburst Galaxy UI -> Catalogs -> Create** before running BenchBox.

---

## Running the benchmarks

### Step 1: Configure auto-stop and start your cluster

In **Starburst Galaxy UI -> Clusters -> your cluster**, set the idle auto-stop timeout to a short window (for example, 5-10 minutes) before starting the cluster.

### Step 2: Dry run locally

```bash
uv run benchbox run --platform starburst --benchmark tpch --scale 0.01 --dry-run ./preview
```

### Step 3: Validate at SF 0.01

```bash
uv run benchbox run --platform starburst --benchmark tpch --scale 0.01 \
  --acknowledge-billable-platform \
  --output ./benchmark_runs/starburst-sf001
```

### Step 4: Baseline at SF 1 and compare cluster sizes

```bash
# Baseline run on smaller cluster
uv run benchbox run --platform starburst --benchmark tpch --scale 1 \
  --acknowledge-billable-platform \
  --output ./benchmark_runs/starburst-sf1-small

# After scaling cluster size in the Galaxy UI:
uv run benchbox run --platform starburst --benchmark tpch --scale 1 \
  --acknowledge-billable-platform \
  --output ./benchmark_runs/starburst-sf1-medium
```

To run a focused subset of queries, pass `--queries Q1,Q3,Q5,Q10`.

---

## Reproducing and comparing

Compare saved runs from the CLI:

```bash
uv run benchbox compare \
  ./benchmark_runs/starburst-sf1-small/<result>.json \
  ./benchmark_runs/starburst-sf1-medium/<result>.json
```

Or inspect them via MCP with `get_results` and `analyze_results`. Measured Starburst Galaxy SF 0.01, SF 1, and SF 10 timings and credit burn will be recorded here after verified live runs.

---

## Trial traps to avoid

### 1. Leaving clusters running between sessions

**The trap**: Galaxy clusters consume universal credits continuously while running, even when idle[^2].

**The fix**: Set a short auto-stop timeout and manually stop the cluster in the Galaxy UI as soon as your benchmark finishes.

### 2. Starting with oversized clusters

**The trap**: Launching a large multi-worker cluster before verifying catalog permissions or staging paths burns credits on failed setup runs.

**The fix**: Validate SF 0.01 on the smallest cluster size first.

### 3. Ignoring separate object-storage charges

**The trap**: Galaxy trial credits cover Starburst compute, while your underlying S3/GCS/Azure storage bucket bills to your cloud account.

**The fix**: Delete temporary TPC-H staging data from your cloud bucket after capturing results.

### Cleanup checklist before the trial ends

- [ ] Copy all JSON result files from your `--output` directory
- [ ] Export query history and credit consumption totals from the Galaxy UI
- [ ] Stop all Galaxy clusters
- [ ] Remove temporary benchmark data from your object-storage bucket

---

## Summary

1. Install `benchbox[trino]` and export `STARBURST_HOST`, `STARBURST_USER`, `STARBURST_ROLE`, `STARBURST_PASSWORD`, and `STARBURST_CATALOG`.
2. Pre-test SQL and workflow steps on local Trino in Docker before consuming Galaxy credits.
3. Configure short cluster auto-stop, verify credit rates in the Galaxy UI, and start at SF 0.01 before scaling.
4. Archive JSON result files and clean up object storage before the 30-day window ends.

---

## References

[^1]: [Starburst Pricing](https://www.starburst.io/pricing/) - Starburst Documentation
[^2]: [Starburst Galaxy Billing Basics](https://docs.starburst.io/starburst-galaxy/cluster-administration/monitor-and-manage-cost-and-performance/billing-basics.html) - Starburst Documentation

---

*Questions or feedback? [Open an issue](https://github.com/BenchBox-dev/BenchBox/issues) or join the discussion.*
