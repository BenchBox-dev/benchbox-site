---
blogpost: true
date: [TODO: set on publication]
author: Joe Harris
series: free-trial-benchmarking
post_number: 6
type: tutorial
tags: [benchmarking, benchbox, tutorial, starburst, trino, free-trial]
meta_description: "Benchmark Starburst Galaxy's 30-day $500 trial with BenchBox: pre-test locally on Trino, calculate cluster-hours, enforce auto-stop, and compare cluster sizes."
hold: "Pending live vendor verification and real BenchBox runs (2027 schedule)"
---

# Free trial benchmarking: Starburst Galaxy

> Pre-test BenchBox TPC-H commands on local Trino in Docker, then spend Starburst Galaxy's 30-day, $500 trial credits only on measured cluster runs.

**TL;DR**: Starburst Galaxy provides $500 in trial credits over 30 days on managed Trino, billed by cluster size and uptime rather than per query. Validate your SQL commands locally against open-source Trino first, set a 5-to-10-minute auto-stop timeout on Galaxy, and calculate cluster-hours directly from the hourly rate shown in your Galaxy cluster panel.

> [!NOTE]
> Starburst Galaxy's credit-to-dollar rate varies by plan tier; verify current trial credits, Free-plan transitions, and hourly cluster rates in the Galaxy console before scaling. For shared BenchBox installation, MCP setup, and comparison workflows, see the [series introduction](00-series-intro.md).

---

## Check Starburst Galaxy trial limits and billing

- **Credits and window**: $500 over 30 days[^1].
- **Engine**: Managed Trino querying data directly in S3, GCS, or Azure Blob (including Iceberg, Delta Lake, and Hudi tables) without copying it into proprietary storage.
- **Billing model**: Galaxy compute credits accrue by cluster size and uptime whenever a cluster is running[^2]. Check Starburst's billing docs[^1] for current post-trial suspension rules.

---

## Size your cluster and plan your scale steps

### Pre-test locally with open-source Trino

Validate your BenchBox TPC-H SQL syntax locally in Docker at zero cloud cost (note that local Trino checks SQL syntax and client setup only, not Galaxy's object-storage catalog permissions):

```bash
docker run -d -p 8080:8080 --name trino trinodb/trino
uv run benchbox run --platform trino --benchmark tpch --scale 0.01 \
  --platform-option host=localhost --platform-option port=8080 --dry-run ./preview
```

### Calculate available cluster-hours from the Galaxy UI

Galaxy shows each cluster size's hourly credit rate right in the cluster creation form[^2]. Compute your remaining runway from your dollar balance:

```text
Available cluster-hours = remaining_trial_dollars / (cluster_credits_per_hour * dollars_per_credit)
```

---

## Install BenchBox and configure Starburst Galaxy

Install the Trino extra (verify drivers via MCP with `check_dependencies(platform="starburst")`):

```bash
uv add "benchbox[trino]"
```

Create an object-storage-backed catalog in **Starburst Galaxy UI -> Catalogs -> Create**, grant a dedicated benchmark role schema/table creation rights (prefer a dedicated role over `accountadmin` when possible), and export your credentials plus cloud staging credentials (for example, `AWS_PROFILE` or S3 bucket access if staging external files):

```bash
export STARBURST_HOST="your-cluster.trino.galaxy.starburst.io"
export STARBURST_PORT="443"
export STARBURST_USER="your-email@company.com"
export STARBURST_ROLE="benchbox_role"   # or accountadmin in an isolated trial
export STARBURST_PASSWORD="your-password"
export STARBURST_CATALOG="benchbox"
```

---

## Run TPC-H and compare cluster sizes

### Set a short auto-stop timeout before starting the cluster

In **Starburst Galaxy UI -> Clusters -> your cluster**, set idle auto-stop to 5-10 minutes before launching the smallest cluster size.

### Preview and validate connectivity at SF 0.01

```bash
uv run benchbox run --platform starburst --benchmark tpch --scale 0.01 --dry-run ./preview

uv run benchbox run --platform starburst --benchmark tpch --scale 0.01 \
  --acknowledge-billable-platform --output ./benchmark_runs/starburst-sf001
```

### Baseline SF 1 on a small cluster, then scale up

Load and run SF 1 (~1 GB) on a small cluster, resize in the Galaxy UI, and pass `--phases power` on the larger cluster so you do not reload data twice:

```bash
# Baseline load + power on small cluster
uv run benchbox run --platform starburst --benchmark tpch --scale 1 \
  --acknowledge-billable-platform --output ./benchmark_runs/starburst-sf1-small

# After resizing the cluster in the Galaxy UI, run power phase only
uv run benchbox run --platform starburst --benchmark tpch --scale 1 --phases power \
  --acknowledge-billable-platform --output ./benchmark_runs/starburst-sf1-medium

# Compare cluster sizes
uv run benchbox compare \
  ./benchmark_runs/starburst-sf1-small/<result>.json \
  ./benchmark_runs/starburst-sf1-medium/<result>.json
```

Pass `--queries Q1,Q3,Q5,Q10` for targeted query checks.

---

## Avoid Starburst credit traps

- **Idle clusters**: Galaxy clusters burn credits continuously while running[^2]. Keep auto-stop short and stop clusters manually as soon as a run finishes.
- **Separate cloud object-storage bills**: Trial credits cover Starburst compute only; your underlying S3, GCS, or Azure Blob bucket bills to your cloud account.

### Clean up clusters and buckets before day 30

Export your JSON result files and Galaxy credit totals, stop all Galaxy clusters, and delete staged TPC-H data from your cloud storage bucket.

---

## References

[^1]: [Starburst Pricing](https://www.starburst.io/pricing/) - Starburst Documentation
[^2]: [Starburst Galaxy Billing Basics](https://docs.starburst.io/starburst-galaxy/cluster-administration/monitor-and-manage-cost-and-performance/billing-basics.html) - Starburst Documentation

---

*Questions or feedback? [Open an issue](https://github.com/BenchBox-dev/BenchBox/issues) or join the discussion.*
