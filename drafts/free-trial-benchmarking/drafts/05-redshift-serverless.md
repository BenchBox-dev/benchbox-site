---
blogpost: true
date: [TODO: set on publication]
author: Joe Harris
series: free-trial-benchmarking
post_number: 5
type: tutorial
tags: [benchmarking, benchbox, tutorial, redshift, aws, free-trial]
meta_description: "Benchmark Amazon Redshift Serverless's 90-day $300 trial with BenchBox: cap daily RPU-hours, lower base capacity, configure S3 COPY staging, and compare RPUs."
hold: "Pending live vendor verification and real BenchBox runs (2027 schedule)"
---

# Free trial benchmarking: Redshift Serverless

> Amazon Redshift Serverless offers a 90-day, $300 trial billed in Redshift Processing Unit (RPU) hours. Lower base capacity from 128 RPU, set a daily `deactivate` usage cap first, and stage TPC-H data in S3.

**TL;DR**: Redshift Serverless offers $300 in credits over 90 days for eligible first-time users, billing compute per second in Redshift Processing Unit (RPU) hours (60-second minimum). Set a hard daily `deactivate` usage limit before your first run, lower base capacity to your region's minimum, and pass `--phases power` when comparing RPU sizes so you do not reload S3 data twice.

> [!NOTE]
> Verify current Redshift Serverless trial terms, regional RPU rates, and minimum base capacity (4 vs 8 RPU by region) on AWS documentation before signing up. For shared BenchBox installation, MCP setup, and comparison workflows, see the [series introduction](00-series-intro.md).

---

## Check Redshift Serverless trial credits and RPU billing

- **Credits and window**: $300 over 90 days for eligible first-time users[^1].
- **Architecture and billing**: A Redshift **workgroup** runs compute (billed per second in RPU-hours, 60-second minimum, auto-pausing when idle) against a **namespace** (databases and storage)[^2].
- **After 90 days or $300**: AWS bills standard regional RPU-hour and storage rates unless usage limits halt queries or you delete the workgroup and namespace[^1].

---

## Size base RPUs and pace your 90-day trial

Workgroup compute cost scales linearly with active RPUs and duration:

```text
Compute cost = (active_seconds / 3600) * active_RPUs * regional_RPU_hour_rate
```

Lower your workgroup from the default 128 RPU to your region's minimum (4 or 8 RPU) before validating setup. Debugging IAM or S3 errors at 128 RPU burns credits 16x to 32x faster than necessary.

---

## Install BenchBox and configure Redshift and S3

Install the Redshift extra and run the interactive setup wizard (or check drivers via MCP with `check_dependencies(platform="redshift")`):

```bash
uv add "benchbox[redshift]"
uv run benchbox setup --platform redshift
```

Before exporting variables, create an S3 staging bucket in the same region as your workgroup (`aws s3 mb s3://your-benchmark-bucket --region us-east-1`) and attach an AWS IAM role (`RedshiftS3Access`, granting read access on that bucket for Redshift's bulk `COPY` loader) to your Redshift Serverless namespace.

Prefer `AWS_PROFILE` (via `aws sso login` or named CLI profiles) over long-lived static AWS keys. Note the exact variable names: BenchBox reads `REDSHIFT_USERNAME` (not `REDSHIFT_USER`) and `AWS_DEFAULT_REGION` (not `AWS_REGION`):

```bash
export REDSHIFT_HOST="your-workgroup.123456789012.us-east-1.redshift-serverless.amazonaws.com"
export REDSHIFT_PORT="5439"
export REDSHIFT_DATABASE="dev"
export REDSHIFT_USERNAME="admin"
export REDSHIFT_PASSWORD="your-password"
export REDSHIFT_SCHEMA="public"

export REDSHIFT_S3_BUCKET="your-benchmark-bucket"
export REDSHIFT_IAM_ROLE="arn:aws:iam::123456789012:role/RedshiftS3Access"

export AWS_PROFILE="your-aws-profile"
export AWS_DEFAULT_REGION="us-east-1"
```

---

## Run TPC-H on Redshift Serverless

### Create a daily RPU-hour usage cap first

Fetch your workgroup ARN and create a daily `deactivate` limit before running any query[^3]:

```bash
WG_ARN=$(aws redshift-serverless get-workgroup --workgroup-name benchmark-wg \
  --query 'workgroup.workgroupArn' --output text)

aws redshift-serverless create-usage-limit \
  --resource-arn "$WG_ARN" \
  --usage-type serverless-compute \
  --amount 10 \
  --period daily \
  --breach-action deactivate
```

### Preview locally and validate S3 COPY at SF 0.01

```bash
uv run benchbox run --platform redshift --benchmark tpch --scale 0.01 --dry-run ./preview

uv run benchbox run --platform redshift --benchmark tpch --scale 0.01 \
  --acknowledge-billable-platform --output ./benchmark_runs/redshift-sf001
```

### Run SF 1 baselines at minimum and 32 RPU

Load and run SF 1 (~1 GB) at minimum base RPU, raise base capacity to 32 RPU, and pass `--phases power` on the second run so BenchBox does not reload S3 data a second time. Disable Redshift's query result cache (`enable_result_cache_for_session = off`, or verify your adapter disables it) when comparing capacity runs on the same dataset:

```bash
# Baseline load + power at minimum base RPU
uv run benchbox run --platform redshift --benchmark tpch --scale 1 \
  --acknowledge-billable-platform --output ./benchmark_runs/redshift-sf1-base

# After updating base capacity to 32 RPU via Console or CLI, run power phase only
uv run benchbox run --platform redshift --benchmark tpch --scale 1 --phases power \
  --acknowledge-billable-platform --output ./benchmark_runs/redshift-sf1-32rpu

# Compare capacity runs
uv run benchbox compare \
  ./benchmark_runs/redshift-sf1-base/<result>.json \
  ./benchmark_runs/redshift-sf1-32rpu/<result>.json
```

Pass `--queries Q2,Q9,Q21` for targeted query debugging.

---

## Avoid Redshift Serverless billing traps

- **Open transactions prevent auto-pause**: An uncommitted manual transaction keeps RPU billing running while idle. Always run `COMMIT;` or `ROLLBACK;`, and check active sessions in the console if billing does not stop.
- **Higher-rate AWS regions**: RPU-hour rates vary across regions[^2]. Pick a lower-cost region such as US East unless residency requires another region, and keep your S3 staging bucket in that exact region.

### Export results, empty S3 staging, and delete the workgroup

Save your JSON result files and RPU-hour dashboard totals, empty the staging bucket (`aws s3 rm s3://your-benchmark-bucket --recursive`), and delete the Redshift Serverless workgroup and namespace before day 90 if not continuing on paid billing.

---

## References

[^1]: [Redshift Free Trial](https://aws.amazon.com/redshift/free-trial/) - AWS Documentation
[^2]: [Redshift Serverless Billing](https://docs.aws.amazon.com/redshift/latest/mgmt/serverless-billing.html) - AWS Documentation
[^3]: [Setting Usage Limits in Redshift Serverless](https://docs.aws.amazon.com/redshift/latest/mgmt/serverless-workgroup-max-rpu.html) - AWS Documentation

---

*Questions or feedback? [Open an issue](https://github.com/BenchBox-dev/BenchBox/issues) or join the discussion.*
