---
blogpost: true
date: [TODO: set on publication]
author: Joe Harris
series: free-trial-benchmarking
post_number: 7
type: tutorial
tags: [benchmarking, benchbox, tutorial, clickhouse, free-trial, cloud]
meta_description: "Benchmark ClickHouse Cloud's 30-day $300 trial with BenchBox: install clickhouse-cloud, set 5-to-10-minute idle auto-stop, and isolate wake-up delays."
hold: "Pending live vendor verification and real BenchBox runs (2027 schedule)"
---

# Free trial benchmarking: ClickHouse Cloud

ClickHouse Cloud grants $300 in credits over 30 days with per-minute compute billing. Pass `--platform clickhouse-cloud` and set a 5-to-10-minute idle timeout immediately so idle uptime does not outspend your queries.

**TL;DR**: Install `benchbox[clickhouse-cloud]`, configure a 5-to-10-minute idle timeout before your first query, and run load and power phases in one continuous session so service wake-up delays do not skew timings.

> [!NOTE]
> Verify current ClickHouse Cloud trial credits and compute tier rates on ClickHouse's pricing page before signing up. Shared installation and result workflows live in the [series introduction](00-series-intro.md).

---

## Check ClickHouse Cloud trial credits and billing

- **Credits and window**: $300 over 30 days with configurable usage alerts (for example, 50%, 75%, and 90% spend)[^1][^2].
- **Billing model**: Per-minute compute while active, plus compressed storage and outbound data transfer[^2].
- **After 30 days**: Services continue pay-as-you-go if a payment method is attached, or suspend when credits or the window expire[^2].

---

## Set a 5-to-10-minute idle timeout before your first query

Open **ClickHouse Cloud console -> Services -> your service -> Settings -> Idle timeout** and set idle auto-stop to 5-10 minutes[^2]. The next session pays a 20-to-30-second wake-up delay instead of continuous per-minute billing between manual commands.

---

## Install the ClickHouse Cloud driver and configure credentials

Install the ClickHouse Cloud extra:

```bash
uv add "benchbox[clickhouse-cloud]"
```

Copy your host, user, and password from **ClickHouse Cloud console -> Services -> your service -> Connect**:

```bash
export CLICKHOUSE_CLOUD_HOST="your-service.us-east-2.aws.clickhouse.cloud"
export CLICKHOUSE_CLOUD_USER="default"
export CLICKHOUSE_CLOUD_PASSWORD="your-password"
```

For larger scale factors, you can pass supported cloud staging options directly with `--platform-option s3_staging_url=s3://your-bucket/benchbox-staging/ --platform-option s3_region=us-east-2` (or `gcs_staging_url` on GCP).

---

## Run TPC-H on ClickHouse Cloud

> [!IMPORTANT]
> Always pass `--platform clickhouse-cloud`. Bare `--platform clickhouse` was removed and raises an error; choose `clickhouse-cloud` for ClickHouse Cloud, `clickhouse-local` for embedded chDB, or `clickhouse-server` for self-hosted servers.

### Preview locally and validate at SF 0.01

```bash
uv run benchbox run --platform clickhouse-cloud --benchmark tpch --scale 0.01 --dry-run ./preview

uv run benchbox run --platform clickhouse-cloud --benchmark tpch --scale 0.01 \
  --phases generate,load,power --acknowledge-billable-platform \
  --output ./benchmark_runs/clickhouse-cloud-sf001
```

### Run SF 1 baselines and compare compute tiers at matching scale

Load and run SF 1 (~1 GB), then optionally resize your service tier and run `--phases power` at the **same scale factor** to compare compute tiers cleanly (do not pass different scale factors to `benchbox compare`):

```bash
# Baseline generate + load + power at SF 1
uv run benchbox run --platform clickhouse-cloud --benchmark tpch --scale 1 \
  --phases generate,load,power --acknowledge-billable-platform \
  --output ./benchmark_runs/clickhouse-cloud-sf1-base

# Optional resized service tier at SF 1 (power phase only)
uv run benchbox run --platform clickhouse-cloud --benchmark tpch --scale 1 \
  --phases power --acknowledge-billable-platform \
  --output ./benchmark_runs/clickhouse-cloud-sf1-resized

# Compare matching SF 1 runs
uv run benchbox compare \
  ./benchmark_runs/clickhouse-cloud-sf1-base/results/*.json \
  ./benchmark_runs/clickhouse-cloud-sf1-resized/results/*.json
```

(If you also run SF 10 after verifying SF 1 spend in the ClickHouse Cloud billing view, inspect the SF 10 JSON result separately to evaluate scaling.)

---

## Avoid ClickHouse Cloud timing and cleanup traps

- **Service wake-up delay in timed runs**: Measuring the first query right after an idled service resumes adds 20-30 seconds of wake-up latency. Run `generate,load,power` in one continuous session so the service wakes before timed queries begin.

### Clean up services and staging buckets before day 30

Archive your JSON result files and billing totals, confirm the service stopped cleanly, delete benchmark services and temporary S3/GCS staging objects, and check whether automatic billing is enabled before day 30.

---

## References

[^1]: [ClickHouse Pricing](https://clickhouse.com/pricing) - ClickHouse Documentation
[^2]: [ClickHouse Cloud Billing Overview](https://clickhouse.com/docs/cloud/manage/billing/overview) - ClickHouse Documentation
