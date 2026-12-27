---
blogpost: true
date: [TODO: set on publication]
author: Joe Harris
series: free-trial-benchmarking
post_number: 7
type: tutorial
tags: benchmarking, benchbox, tutorial, clickhouse, free-trial, cloud
meta_description: "How to benchmark ClickHouse Cloud during its 30-day $300 trial with BenchBox v0.6.0 using --platform clickhouse-cloud and idle auto-stop."
hold: "Pending live vendor verification and real BenchBox runs (2027 schedule)"
---

# Free trial benchmarking: ClickHouse Cloud

> ClickHouse Cloud offers $300 in credits over 30 days with per-minute compute billing. Use BenchBox's `--platform clickhouse-cloud` adapter and configure idle auto-stop immediately so you do not pay for idle service uptime.

**TL;DR**: ClickHouse Cloud grants $300 in credits over 30 days (verify current terms before sign-up). Compute bills per minute while the service is active, even with no queries running. Install `benchbox[clickhouse-cloud]`, pass `--platform clickhouse-cloud` (not `--platform clickhouse`, which defaults to local chDB), and set a 5-10 minute idle timeout before your first run.

> [!NOTE]
> Trial credits, compute tier rates, and ClickPipes pricing require live verification on ClickHouse's pricing page right before publication. Measured BenchBox v0.6.0 timings will be recorded before lifting the hold.

---

## What you get

**Trial planning figures (verify on ClickHouse Cloud documentation[^1][^2]):**

- **Credits**: $300 (planning figure)
- **Duration**: 30 days
- **Alerts**: Consumption notifications (for example, at 50%, 75%, and 90% of trial credits)
- **Billing model**: Per-minute compute billing while active, plus compressed storage and data transfer out[^2]

**When the trial ends[^2]:**

Services continue under pay-as-you-go billing if a payment method is attached; otherwise services suspend when trial credits or the 30-day window expire.

---

## Explore with MCP

Before activating a billable service, connect `benchbox-mcp` to your AI assistant:

1. **Check drivers:** Call `check_dependencies(platform="clickhouse-cloud")` to verify `clickhouse-connect` is installed.
2. **Inspect benchmark metadata:** Call `get_benchmark_info(benchmark="tpch")` to check tables and query counts.
3. **Preview without connecting:** Call `run_benchmark(platform="clickhouse-cloud", benchmark="tpch", scale_factor=0.01, dry_run=true)` or run `--dry-run ./preview` from the CLI.

---

## The game plan

### Why idle timeout matters most

ClickHouse Cloud bills compute per minute whenever the service is running[^2]. Because ClickHouse executes analytical aggregations rapidly, idle time left between manual commands often accounts for more credit spend than the benchmark queries themselves. Configuring idle auto-stop (for example, 5-10 minutes) protects your trial credits, with a brief wake-up delay (typically 20-30 seconds) when the next session starts.

### Scaling progression

1. **Configure idle auto-stop** in ClickHouse Cloud console (**Services -> your service -> Settings -> Idle timeout**) before running anything.
2. **SF 0.01**: Confirm HTTPS connectivity via `clickhouse-connect`, table creation, loading, and 22/22 validation.
3. **SF 1**: Collect a baseline JSON result file in a single uninterrupted session.
4. **SF 10**: Run after checking actual credit consumption from SF 1 in the ClickHouse Cloud billing dashboard.

---

## BenchBox setup

### Install the ClickHouse Cloud extra

ClickHouse Cloud uses the HTTPS `clickhouse-connect` driver via the `clickhouse-cloud` extra (do not install `clickhouse-driver`, which targets self-hosted native TCP servers):

```bash
uv add "benchbox[clickhouse-cloud]"
```

### Configure credentials

Export the environment variables BenchBox reads for `clickhouse-cloud` in `v0.6.0`:

```bash
export CLICKHOUSE_CLOUD_HOST="your-service.us-east-2.aws.clickhouse.cloud"
export CLICKHOUSE_CLOUD_USER="default"
export CLICKHOUSE_CLOUD_PASSWORD="your-password"

# Optional: S3 or GCS staging for faster bulk loading at larger scale factors
# export CLICKHOUSE_CLOUD_S3_STAGING_URL="s3://your-bucket/benchbox-staging/"
# export CLICKHOUSE_CLOUD_S3_REGION="us-east-2"
```

Copy your host and credentials from **ClickHouse Cloud console -> Services -> your service -> Connect**.

---

## Running the benchmarks

> [!IMPORTANT]
> Always pass `--platform clickhouse-cloud`. In BenchBox v0.6.0, bare `--platform clickhouse` is deprecated and defaults to local embedded chDB rather than ClickHouse Cloud.

### Step 1: Dry run locally

```bash
uv run benchbox run --platform clickhouse-cloud --benchmark tpch --scale 0.01 --dry-run ./preview
```

### Step 2: Validate at SF 0.01

```bash
uv run benchbox run --platform clickhouse-cloud --benchmark tpch --scale 0.01 \
  --acknowledge-billable-platform \
  --output ./benchmark_runs/clickhouse-cloud-sf001
```

### Step 3: Baseline at SF 1 and scale to SF 10

```bash
# Baseline SF 1
uv run benchbox run --platform clickhouse-cloud --benchmark tpch --scale 1 \
  --acknowledge-billable-platform \
  --output ./benchmark_runs/clickhouse-cloud-sf1

# Optional SF 10 after verifying SF 1 credit spend
uv run benchbox run --platform clickhouse-cloud --benchmark tpch --scale 10 \
  --acknowledge-billable-platform \
  --output ./benchmark_runs/clickhouse-cloud-sf10
```

To test a narrow subset of queries, add `--queries Q1,Q6,Q13,Q14`.

---

## Reproducing and comparing

Compare saved runs from the CLI:

```bash
uv run benchbox compare \
  ./benchmark_runs/clickhouse-cloud-sf1/<result>.json \
  ./benchmark_runs/clickhouse-cloud-sf10/<result>.json
```

Or inspect them via MCP with `get_results` and `analyze_results`. Measured ClickHouse Cloud SF 0.01, SF 1, and SF 10 timings and credit burn will be recorded here after verified live runs.

---

## Trial traps to avoid

### 1. Running `--platform clickhouse` instead of `--platform clickhouse-cloud`

**The trap**: Passing `--platform clickhouse` runs local embedded chDB instead of your ClickHouse Cloud service.

**The fix**: Always install `benchbox[clickhouse-cloud]` and pass `--platform clickhouse-cloud` with `CLICKHOUSE_CLOUD_*` environment variables.

### 2. Leaving the service active without idle auto-stop

**The trap**: Compute bills per minute while the service stays active even with zero queries running[^2].

**The fix**: Set idle auto-stop to 5-10 minutes and check service status in the console after every session.

### 3. Ignoring cold-resume latency in warm-run comparisons

**The trap**: Measuring the first query right after an idled service wakes up includes the 20-30 second resume delay.

**The fix**: Keep the service active throughout a single BenchBox run (BenchBox handles warmup and power phases inside one run), then let it auto-stop between sessions.

### 4. Using outdated pricing assumptions

**The trap**: ClickHouse Cloud updated pricing tiers in 2025; old per-hour rules of thumb can underestimate credit consumption.

**The fix**: Check live compute tier rates in the ClickHouse Cloud pricing page[^1] and monitor the billing dashboard after SF 0.01 and SF 1 runs.

### Cleanup checklist before the trial ends

- [ ] Copy all JSON result files from your `--output` directory
- [ ] Record credit consumption from the ClickHouse Cloud billing view
- [ ] Stop or delete benchmark services and drop temporary S3/GCS staging objects
- [ ] Decide whether to configure billing or let the trial service suspend

---

## Summary

1. Install `benchbox[clickhouse-cloud]`, export `CLICKHOUSE_CLOUD_HOST`, `CLICKHOUSE_CLOUD_USER`, and `CLICKHOUSE_CLOUD_PASSWORD`, and pass `--platform clickhouse-cloud`.
2. Enable a 5-10 minute idle auto-stop timeout before launching your first run.
3. Run `--dry-run ./preview` and SF 0.01 validation before scaling to SF 1 or SF 10.
4. Archive JSON result files and verify service shutdown after each session.

---

## References

[^1]: [ClickHouse Pricing](https://clickhouse.com/pricing) - ClickHouse Documentation
[^2]: [ClickHouse Cloud Billing Overview](https://clickhouse.com/docs/cloud/manage/billing/overview) - ClickHouse Documentation

---

*Questions or feedback? [Open an issue](https://github.com/BenchBox-dev/BenchBox/issues) or join the discussion.*
