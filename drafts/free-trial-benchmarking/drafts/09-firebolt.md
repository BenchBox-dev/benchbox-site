---
blogpost: true
date: [TODO: set on publication]
author: Joe Harris
series: free-trial-benchmarking
post_number: 9
type: tutorial
tags: [benchmarking, benchbox, tutorial, firebolt, free-trial, cloud]
meta_description: "Benchmark Firebolt Cloud with BenchBox using --platform firebolt:cloud, hardware-family FBU formulas, engine auto-stop, and Small vs Medium node comparisons."
hold: "Pending live vendor verification and real BenchBox runs (2027 schedule)"
---

# Free trial benchmarking: Firebolt

Firebolt Cloud bills per second in Firebolt Units (FBUs) while engines run. Verify current trial credits on Firebolt's pricing page, pass `--platform firebolt:cloud`, pick your hardware family carefully, and stop engines right after each run.

**TL;DR**: Install `benchbox[firebolt]`, check both node size and hardware family (storage-optimized vs compute-optimized FBU multipliers), enable engine auto-stop, pass `--platform firebolt:cloud`, and stop engines between runs.

> [!NOTE]
> Verify current Firebolt trial availability, duration, hardware-family FBU multipliers, and regional $/FBU-hour rates on Firebolt's pricing and billing docs before provisioning an engine. Shared installation and result workflows live in the [series introduction](00-series-intro.md).

---

## Check Firebolt trial credits and FBU billing

- **Credits and window**: Verify current signup availability and window (historically $200 over 30 days) on `firebolt.io/pricing`[^1]; attach billing to continue afterward or let engines suspend.
- **Billing model**: Per-second FBU-hour billing while an engine is active. FBU consumption depends on **both** node size (`S`, `M`, `L`, `XL`) and **hardware family**: for example, a Small (`S`) node is **8 FBUs** on the storage-optimized family versus **4 FBUs** on the compute-optimized family[^2].

---

## Calculate engine cost from your hardware family and region

Compute active engine cost from your engine's exact hardware family, node size, and region rate card[^1][^2]:

```text
Compute cost = (engine_uptime_seconds / 3600) * fbu_per_node_for_family * node_count * regional_usd_per_fbu_hour
```

---

## Install BenchBox and configure Firebolt credentials

Install the Firebolt extra:

```bash
uv add "benchbox[firebolt]"
```

In the Firebolt console (**Settings -> Service accounts**), create a service account with a role granted usage/DDL rights on your `benchbox` database and `benchbox_engine`, provision a single-node Small engine attached to `benchbox`, and **enable a short idle auto-stop timeout** on the engine before running.

Export Firebolt credentials:

```bash
export FIREBOLT_CLIENT_ID="your-service-account-client-id"
export FIREBOLT_CLIENT_SECRET="your-service-account-client-secret"
export FIREBOLT_ACCOUNT_NAME="your-account-name"
export FIREBOLT_ENGINE_NAME="benchbox_engine"
export FIREBOLT_DATABASE="benchbox"
```

(For larger scale factors, you can pass optional S3 staging with `--platform-option s3_staging_url=s3://your-bucket/firebolt-staging/ --platform-option s3_region=us-east-1`.)

---

## Run TPC-H on Firebolt Cloud

> [!IMPORTANT]
> Always pass `--platform firebolt:cloud`. Bare `--platform firebolt` targets Firebolt Core running locally in Docker (`firebolt:core`) instead of Firebolt Cloud.

### Preview locally and validate at SF 0.01

```bash
uv run benchbox run --platform firebolt:cloud --benchmark tpch --scale 0.01 --dry-run ./preview
```

Start the engine in the Firebolt SQL workspace (`START ENGINE benchbox_engine;`), run SF 0.01, and stop it immediately afterward (`STOP ENGINE benchbox_engine;`):

```bash
uv run benchbox run --platform firebolt:cloud --benchmark tpch --scale 0.01 \
  --phases generate,load,power --acknowledge-billable-platform \
  --output ./benchmark_runs/firebolt-sf001
```

### Baseline SF 1 and compare node sizes

Load and run SF 1 (~1 GB) on Small, optionally resize to Medium and pass `--phases power` so data is not reloaded, then stop the engine immediately:

```bash
# Baseline generate + load + power on Small node
uv run benchbox run --platform firebolt:cloud --benchmark tpch --scale 1 \
  --phases generate,load,power --acknowledge-billable-platform \
  --output ./benchmark_runs/firebolt-sf1-small

# Optional resized Medium node (power phase only)
uv run benchbox run --platform firebolt:cloud --benchmark tpch --scale 1 \
  --phases power --acknowledge-billable-platform \
  --output ./benchmark_runs/firebolt-sf1-medium

# Compare Small vs Medium runs
uv run benchbox compare \
  ./benchmark_runs/firebolt-sf1-small/results/*.json \
  ./benchmark_runs/firebolt-sf1-medium/results/*.json
```

---

## Stop engines and delete staging data before trial expiry

Engines bill per second while running even with zero queries[^2]. Rely on auto-stop as a safety net, run `STOP ENGINE benchbox_engine;` right after every session, confirm `Stopped` status, archive your JSON result files and FBU billing totals, and delete temporary S3 staging objects.

---

## References

[^1]: [Firebolt Pricing](https://www.firebolt.io/pricing) - Firebolt Documentation
[^2]: [Firebolt Managed Service Billing](https://docs.firebolt.io/managed-service/billing) - Firebolt Documentation
