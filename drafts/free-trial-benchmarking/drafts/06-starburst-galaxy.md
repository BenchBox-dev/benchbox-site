---
blogpost: true
date: [TODO: set on publication]
author: Joe Harris
series: free-trial-benchmarking
post_number: 6
type: tutorial
tags: [benchmarking, benchbox, tutorial, starburst, trino, free-trial]
meta_description: "Benchmark Starburst Galaxy's 30-day $500 trial with BenchBox: pre-test locally on Trino, configure persistent storage, set auto-stop, and compare sizes."
hold: "Pending live vendor verification and real BenchBox runs (2027 schedule)"
---

# Free trial benchmarking: Starburst Galaxy

Pre-test BenchBox TPC-H commands against local Trino in Docker, then spend Starburst Galaxy's 30-day, $500 trial credits only on measured cluster runs.

**TL;DR**: Starburst Galaxy grants $500 in compute credits over 30 days billed by cluster size and uptime. Configure a persistent table format in `~/.benchbox/credentials.yaml`, set a 5-to-10-minute auto-stop timeout, and compare cluster sizes with `--phases power`.

> [!NOTE]
> Verify current trial credits, plan credit-to-dollar rates, and post-trial suspension rules in the Galaxy console before scaling. Shared installation and result workflows live in the [series introduction](00-series-intro.md).

---

## Check Starburst Galaxy trial limits and billing

- **Credits and window**: $500 over 30 days[^1].
- **Billing model**: Galaxy compute credits accrue by cluster size and uptime whenever a cluster is running[^2]. Your underlying cloud object storage (S3, GCS, or Azure Blob) bills separately to your cloud account.

---

## Install the Trino driver and pre-test locally

Install the Trino extra first so both the local Trino pre-test and Starburst Galaxy runs have the driver available:

```bash
uv add "benchbox[trino]"
```

### Run SF 0.01 against local open-source Trino

Start local Trino in Docker, wait until Trino responds to queries, and run a real SF 0.01 test (without `--dry-run`, which skips connecting to Trino) to verify SQL dialect and client setup at zero cloud cost:

```bash
docker run -d -p 8080:8080 --name trino trinodb/trino
until docker exec trino trino --execute "SELECT 1" >/dev/null 2>&1; do sleep 2; done

uv run benchbox run --platform trino --benchmark tpch --scale 0.01 \
  --platform-option host=localhost --platform-option port=8080 \
  --phases generate,load,power --output ./benchmark_runs/trino-local-sf001
```

(Local Trino checks SQL syntax and client setup only, not Galaxy's object-storage catalog permissions.)

### Calculate available cluster-hours from the Galaxy UI

Galaxy displays each cluster size's hourly credit rate in the cluster creation form[^2]:

```text
Available cluster-hours = remaining_trial_dollars / (cluster_credits_per_hour * dollars_per_credit)
```

---

## Configure Galaxy credentials and persistent storage

Create an object-storage-backed catalog in **Starburst Galaxy UI -> Catalogs -> Create** and grant a dedicated benchmark role schema and table creation rights.

BenchBox's Starburst adapter defaults `table_format` to `memory` (and has no `--platform-option` for catalog or table format). Export `STARBURST_PASSWORD` in your shell, then configure `table_format` (`iceberg`, `hive`, or `delta`) alongside your credentials in `~/.benchbox/credentials.yaml`:

```bash
export STARBURST_PASSWORD="your-starburst-password"
```

```yaml
starburst:
  host: your-cluster.trino.galaxy.starburst.io
  username: your-email@company.com/benchbox_role
  password: ${STARBURST_PASSWORD}
  catalog: benchbox
  table_format: iceberg
```

---

## Run TPC-H and compare cluster sizes

### Set a short auto-stop timeout before starting the cluster

In **Starburst Galaxy UI -> Clusters -> your cluster**, set idle auto-stop to 5-10 minutes before starting the smallest cluster size.

### Preview and validate connectivity at SF 0.01

```bash
uv run benchbox run --platform starburst --benchmark tpch --scale 0.01 --dry-run ./preview

uv run benchbox run --platform starburst --benchmark tpch --scale 0.01 \
  --phases generate,load,power --acknowledge-billable-platform \
  --output ./benchmark_runs/starburst-sf001
```

### Run SF 1 on a small cluster, then scale up

Load and run SF 1 (~1 GB) on a small cluster, resize in the Galaxy UI, and pass `--phases power` on the larger cluster so you do not reload data twice (requires a persistent `table_format`, since `memory` tables vanish on cluster restart):

```bash
# Baseline generate + load + power on small cluster
uv run benchbox run --platform starburst --benchmark tpch --scale 1 \
  --phases generate,load,power --acknowledge-billable-platform \
  --output ./benchmark_runs/starburst-sf1-small

# After resizing the cluster in the Galaxy UI, run power phase only
uv run benchbox run --platform starburst --benchmark tpch --scale 1 \
  --phases power --acknowledge-billable-platform \
  --output ./benchmark_runs/starburst-sf1-medium

# Compare cluster sizes
uv run benchbox compare \
  ./benchmark_runs/starburst-sf1-small/results/*.json \
  ./benchmark_runs/starburst-sf1-medium/results/*.json
```

---

## Avoid Starburst credit traps

- **Idle clusters**: Galaxy clusters bill continuously while running[^2]. Keep auto-stop short and stop clusters manually right after a run finishes.
- **Separate cloud object-storage bills**: Trial credits cover Starburst compute only; your underlying S3, GCS, or Azure Blob bucket bills to your cloud account.

### Clean up clusters and buckets before day 30

Export your JSON result files and Galaxy credit totals, stop all Galaxy clusters, and delete staged TPC-H data from your cloud storage bucket.

---

## References

[^1]: [Starburst Pricing](https://www.starburst.io/pricing/) - Starburst Documentation
[^2]: [Starburst Galaxy Billing Basics](https://docs.starburst.io/starburst-galaxy/cluster-administration/monitor-and-manage-cost-and-performance/billing-basics.html) - Starburst Documentation
