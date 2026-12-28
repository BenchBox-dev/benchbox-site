---
blogpost: true
date: [TODO: set on publication]
author: Joe Harris
series: free-trial-benchmarking
post_number: 10
type: tutorial
tags: [benchmarking, benchbox, tutorial, athena, aws, free-trial]
meta_description: "Benchmark Amazon Athena with BenchBox using AWS Free Plan credits, Parquet tables, enforced workgroup byte cutoffs with OutputLocation, and four-pass scan budgeting."
hold: "Pending live vendor verification and real BenchBox runs (2027 schedule)"
---

# Free trial benchmarking: Amazon Athena

Amazon Athena has no standalone free trial, so new AWS accounts can apply up to $200 in 6-month AWS Free Plan credits toward Athena's $5/TiB query billing. Store tables in Parquet and enforce a workgroup byte cutoff with an explicit `OutputLocation`.

**TL;DR**: New AWS Free Plan accounts get up to $200 in credits over 6 months ($100 at sign-up plus up to $100 for qualifying activities). Create a bounded Athena workgroup, configure staging via `benchbox setup`, pass `--platform-option compute_resource=benchbox`, and measure full four-pass scan volume at SF 1 before scaling.

> [!NOTE]
> Verify current AWS Free Plan service eligibility and regional Athena pricing on AWS documentation before signing up. Shared installation and result workflows live in the [series introduction](00-series-intro.md).

---

## Check AWS Free Plan credits and Athena billing

- **AWS Free Plan credits**: Up to $200 for new AWS accounts over 6 months, shared across eligible services[^4].
- **Athena SQL pricing**: $5.00 per TiB (`1,048,576 MiB`) scanned, rounded up to the nearest MB, with a **10 MB minimum per query**; DDL statements are free, while S3 storage bills separately[^1].
- **After credits or 6 months expire**: A standalone Free Plan account **closes** rather than switching automatically to pay-as-you-go billing (with a 90-day window to reopen by upgrading to Paid)[^4]. On a Paid Plan account, queries bill pay-as-you-go with no automatic cap unless you enforce workgroup cutoffs and AWS Budgets alerts[^2].

---

## Budget scans across all four default passes

At $5.00/TiB, the 10 MB minimum costs ~$0.00005 per query, 1 GiB costs ~$0.0049, and 1 TiB costs $5.00. Keep tables in compressed Parquet (BenchBox's Athena default) rather than CSV so Athena reads only referenced columns[^3].

BenchBox runs **one warm-up and three measured passes by default** (up to 88 query executions for 22-query TPC-H). Check Athena's `DataScannedInBytes` across the full SF 1 run before projecting SF 10 spend.

---

## Install BenchBox and configure Athena and S3

Grant your IAM principal scoped permissions for Athena queries (`athena:StartQueryExecution`, `athena:GetQueryExecution`, `athena:GetQueryResults`, `athena:GetWorkGroup`), Glue Data Catalog management on your benchmark databases (`glue:CreateDatabase`, `glue:GetDatabase`, `glue:CreateTable`, `glue:GetTable`, `glue:DeleteTable`, `glue:DeleteDatabase`), and S3 read/write access limited to your dedicated benchmark bucket.

Create an S3 bucket in your Athena region (`aws s3 mb s3://your-benchmark-bucket --region us-east-1`), prefer `AWS_PROFILE` over static access keys, install the Athena extra, and run `benchbox setup --platform athena` to save your region, workgroup, and S3 staging path:

```bash
uv add "benchbox[athena]"
uv run benchbox setup --platform athena
```

---

## Run TPC-H on Amazon Athena

### Create a bounded workgroup with an explicit OutputLocation

When `EnforceWorkGroupConfiguration` is `true`, Athena requires `ResultConfiguration.OutputLocation` inside the workgroup definition (otherwise queries fail). Set a 10 GiB (`10,737,418,240` bytes, ~$0.05 max) per-query cutoff[^2]:

```bash
aws athena create-work-group \
  --name benchbox \
  --configuration '{
    "ResultConfiguration": {
      "OutputLocation": "s3://your-benchmark-bucket/athena-results/"
    },
    "BytesScannedCutoffPerQuery": 10737418240,
    "EnforceWorkGroupConfiguration": true,
    "PublishCloudWatchMetricsEnabled": true
  }' \
  --description "BenchBox benchmarking with 10 GiB per-query scan limit"
```

### Preview locally, validate at SF 0.01, and run SF 1

Select your guarded workgroup with `--platform-option compute_resource=benchbox` and point staging at your S3 bucket with `--platform-option s3_staging_dir=...` (BenchBox automatically names the Glue database from the benchmark and scale factor; `database` is not a CLI `--platform-option` key):

```bash
# Preview locally at $0
uv run benchbox run --platform athena --benchmark tpch --scale 0.01 \
  --platform-option compute_resource=benchbox \
  --platform-option s3_staging_dir=s3://your-benchmark-bucket/athena-staging/ \
  --dry-run ./preview

# Validate SF 0.01
uv run benchbox run --platform athena --benchmark tpch --scale 0.01 \
  --platform-option compute_resource=benchbox \
  --platform-option s3_staging_dir=s3://your-benchmark-bucket/athena-staging/ \
  --phases generate,load,power --acknowledge-billable-platform \
  --output ./benchmark_runs/athena-sf001

# Baseline SF 1 (Parquet default)
uv run benchbox run --platform athena --benchmark tpch --scale 1 \
  --platform-option compute_resource=benchbox \
  --platform-option s3_staging_dir=s3://your-benchmark-bucket/athena-staging/ \
  --phases generate,load,power --acknowledge-billable-platform \
  --output ./benchmark_runs/athena-sf1-untuned
```

Compare two saved runs only at matching scale factors (for example, untuned vs partitioned SF 1):

```bash
uv run benchbox compare \
  ./benchmark_runs/athena-sf1-untuned/results/*.json \
  ./benchmark_runs/athena-sf1-tuned/results/*.json
```

(If you also run SF 10 after verifying SF 1 `DataScannedInBytes`, inspect the SF 10 result JSON separately rather than passing mismatched scales to `benchbox compare`.)

---

## Avoid Athena scan-cost and cleanup traps

- **CSV instead of Parquet**: Always keep benchmark tables in compressed Parquet and partition large date-filtered tables[^3].
- **`SELECT * ... LIMIT 10`**: `LIMIT` does not reduce bytes scanned on unpartitioned columns; project only needed columns and filter on partition keys[^3].
- **No daily aggregate cap**: Athena caps individual queries only[^2]; pair your workgroup cutoff with an AWS Budget alert.
- **Leftover S3 data and Glue metadata**: Archive your local JSON result files, delete only your benchmark S3 prefixes, then verify the exact Glue database name BenchBox created (`aws glue get-databases --query 'DatabaseList[].Name'`) before dropping it (`DROP DATABASE <benchbox_db_name> CASCADE;`):

```bash
aws s3 rm s3://your-benchmark-bucket/athena-staging/ --recursive
aws s3 rm s3://your-benchmark-bucket/athena-results/ --recursive
```

---

## References

[^1]: [Amazon Athena Pricing](https://aws.amazon.com/athena/pricing/) - AWS Documentation
[^2]: [Amazon Athena Workgroups](https://docs.aws.amazon.com/athena/latest/ug/workgroups.html) - AWS Documentation
[^3]: [Top 10 Performance Tuning Tips for Amazon Athena](https://docs.aws.amazon.com/athena/latest/ug/performance-tuning.html) - AWS Documentation
[^4]: [AWS Free Tier](https://aws.amazon.com/free/) and [AWS Free Tier FAQs](https://aws.amazon.com/free/free-tier-faqs/) - AWS Documentation
