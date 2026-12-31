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

Amazon Redshift Serverless offers a 90-day, $300 trial billed in Redshift Processing Unit (RPU) hours. Lower base capacity to your region's minimum, attach a daily `deactivate` limit first, and stage TPC-H data in a same-region S3 bucket.

**TL;DR**: Set a daily `deactivate` usage cap before running queries, configure same-region S3 COPY staging with an IAM role attached to your namespace, and pass `--phases power` when comparing RPU tiers so you do not pay twice to reload data.

> [!NOTE]
> Verify current Redshift Serverless trial terms, regional RPU rates, and minimum base capacity (4 vs 8 RPU by region) before signing up. Shared installation and result workflows live in the [series introduction](00-series-intro.md).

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

Check your workgroup's initial base capacity in the console (defaults vary by region and setup flow) and lower it to your region's minimum (4 or 8 RPU) before validating setup. Debugging IAM or S3 errors at 128 RPU burns credits 16x to 32x faster than necessary.

---

## Install BenchBox and configure Redshift and S3

Confirm that your Redshift Serverless workgroup is reachable from your runner (public accessibility or VPC/security-group inbound rule on port `5439`) and that you have a database username and password (BenchBox connects with username and password rather than IAM database authentication). Create a dedicated S3 bucket in the **same AWS region** as your workgroup (`aws s3 mb s3://your-benchmark-bucket --region us-east-1`, picking a lower-rate region such as US East unless residency requires another) and attach an IAM role (`RedshiftS3Access`, granting read access on that bucket for Redshift's bulk `COPY` loader) to your Redshift Serverless namespace.

Install the Redshift extra and run `benchbox setup --platform redshift` to save your workgroup host, database username and password, S3 staging bucket, and IAM role ARN in `~/.benchbox/credentials.yaml`:

```bash
uv add "benchbox[redshift]"
uv run benchbox setup --platform redshift
```

(Prefer `AWS_PROFILE` via `aws sso login` over long-lived static AWS keys. To override staging settings on a single run, pass `--platform-option s3_bucket=...` and `--platform-option iam_role=...`.)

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
  --phases generate,load,power --acknowledge-billable-platform \
  --output ./benchmark_runs/redshift-sf001
```

### Run SF 1 baselines at minimum and 32 RPU

Load and run SF 1 (~1 GB) at minimum base RPU, raise base capacity to 32 RPU in the console or CLI, and pass `--phases power` on the second run so BenchBox reuses the loaded tables without reloading S3 data. Confirm Redshift's query result cache is disabled (`enable_result_cache_for_session = off`) so the second run measures compute rather than cached answers:

```bash
# Baseline generate + load + power at minimum base RPU
uv run benchbox run --platform redshift --benchmark tpch --scale 1 \
  --phases generate,load,power --acknowledge-billable-platform \
  --output ./benchmark_runs/redshift-sf1-base

# After updating base capacity to 32 RPU, run power phase only
uv run benchbox run --platform redshift --benchmark tpch --scale 1 \
  --phases power --acknowledge-billable-platform \
  --output ./benchmark_runs/redshift-sf1-32rpu

# Compare capacity runs
uv run benchbox compare \
  ./benchmark_runs/redshift-sf1-base/results/*.json \
  ./benchmark_runs/redshift-sf1-32rpu/results/*.json
```

---

## Avoid Redshift Serverless billing traps

- **Open transactions prevent auto-pause**: An uncommitted manual transaction keeps RPU billing running while idle. Always run `COMMIT;` or `ROLLBACK;`, and check active sessions in the console if billing does not stop.

### Export results, clear the benchmark prefix, and delete the workgroup

Save your JSON result files and RPU-hour dashboard totals, check the staging prefix configured for your run (BenchBox defaults to `benchbox-data/` when no custom `staging_root` path is set), and remove only that dedicated prefix in S3 (never recursively wipe a shared bucket):

```bash
aws s3 rm s3://your-benchmark-bucket/benchbox-data/ --recursive
```

Then delete the Redshift Serverless workgroup and namespace before day 90 if not continuing on paid billing.

---

## References

[^1]: [Redshift Free Trial](https://aws.amazon.com/redshift/free-trial/) - AWS Documentation
[^2]: [Redshift Serverless Billing](https://docs.aws.amazon.com/redshift/latest/mgmt/serverless-billing.html) - AWS Documentation
[^3]: [Setting Usage Limits in Redshift Serverless](https://docs.aws.amazon.com/redshift/latest/mgmt/serverless-workgroup-max-rpu.html) - AWS Documentation
