---
blogpost: true
date: [TODO: set on publication]
author: Joe Harris
series: free-trial-benchmarking
post_number: 10
type: tutorial
tags: benchmarking, benchbox, tutorial, athena, aws, free-trial
meta_description: "How to benchmark Amazon Athena with BenchBox v0.6.0 using AWS Free Plan credits, Parquet tables, workgroup scan limits, and exact per-TB math."
hold: "Pending live vendor verification and real BenchBox runs (2027 schedule)"
---

# Free trial benchmarking: Amazon Athena

> Amazon Athena has no standalone free trial, but new AWS accounts can apply up to $200 in 6-month AWS Free Plan credits toward Athena's $5/TB query billing. Use Parquet tables and enforce a workgroup byte cutoff so every query stays bounded.

**TL;DR**: New AWS accounts receive up to $200 in Free Plan credits valid for 6 months ($100 at sign-up plus up to $100 for completing activities, verified 2026-12-20). Athena bills $5.00 per TB scanned with a 10 MB minimum per query and has no Athena-specific free tier. Store TPC-H data in Parquet, configure `BytesScannedCutoffPerQuery` on a dedicated workgroup, and validate at SF 0.01 before scaling.

> [!NOTE]
> AWS Free Plan credit structure ($200 over 6 months) was verified on 2026-12-20 against AWS Free Tier pages. Athena per-TB rates, Free Plan service eligibility limits, and real BenchBox v0.6.0 bytes-scanned measurements require live verification right before publication.

---

## What you get

**Free Plan and Athena pricing details (verified 2026-12-20 for Free Plan[^4]; verify Athena rates on AWS pricing[^1]):**

- **Dedicated Athena trial**: None
- **AWS Free Plan credits**: Up to $200 for new AWS accounts ($100 at sign-up plus up to $100 more for completing activities), expiring 6 months after account creation and shared across eligible AWS services[^4]. Existing accounts created before the new sign-up experience should check the Credits page in the AWS Billing console.
- **Athena-specific free tier**: None (every DML query incurs query charges)
- **Athena SQL pricing**: $5.00 per TB scanned, 10 MB minimum charge per query ($0.00005 per 10 MB minimum), DDL statements free, S3 storage billed separately[^1]

**When credits expire:**

Queries continue at standard pay-as-you-go rates ($5.00/TB scanned) with no automatic stop unless you configure Athena workgroup cutoffs and AWS Budgets alerts[^2].

---

## Explore with MCP

Before running queries against S3, connect `benchbox-mcp` to your AI assistant:

1. **Check drivers:** Call `check_dependencies(platform="athena")` to confirm `pyathena` and `boto3` are installed.
2. **Inspect benchmark metadata:** Call `get_benchmark_info(benchmark="tpch")` to review the 8 tables and 22 queries.
3. **Preview without scanning S3:** Call `run_benchmark(platform="athena", benchmark="tpch", scale_factor=0.01, dry_run=true)` or run `--dry-run ./preview` from the CLI.

---

## The game plan

### Exact per-TB math (do not mix MB and GB)

At $5.00 per TB (1,000,000 MB decimal, or 1,048,576 MiB binary):

- **10 MB minimum per query**: `0.00001 TB * $5.00 = $0.00005` per query (`$0.0011` across 22 queries)
- **50 MB scanned**: `0.00005 TB * $5.00 = $0.00025` (a quarter of a tenth of a cent, not $0.25)
- **1 GB scanned**: `0.001 TB * $5.00 = $0.005` (half a cent)
- **50 GB scanned**: `0.05 TB * $5.00 = $0.25`
- **1 TB scanned**: `$5.00`

Because TPC-H SF 1 is ~1 GB uncompressed (~230-350 MB in compressed Parquet across all 8 tables), scanning compressed Parquet across all 22 TPC-H queries at SF 1 scans low gigabytes (costing pennies, not dollars). Storing tables in uncompressed CSV instead of Parquet forces full-row scans across every column and multiplies both bytes scanned and cost[^3].

### Scaling progression

1. **Create a bounded Athena workgroup** (`BytesScannedCutoffPerQuery` with `EnforceWorkGroupConfiguration=true`) before running any query[^2].
2. **SF 0.01**: Confirm IAM credentials, S3 staging bucket, Glue Data Catalog database creation, and 22/22 validation.
3. **SF 1 (Parquet)**: Capture baseline timings and actual `DataScannedInBytes` per query.
4. **SF 10 (Parquet)**: Scale up after confirming actual bytes scanned at SF 1.

---

## BenchBox setup

### Install the Athena extra

```bash
uv add "benchbox[athena]"
```

### Configure credentials

Run the interactive setup wizard:

```bash
uv run benchbox setup --platform athena
```

Or export the environment variables BenchBox reads for Athena in `v0.6.0`:

```bash
# AWS credentials and region
export AWS_ACCESS_KEY_ID="your-access-key"
export AWS_SECRET_ACCESS_KEY="your-secret-key"
export AWS_DEFAULT_REGION="us-east-1"
# Or use a named profile:
# export AWS_PROFILE="your-profile"

# Athena staging and workgroup
export ATHENA_S3_STAGING_DIR="s3://your-benchmark-bucket/athena-staging/"
export ATHENA_S3_OUTPUT_LOCATION="s3://your-benchmark-bucket/athena-results/"
export ATHENA_WORKGROUP="benchbox"
```

Pass the Glue database name via `--platform-option database=benchbox` (or save it with `benchbox setup --platform athena`); BenchBox does not read `ATHENA_DATABASE` or `ATHENA_DATA_BUCKET` environment variables.

Create the S3 bucket in the same region as Athena:

```bash
aws s3 mb s3://your-benchmark-bucket --region us-east-1
```

---

## Running the benchmarks

### Step 1: Create a workgroup with a hard per-query byte cutoff

```bash
aws athena create-work-group \
  --name benchbox \
  --configuration '{
    "BytesScannedCutoffPerQuery": 10737418240,
    "EnforceWorkGroupConfiguration": true,
    "PublishCloudWatchMetricsEnabled": true
  }' \
  --description "BenchBox benchmarking with 10 GB per-query scan limit"
```

A 10 GB (`10,737,418,240` bytes) cutoff caps any single query at ~$0.05[^2].

### Step 2: Dry run locally

```bash
uv run benchbox run --platform athena --benchmark tpch --scale 0.01 \
  --platform-option database=benchbox \
  --dry-run ./preview
```

### Step 3: Validate at SF 0.01

```bash
uv run benchbox run --platform athena --benchmark tpch --scale 0.01 \
  --platform-option database=benchbox \
  --acknowledge-billable-platform \
  --output ./benchmark_runs/athena-sf001
```

### Step 4: Baseline at SF 1 (and reuse pre-generated data with `--output`)

```bash
# Baseline SF 1
uv run benchbox run --platform athena --benchmark tpch --scale 1 \
  --platform-option database=benchbox \
  --acknowledge-billable-platform \
  --output ./benchmark_runs/athena-sf1
```

To pre-generate data once and reuse the output directory across phases, pass `--output`:

```bash
uv run benchbox run --platform athena --benchmark tpch --scale 1 \
  --phases generate --output ./benchmark_runs/athena-sf1
uv run benchbox run --platform athena --benchmark tpch --scale 1 \
  --phases load,power --platform-option database=benchbox \
  --acknowledge-billable-platform --output ./benchmark_runs/athena-sf1
```

To inspect specific queries, pass `--queries Q1,Q6,Q12,Q14`.

---

## Reproducing and comparing

Compare saved runs from the CLI:

```bash
uv run benchbox compare \
  ./benchmark_runs/athena-sf1-csv/<result>.json \
  ./benchmark_runs/athena-sf1-parquet/<result>.json
```

Or inspect them via MCP with `get_results` and `analyze_results`. Measured Athena SF 0.01, SF 1, and SF 10 timings and actual `DataScannedInBytes` totals will be recorded after verified live runs.

---

## Trial traps to avoid

### 1. Querying uncompressed CSV instead of Parquet

**The trap**: Athena scans every column of a CSV file even when a query touches two columns[^3].

**The fix**: Store benchmark tables in compressed Parquet (the BenchBox default for Athena) and partition large date-filtered tables where appropriate.

### 2. Running `SELECT * ... LIMIT 10` on large tables

**The trap**: `LIMIT` does not stop Athena from scanning all columns referenced in `SELECT *`[^3].

**The fix**: Project only needed columns and filter on partition columns during ad-hoc checks.

### 3. Skipping workgroup cutoffs

**The trap**: Athena has no built-in daily aggregate spending cap; only per-query cutoffs halt runaway scans[^2].

**The fix**: Set `BytesScannedCutoffPerQuery` with `EnforceWorkGroupConfiguration: true` on your benchmark workgroup and pair it with an AWS Budget alert.

### 4. Leaving benchmark data and query outputs in S3

**The trap**: Athena query results and staged Parquet files accumulate ongoing S3 storage fees after benchmarking ends.

**The fix**: Delete staging and result prefixes once you archive your local BenchBox JSON result files:

```bash
aws s3 rm s3://your-benchmark-bucket/athena-staging/ --recursive
aws s3 rm s3://your-benchmark-bucket/athena-results/ --recursive
```

### Cleanup checklist before credits expire

- [ ] Copy all JSON result files from your `--output` directory
- [ ] Record actual bytes scanned from Athena query history or CloudWatch metrics
- [ ] Delete S3 staging and query-result objects
- [ ] Drop temporary Glue Data Catalog databases (`DROP DATABASE benchbox CASCADE`)

---

## Summary

1. Install `benchbox[athena]`, run `benchbox setup --platform athena` (or export `ATHENA_S3_STAGING_DIR`, `ATHENA_S3_OUTPUT_LOCATION`, `ATHENA_WORKGROUP`, and AWS credentials), and pass `--platform-option database=benchbox`.
2. Create an Athena workgroup with `BytesScannedCutoffPerQuery` enforced before your first query.
3. Keep data in Parquet and verify actual bytes scanned at SF 0.01 and SF 1 before moving to SF 10+.
4. Clean up S3 staging and result prefixes as soon as your JSON result files are archived.

---

## References

[^1]: [Amazon Athena Pricing](https://aws.amazon.com/athena/pricing/) - AWS Documentation
[^2]: [Amazon Athena Workgroups](https://docs.aws.amazon.com/athena/latest/ug/workgroups.html) - AWS Documentation
[^3]: [Top 10 Performance Tuning Tips for Amazon Athena](https://docs.aws.amazon.com/athena/latest/ug/performance-tuning.html) - AWS Documentation
[^4]: [AWS Free Tier](https://aws.amazon.com/free/) and [AWS Free Tier FAQs](https://aws.amazon.com/free/free-tier-faqs/) - AWS Documentation (retrieved 2026-12-20)

---

*Questions or feedback? [Open an issue](https://github.com/BenchBox-dev/BenchBox/issues) or join the discussion.*
