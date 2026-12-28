---
blogpost: true
date: [TODO: set on publication]
author: Joe Harris
series: free-trial-benchmarking
post_number: 3
type: tutorial
tags: [benchmarking, benchbox, tutorial, bigquery, gcp, free-trial]
meta_description: "Benchmark Google BigQuery with BenchBox using the $300 Google Cloud trial and 1 TiB/month free query tier while tracking bytes billed and setting byte caps."
hold: "Pending live vendor verification and real BenchBox runs (2027 schedule)"
---

# Free trial benchmarking: BigQuery

BigQuery pairs $300 in 90-day Google Cloud trial credits with an ongoing 1 TiB/month free query allowance. Small validation runs stay inside the free tier because on-demand pricing bills bytes scanned rather than runtime.

**TL;DR**: BigQuery gives new GCP accounts $300 for 90 days plus 1 TiB/month of queries and 10 GiB of active storage ongoing. On-demand pricing ($6.25/TiB US multi-region list) enforces a 10 MB minimum per referenced table and per query; measure full four-pass billed bytes at SF 1 before scaling up.

> [!NOTE]
> Verify current Google Cloud trial credits, free-tier allowances, and regional on-demand rates before signing up. Shared installation and result workflows live in the [series introduction](00-series-intro.md).

---

## Check BigQuery trial credits and free-tier quotas

- **Google Cloud trial credits**: $300 shared across GCP services for 90 days[^1].
- **Ongoing free tier**: 1 TiB of query data processed and 10 GiB active storage per month, continuing after the $300 credit expires[^2].
- **BigQuery Sandbox**: Available without a credit card, subject to 60-day table expiration and no `UPDATE`/`DELETE`/`MERGE` statements (DML) or streaming inserts[^3] (confirm whether your chosen benchmark requires DML before relying on Sandbox).

---

## Budget bytes scanned across all four default passes

BigQuery on-demand bills logical bytes read from referenced columns (minimum **10 MB per referenced table and per query**, rounded up to the nearest MB)[^2]. Even on tiny datasets, a multi-table join references several tables and therefore bills at least 10 MB per referenced table (for example, 40 MB for a four-table join).

BenchBox runs **one warm-up and three measured passes by default** (up to 88 query executions for 22-query TPC-H). Measure actual `total_bytes_billed` in `INFORMATION_SCHEMA.JOBS` across the full SF 1 run before projecting SF 10 or SF 100 spend.

---

## Install BenchBox and configure Google Cloud credentials

Install the BigQuery extra, authenticate Google Cloud, and save your BenchBox BigQuery settings:

```bash
uv add "benchbox[bigquery]"
```

Choose one supported Google Cloud authentication path:

- **Application Default Credentials (local developer)**: run `gcloud auth application-default login`.
- **Service account key (CI or headless host)**: export `GOOGLE_APPLICATION_CREDENTIALS=/path/to/key.json`.

Then run `uv run benchbox setup --platform bigquery` to save your `project_id`, `dataset_id`, `location`, and Cloud Storage staging bucket in `~/.benchbox/credentials.yaml` (pass `--platform-option storage_bucket=...` to override the staging bucket for a single run).

---

## Run TPC-H on BigQuery

Preview locally at $0, validate SF 0.01, then baseline SF 1:

```bash
# Preview locally
uv run benchbox run --platform bigquery --benchmark tpch --scale 0.01 --dry-run ./preview

# Validate SF 0.01
uv run benchbox run --platform bigquery --benchmark tpch --scale 0.01 \
  --phases generate,load,power --acknowledge-billable-platform \
  --output ./benchmark_runs/bigquery-sf001

# Baseline SF 1
uv run benchbox run --platform bigquery --benchmark tpch --scale 1 \
  --phases generate,load,power --acknowledge-billable-platform \
  --output ./benchmark_runs/bigquery-sf1
```

If you later record a second SF 1 run with a different table layout (such as partitioned or clustered tables in a separate output directory, with result caching disabled), compare the two matching-scale JSON files under `<output-dir>/results/*.json` with `uv run benchbox compare`. Do not pass mismatched scale factors (such as SF 0.01 vs SF 1) to `benchbox compare`.

---

## Avoid BigQuery scan-cost traps

- **`LIMIT` does not lower bytes billed**: `LIMIT 100` truncates returned rows, not bytes scanned on unclustered tables. Select only needed columns, filter on partitioned columns, and dry-run ad-hoc queries with `bq query --dry_run`[^4].
- **Unguarded 1 TiB/month free allowance**: Lower `QueryUsagePerDay` in Cloud Console (**enter TiB**, for example `0.48828125` TiB for 500 GiB, not MiB) before scaling past SF 1, and use Python's `BigQueryAdapter(maximum_bytes_billed=...)` when you need a per-job ceiling[^4].
- **Shared GCP projects and region mismatches**: Isolate benchmarks in a dedicated GCP project so other workloads do not drain the $300 credit pool, and keep your BigQuery dataset and Cloud Storage staging bucket in the same region (for example, both `US`).

### Record bytes billed and delete large tables

Query `INFORMATION_SCHEMA.JOBS` to record actual `total_bytes_billed` beside your saved JSON result files, and delete SF 10+ tables and Cloud Storage staging files to stay inside the 10 GiB free storage allowance.

---

## References

[^1]: [Google Cloud Free](https://cloud.google.com/free) - Google Cloud Documentation
[^2]: [BigQuery Pricing](https://cloud.google.com/bigquery/pricing) - Google Cloud Documentation
[^3]: [BigQuery Sandbox](https://cloud.google.com/bigquery/docs/sandbox) - Google Cloud Documentation
[^4]: [BigQuery Cost Best Practices](https://cloud.google.com/bigquery/docs/best-practices-costs) - Google Cloud Documentation
