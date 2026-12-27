---
blogpost: true
date: [TODO: set on publication]
author: Joe Harris
series: free-trial-benchmarking
post_number: 9
type: tutorial
tags: benchmarking, benchbox, tutorial, firebolt, free-trial, cloud
meta_description: "How to benchmark Firebolt Cloud's 30-day $200 trial with BenchBox v0.6.0 using --platform firebolt:cloud, FBU math, and engine stop habits."
hold: "Pending live vendor verification and real BenchBox runs (2027 schedule)"
---

# Free trial benchmarking: Firebolt

> Firebolt offers $200 in trial credits over 30 days with per-second FBU billing while engines are running. Pass `--platform firebolt:cloud` in BenchBox v0.6.0 (bare `--platform firebolt` targets local Docker) and stop your engine immediately after every run.

**TL;DR**: Firebolt's trial grants $200 in credits over 30 days (verify current terms and regional $/FBU rates on Firebolt's pricing page before sign-up). Firebolt meters compute in Firebolt Units (FBU) per second while an engine runs. Use `benchbox[firebolt]`, export `FIREBOLT_ACCOUNT_NAME` and `FIREBOLT_ENGINE_NAME`, pass `--platform firebolt:cloud`, and stop engines between runs.

> [!NOTE]
> Firebolt regional $/FBU rates, node FBU sizes, and trial credit terms require live verification on `firebolt.io/pricing` before publication. This draft intentionally omits invented $/FBU assumptions; measured BenchBox v0.6.0 timings will be recorded before lifting the hold.

---

## What you get

**Trial planning figures (verify on Firebolt documentation[^1][^2][^3]):**

- **Credits**: $200 (planning figure)[^3]
- **Duration**: 30 days[^3]
- **Billing model**: Per-second billing in FBU-hours while an engine is running[^2]
- **Node types**: Multiple node families and sizes (S, M, L, XL) with distinct FBU multipliers per node[^1]

**When the trial ends[^3]:**

Credits expire after 30 days; attach billing to continue or let engines suspend.

---

## Explore with MCP

Before starting a Firebolt Cloud engine, connect `benchbox-mcp` to your AI assistant:

1. **Check drivers:** Call `check_dependencies(platform="firebolt")` to verify `firebolt-sdk` and `cloudpathlib`.
2. **Inspect benchmark metadata:** Call `get_benchmark_info(benchmark="tpch")` to inspect table and query details.
3. **Preview without starting an engine:** Call `run_benchmark(platform="firebolt:cloud", benchmark="tpch", scale_factor=0.01, dry_run=true)` or run `--dry-run ./preview` from the CLI.

---

## The game plan

### Computing FBU spend from your region's live rate card

Firebolt bills per second of active engine uptime based on node FBU size, cluster node count, and the regional $/FBU-hour rate published on Firebolt's pricing page[^1][^2]:

```text
Compute cost = (engine_uptime_seconds / 3600) * fbu_per_node * node_count * regional_usd_per_fbu_hour
```

Look up the current `fbu_per_node` and `regional_usd_per_fbu_hour` for your chosen region on `firebolt.io/pricing` before sizing your engine. Starting with a single Small (`S`) node keeps setup validation inexpensive; avoid spinning up multi-node Large/XL clusters until SF 0.01 passes cleanly.

### Scaling progression

1. **SF 0.01 on 1x Small node**: Confirm service-account credentials, database/engine binding, S3 staging (if configured), and 22/22 validation.
2. **Stop the engine** immediately after reviewing results.
3. **SF 1 on 1x Small node**: Capture a baseline JSON result file and check actual FBU usage in the Firebolt console.
4. **SF 1 on 1x Medium node (or SF 10)**: Scale one dimension at a time once actual SF 1 burn confirms budget headroom.

---

## BenchBox setup

### Install the Firebolt extra

```bash
uv add "benchbox[firebolt]"
```

### Configure credentials

Export the exact environment variables BenchBox reads for Firebolt Cloud in `v0.6.0`:

```bash
export FIREBOLT_CLIENT_ID="your-service-account-client-id"
export FIREBOLT_CLIENT_SECRET="your-service-account-client-secret"
export FIREBOLT_ACCOUNT_NAME="your-account-name"
export FIREBOLT_ENGINE_NAME="benchbox_engine"
export FIREBOLT_DATABASE="benchbox"

# Optional S3 staging configuration:
# export FIREBOLT_S3_STAGING_URL="s3://your-bucket/firebolt-staging/"
# export FIREBOLT_S3_REGION="us-east-1"
```

Note the exact variable names: BenchBox reads `FIREBOLT_ACCOUNT_NAME` and `FIREBOLT_ENGINE_NAME` (not `FIREBOLT_ACCOUNT` or `FIREBOLT_ENGINE`). Create your service account in **Firebolt console -> Settings -> Service accounts** and create a single-node Small engine named `benchbox_engine` before running BenchBox.

---

## Running the benchmarks

> [!IMPORTANT]
> Always pass `--platform firebolt:cloud`. In BenchBox v0.6.0, bare `--platform firebolt` defaults to local Docker (`firebolt:core`) rather than Firebolt Cloud.

### Step 1: Preview locally

```bash
uv run benchbox run --platform firebolt:cloud --benchmark tpch --scale 0.01 --dry-run ./preview
```

### Step 2: Start your engine and validate at SF 0.01

Start your engine in the Firebolt console or via SQL (`START ENGINE benchbox_engine;`), then run:

```bash
uv run benchbox run --platform firebolt:cloud --benchmark tpch --scale 0.01 \
  --acknowledge-billable-platform \
  --output ./benchmark_runs/firebolt-sf001
```

Stop the engine right after validation if you are inspecting logs before the next run:

```sql
STOP ENGINE benchbox_engine;
```

### Step 3: Baseline at SF 1

```bash
# Start engine, run SF 1, then stop engine immediately afterward
uv run benchbox run --platform firebolt:cloud --benchmark tpch --scale 1 \
  --acknowledge-billable-platform \
  --output ./benchmark_runs/firebolt-sf1
```

To test a narrow subset of queries, pass `--queries Q2,Q8,Q9,Q21`.

---

## Reproducing and comparing

Compare saved runs across node sizes from the CLI:

```bash
uv run benchbox compare \
  ./benchmark_runs/firebolt-sf1-small/<result>.json \
  ./benchmark_runs/firebolt-sf1-medium/<result>.json
```

Or inspect them via MCP with `get_results` and `analyze_results`. Measured Firebolt Cloud SF 0.01, SF 1, and SF 10 timings and actual FBU consumption will be recorded after verified live runs.

---

## Trial traps to avoid

### 1. Passing bare `--platform firebolt` or wrong env var names

**The trap**: Bare `--platform firebolt` targets local Docker (`firebolt:core`), and `FIREBOLT_ACCOUNT` / `FIREBOLT_ENGINE` are ignored by BenchBox.

**The fix**: Always pass `--platform firebolt:cloud` and export `FIREBOLT_ACCOUNT_NAME` and `FIREBOLT_ENGINE_NAME`.

### 2. Leaving engines running between runs

**The trap**: Engines bill per second of uptime regardless of whether queries are running[^2].

**The fix**: Configure auto-stop on your engine and run `STOP ENGINE benchbox_engine;` as soon as a benchmark session ends.

### 3. Guessing regional FBU rates

**The trap**: Regional $/FBU-hour rates differ across cloud regions[^1]; assuming a flat rate leads to surprise credit burn.

**The fix**: Verify the exact regional $/FBU-hour rate in the Firebolt console before provisioning an engine.

### 4. Starting with L or XL clusters

**The trap**: Multi-node or large nodes multiply FBU burn linearly while you are still debugging credentials or S3 staging.

**The fix**: Validate SF 0.01 on a single Small node first.

### Cleanup checklist before the trial ends

- [ ] Stop all Firebolt engines and verify `Stopped` status in the console
- [ ] Copy all JSON result files from your `--output` directory
- [ ] Record actual FBU consumption per scale factor from the billing view
- [ ] Delete temporary S3 staging objects if used

---

## Summary

1. Install `benchbox[firebolt]`, export `FIREBOLT_CLIENT_ID`, `FIREBOLT_CLIENT_SECRET`, `FIREBOLT_ACCOUNT_NAME`, `FIREBOLT_ENGINE_NAME`, and `FIREBOLT_DATABASE`, and pass `--platform firebolt:cloud`.
2. Look up your region's live $/FBU-hour rate on Firebolt's pricing page instead of guessing.
3. Validate at SF 0.01 on a single Small node, then scale node size or scale factor one step at a time.
4. Stop engines immediately after every run and archive your JSON result files.

---

## References

[^1]: [Firebolt Pricing](https://www.firebolt.io/pricing) - Firebolt Documentation
[^2]: [Firebolt Billing Overview](https://docs.firebolt.io/overview/billing) - Firebolt Documentation
[^3]: [Firebolt 30-Day Free Trial Announcement](https://www.firebolt.io/blog/firebolt-trial-for-30-days-with-200-free-credits-now-open-to-all) - Firebolt Blog

---

*Questions or feedback? [Open an issue](https://github.com/BenchBox-dev/BenchBox/issues) or join the discussion.*
