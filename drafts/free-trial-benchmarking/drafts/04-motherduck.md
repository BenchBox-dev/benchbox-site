---
blogpost: true
date: [TODO: set on publication]
author: Joe Harris
series: free-trial-benchmarking
post_number: 4
type: tutorial
tags: benchmarking, benchbox, tutorial, motherduck, duckdb, free-trial
meta_description: "How to benchmark MotherDuck with BenchBox v0.6.0 using local DuckDB validation first and MotherDuck's Lite plan or 7-day Business trial."
hold: "Pending live vendor verification and real BenchBox runs (2027 schedule)"
---

# Free trial benchmarking: MotherDuck

> MotherDuck runs DuckDB in the cloud with an ongoing Lite plan and a 7-day Business trial. Develop and validate every query locally on DuckDB at zero cloud cost, then run the same BenchBox benchmark on MotherDuck.

**TL;DR**: MotherDuck offers a 7-day Business plan trial plus an ongoing $0 Lite plan with 10 hours of Pulse compute per month and 10 GB of storage, with no credit card required (verified 2026-12-20). Validate locally on DuckDB first, confirm DuckDB version compatibility before connecting, and monitor storage so you stay within the 10 GB Lite allowance.

> [!NOTE]
> Plan structure, Pulse allowance, Business base fee, and region counts were verified on 2026-12-20 against MotherDuck's pricing page. Exact post-trial downgrade behavior, storage-overage enforcement, current DuckDB client version compatibility, and real BenchBox v0.6.0 timings require live verification before lifting the hold.

---

## What you get

**Plan and trial details (verified 2026-12-20 against MotherDuck pricing[^1]):**

- **Trial period**: 7-day free trial of the Business plan
- **Lite plan ($0/month)**: 10 hours of Pulse compute per month and 10 GB storage; includes Pulse instances only
- **Business plan**: $250 per organization per month base fee plus usage; storage billed at $0.04/GB-month
- **Compute metering**: Pulse compute billed per query at $0.60/CU-hour (1 CU-second minimum); Standard instances billed per second at $2.40/hour (available on paid tiers, not Lite)
- **Credit card**: Not required for the Business trial or the Lite plan
- **Regions**: Six AWS regions (`us-east-1`, `us-west-2`, `eu-central-1`, `eu-west-1`, `ap-northeast-1`, `ap-southeast-2`) and two Azure regions (`eastus`, `uksouth`); each organization selects one region at sign-up

Confirm current post-trial transition behavior and storage-overage rules on MotherDuck's billing documentation[^2] before starting larger runs.

---

## Explore with MCP

Before consuming MotherDuck compute hours, connect `benchbox-mcp` to your AI assistant:

1. **Check drivers:** Call `check_dependencies(platform="motherduck")` to verify DuckDB installation.
2. **Inspect benchmark scope:** Call `get_benchmark_info(benchmark="tpch")` to inspect tables and queries.
3. **Preview locally:** Call `run_benchmark(platform="motherduck", benchmark="tpch", scale_factor=0.01, dry_run=true)` or run `--dry-run ./preview` from the CLI.

---

## The game plan

### DuckDB version compatibility in BenchBox v0.6.0

BenchBox v0.6.0 requires `duckdb>=1.5.0,<3.0.0`. MotherDuck pins supported DuckDB client versions per region, so always check MotherDuck's current supported DuckDB versions before connecting and install a DuckDB version supported by both BenchBox and your MotherDuck organization's region.

### Local-first scaling progression

Because MotherDuck executes DuckDB SQL, run every validation iteration locally first (zero cloud compute):

1. **Local DuckDB SF 0.01**: Confirm BenchBox installation and query validation locally.
2. **MotherDuck SF 0.01**: Confirm authentication, database creation, and end-to-end cloud execution.
3. **Local DuckDB SF 1**: Establish a local baseline JSON result file (DuckDB completes SF 1 locally in seconds on a modern laptop).
4. **MotherDuck SF 1**: Run the same benchmark on MotherDuck and compare the saved result files.

Keep an eye on the 10 GB storage limit on the Lite plan: SF 0.01 (~10 MB) and SF 1 (~1 GB) fit comfortably, while SF 10 (~10 GB raw) approaches the ceiling quickly once indexes or multiple benchmark databases coexist.

---

## BenchBox setup

### Install dependencies

```bash
uv add "benchbox[duckdb]"
```

### Configure credentials

Run the interactive setup wizard:

```bash
uv run benchbox setup --platform motherduck
```

Or export the MotherDuck access token environment variable:[^3]

```bash
export MOTHERDUCK_TOKEN="your-motherduck-token"
```

Create a token in the MotherDuck web UI under **Settings -> Access Tokens**, or authenticate interactively via the DuckDB CLI.

---

## Running the benchmarks

### Step 1: Validate locally on DuckDB

```bash
uv run benchbox run --platform duckdb --benchmark tpch --scale 0.01 \
  --output ./benchmark_runs/duckdb-sf001
```

### Step 2: Preview and validate on MotherDuck at SF 0.01

```bash
uv run benchbox run --platform motherduck --benchmark tpch --scale 0.01 --dry-run ./preview

uv run benchbox run --platform motherduck --benchmark tpch --scale 0.01 \
  --acknowledge-billable-platform \
  --output ./benchmark_runs/motherduck-sf001
```

### Step 3: Compare local DuckDB vs. MotherDuck at SF 1

```bash
# Local baseline
uv run benchbox run --platform duckdb --benchmark tpch --scale 1 \
  --output ./benchmark_runs/duckdb-sf1

# Cloud run
uv run benchbox run --platform motherduck --benchmark tpch --scale 1 \
  --acknowledge-billable-platform \
  --output ./benchmark_runs/motherduck-sf1
```

To inspect specific queries while troubleshooting, add `--queries Q1,Q6,Q14`.

---

## Reproducing and comparing

Compare local DuckDB and MotherDuck results using the saved JSON files:

```bash
uv run benchbox compare \
  ./benchmark_runs/duckdb-sf1/<result>.json \
  ./benchmark_runs/motherduck-sf1/<result>.json
```

Or inspect them via MCP with `get_results` and `analyze_results`. Measured SF 0.01 and SF 1 timings and actual Pulse compute consumption will be added after verified live runs.

---

## Trial traps to avoid

### 1. DuckDB client version mismatch

**The trap**: Installing a DuckDB client release newer or older than what your MotherDuck region currently accepts causes connection failures.

**The fix**: Check MotherDuck's supported DuckDB versions before running, and pin a version compatible with both `benchbox>=0.6.0` (`duckdb>=1.5.0`) and your MotherDuck region.

### 2. Expecting Standard instances on the Lite plan

**The trap**: Planning around fixed-compute Standard instances while on the Lite plan. The Lite plan includes Pulse instances only[^1]; fixed Standard instances require a paid plan or active Business trial.

**The fix**: Check which instance type your account is using in the MotherDuck UI before comparing run-to-run variance.

### 3. Letting benchmark databases fill the 10 GB Lite storage cap

**The trap**: Loading multiple scale factors without dropping old databases pushes you over the 10 GB Lite allowance.

**The fix**: Drop temporary benchmark databases as soon as you capture your result JSON:

```sql
DROP DATABASE IF EXISTS benchbox_tpch_sf1;
```

### 4. Iterating in the cloud instead of locally

**The trap**: Debugging query subsets or flags against MotherDuck burns monthly Pulse hours unnecessarily.

**The fix**: Run `--platform duckdb` locally until your command and flags are settled, then run `--platform motherduck`.

### 5. Overlooking the Business plan base fee after the 7-day trial

**The trap**: Projecting post-trial costs from per-hour compute rates alone overlooks the Business plan's $250/organization/month base fee[^1].

**The fix**: Factor the platform base fee into any post-trial budget comparison.

### Cleanup checklist before the trial ends

- [ ] Copy all JSON result files from your `--output` directory
- [ ] Export usage and Pulse compute totals from the MotherDuck UI
- [ ] Drop unused benchmark databases to stay well under 10 GB storage
- [ ] Decide whether to stay on Lite, upgrade, or export data before the 7-day Business trial ends

---

## Summary

1. Validate every benchmark command locally with `--platform duckdb` before running `--platform motherduck`.
2. Confirm DuckDB version compatibility (`duckdb>=1.5.0` in BenchBox v0.6.0) with your MotherDuck region.
3. Track storage usage against the 10 GB Lite ceiling and remember that Standard instances are not included in Lite.
4. Keep local and cloud JSON result files side by side to compare with `benchbox compare`.

---

## References

[^1]: [MotherDuck Pricing](https://motherduck.com/product/pricing/) - MotherDuck Documentation (retrieved 2026-12-20)
[^2]: [MotherDuck Billing](https://motherduck.com/docs/about-motherduck/billing/pricing/) - MotherDuck Documentation
[^3]: [MotherDuck Authentication](https://motherduck.com/docs/key-tasks/authenticating-and-connecting-to-motherduck/authenticating-to-motherduck/) - MotherDuck Documentation

---

*Questions or feedback? [Open an issue](https://github.com/BenchBox-dev/BenchBox/issues) or join the discussion.*
