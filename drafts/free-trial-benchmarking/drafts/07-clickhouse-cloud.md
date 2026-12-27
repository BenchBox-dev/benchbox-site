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

> ClickHouse Cloud offers $300 in credits over 30 days with per-minute compute billing. Use `--platform clickhouse-cloud` and set a 5-to-10-minute idle timeout immediately so idle uptime does not outspend your queries.

**TL;DR**: ClickHouse Cloud grants $300 in trial credits over 30 days, billing compute per minute whenever the service is active. Install `benchbox[clickhouse-cloud]`, configure a 5-to-10-minute idle timeout before your first query, and run load and power phases in one continuous session so service wake-up delays do not skew timings.

> [!NOTE]
> Verify current ClickHouse Cloud trial credits and compute tier rates on ClickHouse's pricing page before signing up. For shared BenchBox installation, MCP setup, and comparison workflows, see the [series introduction](00-series-intro.md).

---

## Check ClickHouse Cloud trial credits and billing

- **Credits and window**: $300 over 30 days with usage alerts (for example, at 50%, 75%, and 90% spend)[^1][^2].
- **Billing model**: Per-minute compute while active, plus compressed storage and outbound data transfer[^2].
- **After 30 days**: Services continue pay-as-you-go if a payment method is attached, or suspend when credits or the window expire[^2].

---

## Set a 5-to-10-minute idle timeout before your first query

ClickHouse runs analytical queries fast, so idle gaps between commands often cost more than the queries themselves[^2]. Open **ClickHouse Cloud console -> Services -> your service -> Settings -> Idle timeout** and set idle auto-stop to 5-10 minutes: the next session pays a 20-to-30-second wake-up delay rather than continuous per-minute billing.

---

## Install the ClickHouse Cloud driver and export credentials

ClickHouse Cloud uses the HTTPS `clickhouse-connect` driver via the `clickhouse-cloud` extra (unlike `clickhouse-driver`, which targets self-hosted ClickHouse servers over the native TCP protocol). Install it and verify drivers via MCP with `check_dependencies(platform="clickhouse-cloud")`:

```bash
uv add "benchbox[clickhouse-cloud]"
```

Copy your connection details from **ClickHouse Cloud console -> Services -> your service -> Connect**:

```bash
export CLICKHOUSE_CLOUD_HOST="your-service.us-east-2.aws.clickhouse.cloud"
export CLICKHOUSE_CLOUD_USER="default"
export CLICKHOUSE_CLOUD_PASSWORD="your-password"

# Optional: S3 or GCS staging for faster bulk loading at larger scale factors
# export CLICKHOUSE_CLOUD_S3_STAGING_URL="s3://your-bucket/benchbox-staging/"
# export CLICKHOUSE_CLOUD_S3_REGION="us-east-2"
```

---

## Run TPC-H on ClickHouse Cloud

> [!IMPORTANT]
> Always pass `--platform clickhouse-cloud`. Passing bare `--platform clickhouse` targets `chDB` (ClickHouse's embedded in-process engine running locally) instead of ClickHouse Cloud.

### Preview locally and validate at SF 0.01

```bash
uv run benchbox run --platform clickhouse-cloud --benchmark tpch --scale 0.01 --dry-run ./preview

uv run benchbox run --platform clickhouse-cloud --benchmark tpch --scale 0.01 \
  --acknowledge-billable-platform --output ./benchmark_runs/clickhouse-cloud-sf001
```

### Run SF 1 baseline and optional SF 10

```bash
# Baseline SF 1
uv run benchbox run --platform clickhouse-cloud --benchmark tpch --scale 1 \
  --acknowledge-billable-platform --output ./benchmark_runs/clickhouse-cloud-sf1

# Optional SF 10 after checking SF 1 credit spend in the ClickHouse Cloud billing view
uv run benchbox run --platform clickhouse-cloud --benchmark tpch --scale 10 \
  --acknowledge-billable-platform --output ./benchmark_runs/clickhouse-cloud-sf10

# Compare saved runs
uv run benchbox compare \
  ./benchmark_runs/clickhouse-cloud-sf1/<result>.json \
  ./benchmark_runs/clickhouse-cloud-sf10/<result>.json
```

Pass `--queries Q1,Q6,Q13,Q14` for narrow query checks.

---

## Avoid ClickHouse Cloud billing and timing traps

- **Service wake-up delay in timed runs**: Measuring the first query right after an idled service resumes adds 20-30 seconds of wake-up latency. Run load and power phases in one continuous session so the service wakes once before timed queries start, then let auto-stop shut it down afterward.
- **Unverified idle status**: Check the service state in the ClickHouse Cloud console after long sessions to confirm auto-stop triggered cleanly.

### Clean up services and staging buckets before day 30

Archive your JSON result files and billing totals, delete benchmark services and temporary S3/GCS staging objects, and check whether automatic billing is enabled before day 30.

---

## References

[^1]: [ClickHouse Pricing](https://clickhouse.com/pricing) - ClickHouse Documentation
[^2]: [ClickHouse Cloud Billing Overview](https://clickhouse.com/docs/cloud/manage/billing/overview) - ClickHouse Documentation

---

*Questions or feedback? [Open an issue](https://github.com/BenchBox-dev/BenchBox/issues) or join the discussion.*
