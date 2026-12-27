---
blogpost: true
date: [TODO: set on publication]
author: Joe Harris
series: free-trial-benchmarking
post_number: 5
type: tutorial
tags: benchmarking, benchbox, tutorial, redshift, aws, free-trial
meta_description: "How to benchmark Amazon Redshift Serverless during its 90-day $300 trial with BenchBox v0.6.0, RPU usage limits, and S3 COPY staging."
hold: "Pending live vendor verification and real BenchBox runs (2027 schedule)"
---

# Free trial benchmarking: Redshift Serverless

> Amazon Redshift Serverless offers a 90-day, $300 trial window for first-time users. Configure daily RPU-hour usage limits first, start at the minimum base capacity, and stage TPC-H data cleanly in S3.

**TL;DR**: Redshift Serverless offers $300 in credits over 90 days for eligible first-time users (verify current terms and minimum base RPU before sign-up). Compute bills per second in RPU-hours with a 60-second minimum, and open transactions keep capacity active. Set daily usage limits before your first benchmark run.

> [!NOTE]
> Trial credits, regional RPU rates, and minimum base RPU capacity (4 vs. 8 RPU by region) require live verification on AWS documentation before publication. Measured BenchBox v0.6.0 timings will be recorded before lifting the hold.

---

## What you get

**Trial planning figures (verify on AWS documentation[^1][^2]):**

- **Credits**: $300 for eligible first-time Redshift Serverless users
- **Duration**: 90 days
- **Billing unit**: RPU-hours (Redshift Processing Units), billed per second with a 60-second minimum when queries run; idle workgroups auto-pause compute[^2]
- **Regional rates (planning figures)**: Rates vary by AWS region (for example, US East/West lower than EU or South America); check the current AWS Redshift pricing page before selecting a region[^2]

**When the trial ends[^1]:**

Usage beyond the $300 credit or 90-day window bills at standard on-demand RPU-hour and storage rates unless usage limits halt queries or you delete the workgroup.

---

## Explore with MCP

Before launching cloud runs, connect `benchbox-mcp` to your AI assistant:

1. **Check drivers:** Call `check_dependencies(platform="redshift")` to verify `redshift-connector`, `boto3`, and `cloudpathlib`.
2. **Inspect benchmark scope:** Call `get_benchmark_info(benchmark="tpch")` to review the 8 tables and 22 queries.
3. **Preview without spending credits:** Call `run_benchmark(platform="redshift", benchmark="tpch", scale_factor=0.01, dry_run=true)` or run `--dry-run ./preview` from the CLI.

---

## The game plan

### RPU sizing and cost math

Workgroup compute cost scales linearly with active RPU capacity and query duration:

```text
Compute cost = (active_seconds / 3600) * active_RPUs * regional_RPU_hour_rate
```

Starting at the lowest base capacity supported in your region (check whether 4 RPU or 8 RPU is the current minimum in your chosen region) keeps validation runs inexpensive, while avoiding the higher default base capacity (such as 128 RPU) prevents accidental burn during setup debugging.

### Scaling progression across 90 days

1. **Configure daily usage limits** (`create-usage-limit` with `--breach-action deactivate`) before running any query[^3].
2. **SF 0.01 at minimum base RPU**: Verify S3 staging, IAM role permissions for `COPY`, schema creation, and 22/22 validation.
3. **SF 1 at minimum base RPU**: Collect a baseline JSON result file.
4. **SF 1 at higher base RPU (for example, 32 RPU)**: Measure capacity scaling on the same dataset.
5. **SF 10**: Run once your SF 1 RPU-hour consumption confirms headroom inside the remaining trial credits.

---

## BenchBox setup

### Install the Redshift extra

```bash
uv add "benchbox[redshift]"
```

### Configure credentials

Run the interactive setup wizard:

```bash
uv run benchbox setup --platform redshift
```

Or export the environment variables BenchBox reads in `v0.6.0`:

```bash
# Redshift Serverless workgroup
export REDSHIFT_HOST="your-workgroup.123456789012.us-east-1.redshift-serverless.amazonaws.com"
export REDSHIFT_PORT="5439"
export REDSHIFT_DATABASE="dev"
export REDSHIFT_USERNAME="admin"
export REDSHIFT_PASSWORD="your-password"
export REDSHIFT_SCHEMA="public"

# S3 staging and IAM role for COPY
export REDSHIFT_S3_BUCKET="your-benchmark-bucket"
export REDSHIFT_IAM_ROLE="arn:aws:iam::123456789012:role/RedshiftS3Access"

# AWS credentials and region
export AWS_ACCESS_KEY_ID="your-access-key"
export AWS_SECRET_ACCESS_KEY="your-secret-key"
export AWS_DEFAULT_REGION="us-east-1"
```

Note the exact variable names: BenchBox reads `REDSHIFT_USERNAME` (not `REDSHIFT_USER`) and `AWS_DEFAULT_REGION` (not `AWS_REGION`).

Create the S3 staging bucket in the same region as your workgroup:

```bash
aws s3 mb s3://your-benchmark-bucket --region us-east-1
```

---

## Running the benchmarks

### Step 1: Set a daily usage limit first

Use the AWS CLI to set a hard daily RPU-hour limit with `deactivate` as the breach action[^3]:

```bash
aws redshift-serverless create-usage-limit \
  --resource-arn "arn:aws:redshift-serverless:us-east-1:123456789012:workgroup/your-workgroup-id" \
  --usage-type serverless-compute \
  --amount 10 \
  --period daily \
  --breach-action deactivate
```

### Step 2: Dry run locally

```bash
uv run benchbox run --platform redshift --benchmark tpch --scale 0.01 --dry-run ./preview
```

### Step 3: Validate at SF 0.01

```bash
uv run benchbox run --platform redshift --benchmark tpch --scale 0.01 \
  --acknowledge-billable-platform \
  --output ./benchmark_runs/redshift-sf001
```

### Step 4: Baseline at SF 1 and compare capacity

```bash
# Baseline at starting base RPU
uv run benchbox run --platform redshift --benchmark tpch --scale 1 \
  --acknowledge-billable-platform \
  --output ./benchmark_runs/redshift-sf1-base

# After updating base capacity via AWS Console or CLI:
uv run benchbox run --platform redshift --benchmark tpch --scale 1 \
  --acknowledge-billable-platform \
  --output ./benchmark_runs/redshift-sf1-32rpu
```

To run a focused subset of queries, pass `--queries Q2,Q9,Q21`.

---

## Reproducing and comparing

Compare saved runs from the CLI:

```bash
uv run benchbox compare \
  ./benchmark_runs/redshift-sf1-base/<result>.json \
  ./benchmark_runs/redshift-sf1-32rpu/<result>.json
```

Or inspect them via MCP with `get_results` and `analyze_results`. Measured Redshift Serverless SF 0.01, SF 1, and SF 10 timings and RPU-hour totals will be recorded after verified live runs.

---

## Trial traps to avoid

### 1. Leaving transactions open

**The trap**: An uncommitted manual transaction keeps the workgroup active and consuming RPUs even when no queries are running.

**The fix**: Always close manual transactions with `COMMIT;` or `ROLLBACK;` and check active queries in the Redshift Serverless console if compute stays billed.

### 2. Running without a usage limit

**The trap**: Without a `create-usage-limit` cap, a runaway loop or high base capacity can burn credits rapidly.

**The fix**: Configure a daily `serverless-compute` limit with `--breach-action deactivate` before running any benchmark[^3].

### 3. Leaving default high base capacity unchanged

**The trap**: Starting at 128 RPU burns credits much faster per minute than minimum base capacity while you are still debugging setup.

**The fix**: Lower base capacity (and set max capacity appropriately) in the workgroup settings before SF 0.01 validation.

### 4. Picking a higher-rate AWS region

**The trap**: RPU-hour rates differ across regions[^2]; choosing a more expensive region reduces the total runs your $300 credit covers.

**The fix**: Pick a lower-cost region such as US East unless data residency or latency requires another region, and keep your S3 staging bucket in that same region.

### Cleanup checklist before the trial ends

- [ ] Archive all JSON result files from your `--output` directory
- [ ] Record RPU-hour consumption from the Redshift Serverless usage dashboard
- [ ] Delete S3 staging data (`aws s3 rm s3://your-benchmark-bucket --recursive`) to stop S3 storage charges
- [ ] Delete the Redshift Serverless workgroup and namespace if you are not continuing on paid billing

---

## Summary

1. Install `benchbox[redshift]` and configure `REDSHIFT_USERNAME`, `AWS_DEFAULT_REGION`, and S3 staging credentials (or run `benchbox setup --platform redshift`).
2. Create a daily RPU-hour usage limit with `--breach-action deactivate` before your first run.
3. Lower base capacity before validating at SF 0.01, then scale compute and scale factor one step at a time.
4. Clean up S3 staging objects and delete the workgroup before the 90-day trial expires if not continuing.

---

## References

[^1]: [Redshift Free Trial](https://aws.amazon.com/redshift/free-trial/) - AWS Documentation
[^2]: [Redshift Serverless Billing](https://docs.aws.amazon.com/redshift/latest/mgmt/serverless-billing.html) - AWS Documentation
[^3]: [Setting Usage Limits in Redshift Serverless](https://docs.aws.amazon.com/redshift/latest/mgmt/serverless-workgroup-max-rpu.html) - AWS Documentation

---

*Questions or feedback? [Open an issue](https://github.com/BenchBox-dev/BenchBox/issues) or join the discussion.*
