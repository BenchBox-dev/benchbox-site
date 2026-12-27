---
blogpost: true
date: [TODO: set on publication]
author: Joe Harris
series: free-trial-benchmarking
post_number: 10
type: tutorial
tags: [benchmarking, benchbox, tutorial, athena, aws, free-trial]
meta_description: "Benchmark Amazon Athena with BenchBox using AWS Free Plan credits, Parquet tables, enforced workgroup byte cutoffs with OutputLocation, and exact per-TB math."
hold: "Pending live vendor verification and real BenchBox runs (2027 schedule)"
---

# Free trial benchmarking: Amazon Athena

> Amazon Athena has no standalone free trial, so new AWS accounts can apply up to $200 in 6-month AWS Free Plan credits toward Athena's $5/TB query billing. Store tables in Parquet and enforce a workgroup byte cutoff so every query stays bounded.

**TL;DR**: New AWS accounts get up to $200 in Free Plan credits over 6 months ($100 at sign-up plus up to $100 for qualifying activities), applicable to eligible services. Athena bills $5.00 per TB (1 TiB = 1,048,576 MiB) scanned with a 10 MB minimum per query. Store TPC-H tables in Parquet, create an enforced Athena workgroup (including `OutputLocation`), and validate at SF 0.01 before scaling.

> [!NOTE]
> Verify current AWS Free Plan service eligibility and regional Athena pricing on AWS documentation before signing up. For shared BenchBox installation, MCP setup, and comparison workflows, see the [series introduction](00-series-intro.md).

---

## Check AWS Free Plan credits and Athena billing

- **AWS Free Plan credits**: Up to $200 for new AWS accounts over 6 months, shared across eligible services (existing accounts should check the Credits page in the AWS Billing console)[^4].
- **Athena SQL pricing**: $5.00 per TB (1 TiB) scanned, rounded up to the nearest MB, with a **10 MB minimum per query**; DDL statements are free, while S3 storage bills separately[^1].
- **After credits expire**: Queries bill pay-as-you-go with no automatic stop unless you enforce workgroup cutoffs and AWS Budgets alerts[^2].

---

## Estimate per-TB scan costs and use Parquet

At $5.00 per TiB (`1,048,576 MiB`):

- **10 MB minimum**: `~$0.00005` per query (`~$0.0011` across 22 queries)
- **1 GiB scanned**: `~$0.0049`
- **50 GiB scanned**: `~$0.24`
- **1 TiB scanned**: `$5.00`

TPC-H SF 1 is ~1 GB raw (~230-350 MiB in compressed Parquet across 8 tables), so a full 22-query SF 1 Parquet run scans only low gigabytes. Uncompressed CSV forces Athena to scan every column on every query, multiplying scan volume and cost[^3].

---

## Install BenchBox and configure Athena and S3

Ensure your AWS IAM user or role holds `athena:*`, `glue:*` (for AWS Glue Data Catalog, which stores Athena's table schemas), and `s3:*` on your staging bucket. Install the Athena extra and run the setup wizard (or verify drivers via MCP with `check_dependencies(platform="athena")`):

```bash
uv add "benchbox[athena]"
uv run benchbox setup --platform athena
```

Create an S3 bucket in your Athena region (`aws s3 mb s3://your-benchmark-bucket --region us-east-1`), prefer `AWS_PROFILE` over static access keys, and export the Athena environment variables (pass the Glue database name via `--platform-option database=benchbox`; BenchBox does not read `ATHENA_DATABASE` or `ATHENA_DATA_BUCKET`):

```bash
export AWS_PROFILE="your-aws-profile"
export AWS_DEFAULT_REGION="us-east-1"

export ATHENA_S3_STAGING_DIR="s3://your-benchmark-bucket/athena-staging/"
export ATHENA_S3_OUTPUT_LOCATION="s3://your-benchmark-bucket/athena-results/"
export ATHENA_WORKGROUP="benchbox"
```

---

## Run TPC-H on Amazon Athena

### Create a bounded workgroup with an explicit OutputLocation

When `EnforceWorkGroupConfiguration` is `true`, Athena requires `ResultConfiguration.OutputLocation` inside the workgroup definition (otherwise queries fail and client-side `ATHENA_S3_OUTPUT_LOCATION` is ignored). Set a 10 GiB (`10,737,418,240` bytes, ~$0.05 max) per-query cutoff[^2]:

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

### Preview locally and validate at SF 0.01

```bash
uv run benchbox run --platform athena --benchmark tpch --scale 0.01 \
  --platform-option database=benchbox --dry-run ./preview

uv run benchbox run --platform athena --benchmark tpch --scale 0.01 \
  --platform-option database=benchbox --acknowledge-billable-platform \
  --output ./benchmark_runs/athena-sf001
```

### Run SF 1 baseline and optional SF 10

```bash
# Baseline SF 1 (Parquet default)
uv run benchbox run --platform athena --benchmark tpch --scale 1 \
  --platform-option database=benchbox --acknowledge-billable-platform \
  --output ./benchmark_runs/athena-sf1

# Optional SF 10 after verifying SF 1 DataScannedInBytes
uv run benchbox run --platform athena --benchmark tpch --scale 10 \
  --platform-option database=benchbox --acknowledge-billable-platform \
  --output ./benchmark_runs/athena-sf10

# Compare saved runs
uv run benchbox compare \
  ./benchmark_runs/athena-sf1/<result>.json \
  ./benchmark_runs/athena-sf10/<result>.json
```

Pass `--queries Q1,Q6,Q12,Q14` for targeted checks.

---

## Avoid Athena scan-cost and S3 cleanup traps

- **CSV instead of Parquet**: Always keep benchmark tables in compressed Parquet (BenchBox's Athena default) and partition large date-filtered tables[^3].
- **`SELECT * ... LIMIT 10`**: `LIMIT` does not reduce bytes scanned on unpartitioned columns; project only needed columns and filter on partition keys[^3].
- **No daily aggregate cap**: Athena caps individual queries only[^2]; pair your workgroup cutoff with an AWS Budget alert.
- **Leftover S3 data and Glue metadata**: Delete staging and query-result prefixes as soon as you archive your local JSON result files, and drop the temporary Glue database (`DROP DATABASE benchbox CASCADE;`):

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

---

*Questions or feedback? [Open an issue](https://github.com/BenchBox-dev/BenchBox/issues) or join the discussion.*
