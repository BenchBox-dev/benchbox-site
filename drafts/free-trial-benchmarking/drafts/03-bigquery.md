---
blogpost: true
date: [TODO: set on publication]
author: Joe Harris
series: free-trial-benchmarking
post_number: 3
type: tutorial
tags: [benchmarking, benchbox, tutorial, bigquery, gcp, free-trial]
meta_description: "Benchmark Google BigQuery with BenchBox using the $300 Google Cloud trial and 1 TB/month free query tier while tracking bytes scanned and setting byte caps."
hold: "Pending live vendor verification and real BenchBox runs (2027 schedule)"
---

# Free trial benchmarking: BigQuery

> BigQuery pairs $300 in 90-day Google Cloud trial credits with an ongoing 1 TB/month free query allowance. Because on-demand pricing bills bytes scanned rather than query duration, small validation runs stay inside the free tier.

**TL;DR**: BigQuery gives new Google Cloud (GCP) accounts $300 in 90-day credits plus an ongoing free allowance of 1 TB of queries and 10 GB of active storage per month. On-demand queries bill per TB scanned ($6.25/TB US multi-region list reference) with a 10 MB minimum per table referenced and per query; `LIMIT` does not reduce bytes billed, whereas selecting only needed columns, partitioning, and clustering do.

> [!NOTE]
> Verify current Google Cloud trial credits, free-tier allowances, and regional on-demand rates on Google Cloud pricing pages before signing up. For shared BenchBox installation, MCP setup, and comparison workflows, see the [series introduction](00-series-intro.md).

---

## Check BigQuery trial credits and free-tier quotas

- **Google Cloud trial credits**: $300 shared across GCP services for 90 days[^1].
- **Ongoing free tier**: 1 TB of query data processed and 10 GB active storage per month, continuing after the $300 credit expires[^2].
- **BigQuery Sandbox**: Available without a credit card, subject to 60-day table expiration and no `UPDATE`/`DELETE`/`MERGE` statements (DML) or streaming inserts[^3] (confirm whether your chosen benchmark requires DML before relying on Sandbox).

---

## Budget bytes scanned before scaling up

BigQuery on-demand bills bytes read from referenced columns (minimum 10 MB per table referenced and per query, rounded up to the nearest MB)[^2]:

- **SF 0.01 (~10 MB raw)**: Each query hits BigQuery's 10 MB billing floor, keeping a 22-query TPC-H run well under 0.1% of the 1 TB monthly free tier.
- **SF 1 (~1 GB raw)**: Columnar storage reads only referenced columns, keeping a full 22-query TPC-H power run in the low-gigabyte range and comfortably inside the 1 TB free tier.
- **SF 10 to SF 100 (10 to 100 GB raw)**: Multi-query loops can scan hundreds of gigabytes to low terabytes; set `maximum_bytes_billed` and daily `QueryUsagePerDay` quotas before running[^4].

Exact bytes billed depend on BigQuery's columnar compression, partitioning, and clustering. Check `total_bytes_billed` in BigQuery's `INFORMATION_SCHEMA.JOBS` audit view at SF 1 before projecting SF 10 spend.

---

## Install BenchBox and configure Google Cloud credentials

Install the BigQuery extra and run the interactive setup wizard (or verify drivers via MCP with `check_dependencies(platform="bigquery")`):

```bash
uv add "benchbox[bigquery]"
uv run benchbox setup --platform bigquery
```

Or export environment variables directly. Note the exact variable name: BenchBox reads `BIGQUERY_PROJECT` (not `GCP_PROJECT_ID`):

```bash
export BIGQUERY_PROJECT="your-project-id"
export BIGQUERY_DATASET="benchbox"
export BIGQUERY_LOCATION="US"
export BIGQUERY_STORAGE_BUCKET="your-staging-bucket"

# Authenticate with local Google Cloud CLI credentials (Application Default Credentials)
gcloud auth application-default login
# Or point to a service account key file:
# export GOOGLE_APPLICATION_CREDENTIALS="/path/to/service-account-key.json"
```

---

## Run TPC-H on BigQuery

Preview locally at $0, validate at SF 0.01, then run SF 1 (and compare against an optional SF 10 or tuned run; disable or account for BigQuery's query result cache when comparing repeated runs on the same dataset):

```bash
# Preview locally
uv run benchbox run --platform bigquery --benchmark tpch --scale 0.01 --dry-run ./preview

# Validate SF 0.01
uv run benchbox run --platform bigquery --benchmark tpch --scale 0.01 \
  --acknowledge-billable-platform --output ./benchmark_runs/bigquery-sf001

# Baseline SF 1
uv run benchbox run --platform bigquery --benchmark tpch --scale 1 \
  --acknowledge-billable-platform --output ./benchmark_runs/bigquery-sf1

# Optional subset for targeted tuning checks
uv run benchbox run --platform bigquery --benchmark tpch --scale 1 \
  --queries Q1,Q6,Q14,Q19 --acknowledge-billable-platform \
  --output ./benchmark_runs/bigquery-sf1-subset

# Compare two saved runs (for example, SF 0.01 vs SF 1 or untuned vs partitioned datasets)
uv run benchbox compare \
  ./benchmark_runs/bigquery-sf001/<result>.json \
  ./benchmark_runs/bigquery-sf1/<result>.json
```

---

## Avoid BigQuery scan-cost traps

- **`LIMIT` does not lower bytes billed**: `LIMIT 100` truncates returned rows, not bytes scanned. Select only needed columns, filter on partitioned columns, and check ad-hoc queries with `bq query --dry_run`[^4].
- **Unguarded 1 TB/month free allowance**: Set `QueryUsagePerDay` in Cloud Console (configured in MiB) and pass `maximum_bytes_billed` before scaling past SF 10[^4].
- **Shared Google Cloud projects**: Other Compute Engine or storage workloads draw from the same $300 credit pool. Isolate benchmarks in a dedicated GCP project with its own budget alert.
- **Mismatched bucket and dataset regions**: Keep `BIGQUERY_LOCATION` and your staging bucket in the same region (for example, both `US`) to avoid load failures or transfer fees.

### Record bytes billed and delete large tables

Query `INFORMATION_SCHEMA.JOBS` to record actual `total_bytes_billed` beside your saved JSON result files, and delete SF 10+ tables and Cloud Storage staging files to stay inside the 10 GB free storage allowance.

---

## References

[^1]: [Google Cloud Free](https://cloud.google.com/free) - Google Cloud Documentation
[^2]: [BigQuery Pricing](https://cloud.google.com/bigquery/pricing) - Google Cloud Documentation
[^3]: [BigQuery Sandbox](https://cloud.google.com/bigquery/docs/sandbox) - Google Cloud Documentation
[^4]: [BigQuery Cost Best Practices](https://cloud.google.com/bigquery/docs/best-practices-costs) - Google Cloud Documentation

---

*Questions or feedback? [Open an issue](https://github.com/BenchBox-dev/BenchBox/issues) or join the discussion.*
