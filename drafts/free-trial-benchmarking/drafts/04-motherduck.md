---
blogpost: true
date: [TODO: set on publication]
author: Joe Harris
series: free-trial-benchmarking
post_number: 4
type: tutorial
tags: [benchmarking, benchbox, tutorial, motherduck, duckdb, free-trial]
meta_description: "Benchmark MotherDuck with BenchBox by validating locally on DuckDB first, pinning client versions, and comparing local vs cloud runs on Lite or Business trials."
hold: "Pending live vendor verification and real BenchBox runs (2027 schedule)"
---

# Free trial benchmarking: MotherDuck

MotherDuck runs DuckDB in the cloud with a 7-day Business trial and a $0 Lite plan. Debug every command locally on DuckDB at zero cloud cost, then run the exact same BenchBox benchmark on MotherDuck.

**TL;DR**: MotherDuck offers a 7-day Business trial and a $0 Lite plan with 10 CU-hours/month of Pulse compute and 10 GB of included storage. Pin a DuckDB client version supported by your region, validate locally first, and drop temporary databases after capturing results.

> [!NOTE]
> Verify current MotherDuck plan allowances, overage rules, and supported DuckDB versions before signing up. Shared installation and result workflows live in the [series introduction](00-series-intro.md).

---

## Compare MotherDuck's Lite plan and Business trial

- **Trial period**: 7-day free trial of the Business plan (no credit card required for the Business trial or Lite plan)[^1].
- **Lite plan ($0/month)**: Includes **10 Compute Unit hours (CU-hours)/month** of Pulse (on-demand serverless) compute and **10 GB** of storage[^1]. Treat these as included allowances rather than universal hard stops: on accounts with billing attached, usage beyond included amounts bills overage ($0.60/CU-hour for Pulse with a 1 CU-second minimum; $0.04/GB-month storage). On accounts without billing attached, exhausting allowances or letting the 7-day Business trial expire can restrict workspace access until an organization administrator selects a plan[^2].
- **Paid Business plan**: Adds a $250/organization/month base fee plus Standard dedicated instances ($2.40/hour)[^1].
- **Regions**: Six AWS regions and two Azure regions (chosen once per organization at signup; check MotherDuck docs[^2] for current region availability and post-trial downgrade rules).

---

## Pin your DuckDB version and test locally first

MotherDuck pins supported DuckDB client versions per region. Check MotherDuck's supported DuckDB versions before connecting, and pin a release compatible with both BenchBox and your region:

```bash
uv add "benchbox[duckdb]"
uv add "duckdb==<supported-version>"
```

Debug every command locally on `--platform duckdb` at zero cloud cost before running `--platform motherduck`. Keep an eye on the 10 GB included storage allowance: SF 0.01 (~10 MB) and SF 1 (~1 GB) fit easily, while SF 10 (~10 GB raw) approaches the allowance quickly if multiple benchmark databases coexist.

---

## Configure your MotherDuck token

Run `uv run benchbox setup --platform motherduck`, or export your access token from **MotherDuck UI -> Settings -> Access Tokens**[^3]:

```bash
export MOTHERDUCK_TOKEN="your-motherduck-token"
```

---

## Run TPC-H locally and on MotherDuck

### Validate locally on DuckDB and preview MotherDuck

```bash
uv run benchbox run --platform duckdb --benchmark tpch --scale 0.01 \
  --phases generate,load,power --output ./benchmark_runs/duckdb-sf001

uv run benchbox run --platform motherduck --benchmark tpch --scale 0.01 --dry-run ./preview

uv run benchbox run --platform motherduck --benchmark tpch --scale 0.01 \
  --phases generate,load,power --acknowledge-billable-platform \
  --output ./benchmark_runs/motherduck-sf001
```

### Run local DuckDB and MotherDuck side by side at SF 1

```bash
# Local baseline
uv run benchbox run --platform duckdb --benchmark tpch --scale 1 \
  --phases generate,load,power --output ./benchmark_runs/duckdb-sf1

# Cloud run
uv run benchbox run --platform motherduck --benchmark tpch --scale 1 \
  --phases generate,load,power --acknowledge-billable-platform \
  --output ./benchmark_runs/motherduck-sf1

# Compare local vs cloud at matching SF 1
uv run benchbox compare \
  ./benchmark_runs/duckdb-sf1/results/*.json \
  ./benchmark_runs/motherduck-sf1/results/*.json
```

---

## Avoid MotherDuck plan and storage traps

- **Instance type consistency**: Confirm in the MotherDuck UI whether your account runs Pulse (Lite) or Standard (Business/paid) before comparing run-to-run latency variance[^1].
- **Included 10 GB storage allowance**: List databases (`SHOW DATABASES;`) and drop temporary benchmark databases right after saving your JSON results (`DROP DATABASE IF EXISTS <your_benchbox_db>;`) so you avoid restrictions or storage overage charges[^2].

### Archive results, choose a plan, and drop databases before day 7

Export your Pulse usage totals alongside your JSON result files, drop temporary databases, and select your post-trial plan (Lite or paid Business) before the 7-day Business trial expires so access is not restricted.

---

## References

[^1]: [MotherDuck Pricing](https://motherduck.com/product/pricing/) - MotherDuck Documentation
[^2]: [MotherDuck Billing](https://motherduck.com/docs/about-motherduck/billing/pricing/) - MotherDuck Documentation
[^3]: [MotherDuck Authentication](https://motherduck.com/docs/key-tasks/authenticating-and-connecting-to-motherduck/authenticating-to-motherduck/) - MotherDuck Documentation
