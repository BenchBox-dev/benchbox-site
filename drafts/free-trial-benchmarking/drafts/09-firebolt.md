---
blogpost: true
date: [TODO: set on publication]
author: Joe Harris
series: free-trial-benchmarking
post_number: 9
type: tutorial
tags: [benchmarking, benchbox, tutorial, firebolt, free-trial, cloud]
meta_description: "Benchmark Firebolt Cloud's 30-day $200 trial with BenchBox using --platform firebolt:cloud, exact FBU cost formulas, engine auto-stop, and node comparisons."
hold: "Pending live vendor verification and real BenchBox runs (2027 schedule)"
---

# Free trial benchmarking: Firebolt

> Firebolt offers $200 in trial credits over 30 days billed per second in Firebolt Units (FBU) while engines run. Pass `--platform firebolt:cloud`, enable engine auto-stop during setup, and stop your engine right after each run.

**TL;DR**: Firebolt's 30-day trial grants $200 in credits billed per second in Firebolt Units (FBU, Firebolt's compute billing unit that scales with node size). Install `benchbox[firebolt]`, configure auto-stop on a single Small node, pass `--platform firebolt:cloud`, and stop engines immediately between runs.

> [!NOTE]
> Verify current Firebolt trial credits, node FBU multipliers, and regional $/FBU-hour rates on `firebolt.io/pricing` before provisioning an engine. For shared BenchBox installation, MCP setup, and comparison workflows, see the [series introduction](00-series-intro.md).

---

## Check Firebolt trial credits and FBU billing

- **Credits and window**: $200 over 30 days[^3]; attach billing to continue afterward or let engines suspend.
- **Billing model**: Per-second FBU-hour billing while an engine is active, across node sizes (`S`, `M`, `L`, `XL`) with distinct FBU multipliers[^1][^2].

---

## Calculate engine cost from your region's FBU rate

Compute active engine cost directly from your region's rate card on `firebolt.io/pricing`[^1][^2]:

```text
Compute cost = (engine_uptime_seconds / 3600) * fbu_per_node * node_count * regional_usd_per_fbu_hour
```

Validate SF 0.01 (~10 MB) on a single Small (`S`) node before provisioning Medium, Large, or multi-node engines.

---

## Install BenchBox and configure Firebolt credentials

Install the Firebolt extra (verify drivers via MCP with `check_dependencies(platform="firebolt")`, then pass `platform="firebolt:cloud"` to `run_benchmark`):

```bash
uv add "benchbox[firebolt]"
```

In the Firebolt console (**Settings -> Service accounts**), create a service account, create a single-node Small engine named `benchbox_engine` attached to your `benchbox` database, and **enable a short idle auto-stop timeout** right on the engine before running.

Export the exact variables BenchBox reads (`FIREBOLT_ACCOUNT_NAME` and `FIREBOLT_ENGINE_NAME`, not `FIREBOLT_ACCOUNT` or `FIREBOLT_ENGINE`):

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

---

## Run TPC-H on Firebolt Cloud

> [!IMPORTANT]
> Always pass `--platform firebolt:cloud`. Bare `--platform firebolt` targets Firebolt Core running locally in Docker (`firebolt:core`) instead of Firebolt Cloud.

### Preview locally and validate at SF 0.01

```bash
uv run benchbox run --platform firebolt:cloud --benchmark tpch --scale 0.01 --dry-run ./preview
```

Start the engine in the Firebolt console SQL workspace (`START ENGINE benchbox_engine;`), run SF 0.01, and stop it immediately afterward (`STOP ENGINE benchbox_engine;`):

```bash
uv run benchbox run --platform firebolt:cloud --benchmark tpch --scale 0.01 \
  --acknowledge-billable-platform --output ./benchmark_runs/firebolt-sf001
```

### Baseline SF 1 and compare node sizes

Load and run SF 1 (~1 GB) on Small, optionally resize to Medium and pass `--phases power` so data is not reloaded, then stop the engine immediately:

```bash
# Baseline load + power on Small node
uv run benchbox run --platform firebolt:cloud --benchmark tpch --scale 1 \
  --acknowledge-billable-platform --output ./benchmark_runs/firebolt-sf1-small

# Optional resized Medium node (power phase only)
uv run benchbox run --platform firebolt:cloud --benchmark tpch --scale 1 --phases power \
  --acknowledge-billable-platform --output ./benchmark_runs/firebolt-sf1-medium

# Compare Small vs Medium runs
uv run benchbox compare \
  ./benchmark_runs/firebolt-sf1-small/<result>.json \
  ./benchmark_runs/firebolt-sf1-medium/<result>.json
```

Pass `--queries Q2,Q8,Q9,Q21` for targeted query checks.

---

## Avoid Firebolt engine traps

- **Idle engine uptime**: Engines bill per second while running even with zero queries[^2]. Rely on auto-stop as a safety net, and run `STOP ENGINE benchbox_engine;` in the Firebolt SQL workspace right after every session.
- **Regional FBU rate differences**: Confirm your chosen region's `$/FBU-hour` rate on `firebolt.io/pricing` before sizing multi-node tests[^1].

### Stop engines and delete staging data before day 30

Confirm `Stopped` status on all Firebolt engines, archive your JSON result files and FBU billing totals, and delete temporary S3 staging objects.

---

## References

[^1]: [Firebolt Pricing](https://www.firebolt.io/pricing) - Firebolt Documentation
[^2]: [Firebolt Billing Overview](https://docs.firebolt.io/overview/billing) - Firebolt Documentation
[^3]: [Firebolt 30-Day Free Trial Announcement](https://www.firebolt.io/blog/firebolt-trial-for-30-days-with-200-free-credits-now-open-to-all) - Firebolt Blog

---

*Questions or feedback? [Open an issue](https://github.com/BenchBox-dev/BenchBox/issues) or join the discussion.*
