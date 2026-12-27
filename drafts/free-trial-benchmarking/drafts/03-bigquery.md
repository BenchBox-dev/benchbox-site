---
blogpost: true
date: [TODO: set on publication]
author: Joe Harris
series: free-trial-benchmarking
post_number: 3
type: tutorial
tags: benchmarking, benchbox, tutorial, bigquery, gcp, free-trial
meta_description: "How to benchmark Google BigQuery with BenchBox v0.6.0 using the $300 GCP trial and 1 TB/month free query tier without surprise scan costs."
hold: "Pending live vendor verification and real BenchBox runs (2027 schedule)"
---

# Free trial benchmarking: BigQuery

> BigQuery combines $300 in 90-day GCP trial credits with an ongoing 1 TB/month free query allowance. Because on-demand pricing bills by bytes scanned rather than runtime, small-scale validation runs fit comfortably inside the free tier.

**TL;DR**: BigQuery gives new GCP accounts $300 in credits over 90 days plus an ongoing free allowance of 1 TB of queries and 10 GB of storage per month (verify current terms before sign-up). On-demand queries bill per TB scanned ($6.25/TB list planning figure) with a 10 MB minimum per table referenced; `LIMIT` does not reduce bytes billed, while column pruning, partitioning, and clustering do.

> [!NOTE]
> GCP trial credits, free-tier allowances, and on-demand per-TB rates require live verification on Google Cloud pricing pages right before publication. Measured BigQuery bytes-billed and timings on BenchBox v0.6.0 will be recorded before lifting the hold.

---

## What you get

**Trial and free-tier planning figures (verify on Google Cloud docs[^1][^2][^3]):**

- **GCP trial credits**: $300 shared across GCP services for 90 days[^1]
- **Ongoing query free tier**: 1 TB of query data processed per month[^2]
- **Ongoing storage free tier**: 10 GB active storage per month[^2]
- **BigQuery Sandbox**: Available without a credit card, subject to 60-day default table expiration and no DML or streaming inserts[^3]

**When trial credits expire[^1]:**

The $300 GCP credit expires after 90 days, while the 1 TB/month query and 10 GB storage free-tier allowances continue on eligible accounts.

---

## Explore with MCP

Before running queries against a GCP project, connect `benchbox-mcp` to your AI assistant:

1. **Check drivers:** Call `check_dependencies(platform="bigquery")` to verify `google-cloud-bigquery`, `google-cloud-storage`, and `cloudpathlib`.
2. **Inspect TPC-H metadata:** Call `get_benchmark_info(benchmark="tpch")` to review the 8 tables and 22 queries.
3. **Preview SQL and phases:** Call `run_benchmark(platform="bigquery", benchmark="tpch", scale_factor=0.01, dry_run=true)` or run `--dry-run ./preview` from the CLI.

---

## The game plan

### How per-TB billing scales with TPC-H

BigQuery on-demand pricing bills for the bytes read from referenced columns (minimum 10 MB per query, rounded up to the nearest MB), not CPU execution time[^2]:

- **SF 0.01 (~10 MB raw dataset)**: Even across 22 queries, total bytes billed are on the order of hundreds of megabytes (dominated by the 10 MB per-query minimum), which is well under 0.1% of the 1 TB/month free allowance.
- **SF 1 (~1 GB raw dataset)**: Total uncompressed table data across all 8 TPC-H tables is roughly 1 GB. Because queries only read referenced columns (and columnar storage compresses repetitive values), a full 22-query TPC-H SF 1 power run scans on the order of gigabytes, not terabytes, fitting easily inside the 1 TB/month free allowance.
- **SF 10 (~10 GB raw dataset) and SF 100 (~100 GB raw dataset)**: Multi-query runs begin scanning tens to hundreds of gigabytes (or low terabytes at SF 100); set `--maximum_bytes_billed` or custom project quotas before running large scale factors[^4].

Exact bytes billed depend on BigQuery's internal Capacitor storage encoding, table partitioning, and clustering. Measure bytes billed directly from BigQuery job statistics during your SF 0.01 and SF 1 runs before projecting SF 10+ spend.

### Scaling progression

1. **SF 0.01**: Confirm authentication, dataset creation, Cloud Storage staging (if used), and 22/22 query validation.
2. **SF 1**: Collect baseline timings and actual `total_bytes_billed` per query.
3. **SF 1 with partitioning/clustering**: Measure how date partitioning on `lineitem` / `orders` changes bytes billed on date-filtered queries.
4. **SF 10**: Run against trial credits after confirming per-query bytes billed at SF 1.

---

## BenchBox setup

### Install the BigQuery extra

```bash
uv add "benchbox[bigquery]"
```

### Configure credentials

Run the interactive setup wizard:

```bash
uv run benchbox setup --platform bigquery
```

Or export the environment variables BenchBox reads in `v0.6.0`:

```bash
export BIGQUERY_PROJECT="your-project-id"
export BIGQUERY_DATASET="benchbox"
export BIGQUERY_LOCATION="US"
export BIGQUERY_STORAGE_BUCKET="your-staging-bucket"

# Authenticate with Application Default Credentials:
gcloud auth application-default login

# Or point to a service account key file:
export GOOGLE_APPLICATION_CREDENTIALS="/path/to/service-account-key.json"
```

Note the exact variable name: BenchBox reads `BIGQUERY_PROJECT` (not `GCP_PROJECT_ID`).

---

## Running the benchmarks

### Step 1: Preview locally

```bash
uv run benchbox run --platform bigquery --benchmark tpch --scale 0.01 --dry-run ./preview
```

### Step 2: Validate at SF 0.01

```bash
uv run benchbox run --platform bigquery --benchmark tpch --scale 0.01 \
  --acknowledge-billable-platform \
  --output ./benchmark_runs/bigquery-sf001
```

### Step 3: Baseline at SF 1

```bash
uv run benchbox run --platform bigquery --benchmark tpch --scale 1 \
  --acknowledge-billable-platform \
  --output ./benchmark_runs/bigquery-sf1
```

To test a narrow subset of queries first, pass `--queries`:

```bash
uv run benchbox run --platform bigquery --benchmark tpch --scale 1 \
  --queries Q1,Q6,Q14,Q19 --acknowledge-billable-platform
```

---

## Reproducing and comparing

Compare saved runs from the CLI:

```bash
uv run benchbox compare \
  ./benchmark_runs/bigquery-sf1-untuned/<result>.json \
  ./benchmark_runs/bigquery-sf1-tuned/<result>.json
```

Or inspect them via MCP with `get_results` and `analyze_results`. Measured BigQuery SF 0.01, SF 1, and SF 10 timings and actual bytes billed will be added after verified live runs.

---

## Trial traps to avoid

### 1. Assuming `LIMIT` lowers bytes billed

**The trap**: Adding `LIMIT 100` to an exploratory `SELECT *` query still bills for scanning the referenced columns across the table or scanned partitions[^4].

**The fix**: Select only required columns and filter on partitioned columns, or check query cost first with `bq query --dry_run`.

### 2. Leaving the 1 TB/month free allowance unguarded at large scale factors

**The trap**: A single unpartitioned SF 100+ query loop can cross 1 TB quickly once you attach a billing account.

**The fix**: Set custom daily query quotas (`QueryUsagePerDay` / `QueryUsagePerUserPerDay`) in Cloud Console and use `bq query --maximum_bytes_billed` for ad-hoc queries[^4].

### 3. Sharing a project with other GCP workloads

**The trap**: Compute Engine or Cloud Storage usage in the same project draws from the same $300 GCP credit pool.

**The fix**: Isolate benchmarks in a dedicated GCP project with its own budget alert.

### 4. Mismatched bucket and dataset locations

**The trap**: Loading data from a Cloud Storage bucket in a different region than your BigQuery dataset fails or incurs cross-region transfer fees.

**The fix**: Match `BIGQUERY_LOCATION` and your staging bucket location (for example, both `US`).

### Cleanup checklist before credits expire

- [ ] Archive all JSON result files from your `--output` directory
- [ ] Record actual `total_bytes_billed` from `INFORMATION_SCHEMA.JOBS` for each scale factor
- [ ] Delete large SF 10+ tables and Cloud Storage staging objects to stay within the 10 GB free storage allowance
- [ ] Review project budgets and quotas before continuing on a paid billing account

---

## Summary

1. Install `benchbox[bigquery]` and configure `BIGQUERY_PROJECT` (or run `benchbox setup --platform bigquery`).
2. Preview runs with `--dry-run ./preview` and validate at SF 0.01 before moving to SF 1.
3. Measure actual `total_bytes_billed` at SF 1 before projecting SF 10+ costs, and set BigQuery custom quotas to cap daily scans.
4. Delete large temporary tables and staging files after exporting your JSON result files.

---

## References

[^1]: [Google Cloud Free](https://cloud.google.com/free) - Google Cloud Documentation
[^2]: [BigQuery Pricing](https://cloud.google.com/bigquery/pricing) - Google Cloud Documentation
[^3]: [BigQuery Sandbox](https://cloud.google.com/bigquery/docs/sandbox) - Google Cloud Documentation
[^4]: [BigQuery Cost Best Practices](https://cloud.google.com/bigquery/docs/best-practices-costs) - Google Cloud Documentation

---

*Questions or feedback? [Open an issue](https://github.com/BenchBox-dev/BenchBox/issues) or join the discussion.*
