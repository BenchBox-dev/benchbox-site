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

> MotherDuck runs DuckDB in the cloud with an ongoing Lite plan and a 7-day Business trial. Validate every command locally on DuckDB at zero cloud cost, then run the exact same BenchBox benchmark on MotherDuck.

**TL;DR**: MotherDuck offers a 7-day Business plan trial plus an ongoing $0 Lite plan with 10 Compute Unit hours (CU-hours) per month of Pulse (on-demand, per-query serverless) compute and 10 GB of storage, with no credit card required. Pin a DuckDB client version supported by your MotherDuck region, validate locally first, and drop temporary databases to stay under 10 GB.

> [!NOTE]
> Verify current MotherDuck plan allowances, compute rates, and supported DuckDB client versions on MotherDuck's documentation before signing up. For shared BenchBox installation, MCP setup, and comparison workflows, see the [series introduction](00-series-intro.md).

---

## Compare MotherDuck's Lite plan and Business trial

- **Trial period**: 7-day free trial of the Business plan (no credit card required for the Business trial or Lite plan)[^1].
- **Lite plan ($0/month)**: 10 CU-hours/month of Pulse compute and 10 GB storage (Pulse instances only)[^1].
- **Paid compute rates**: Pulse (auto-scaling, per-query serverless compute) bills at $0.60/CU-hour (1 CU-second minimum); Standard (dedicated, fixed-size) instances on Business/paid tiers bill at $2.40/hour, plus a $250/organization/month Business base fee and $0.04/GB-month storage[^1].
- **Regions**: Six AWS regions and two Azure regions (chosen once per organization at signup; check MotherDuck docs[^2] for current region availability and post-trial downgrade rules).

---

## Pin your DuckDB version and test locally first

MotherDuck pins supported DuckDB client versions per region. Check MotherDuck's supported DuckDB versions before connecting, and pin a release compatible with both BenchBox and your region:

```bash
uv add "benchbox[duckdb]"
uv add "duckdb==<supported-version>"
```

Because MotherDuck executes DuckDB SQL, debug every command locally on `--platform duckdb` at zero cloud cost before running `--platform motherduck`. Watch the 10 GB Lite storage cap: SF 0.01 (~10 MB) and SF 1 (~1 GB) fit easily, while SF 10 (~10 GB raw) approaches the limit quickly if multiple benchmark databases coexist.

---

## Install DuckDB support and set your MotherDuck token

Run the interactive setup wizard (or verify drivers via MCP with `check_dependencies(platform="motherduck")`):

```bash
uv run benchbox setup --platform motherduck
```

Or export your token from **MotherDuck UI -> Settings -> Access Tokens** (or authenticate interactively via the local DuckDB command-line client)[^3]:

```bash
export MOTHERDUCK_TOKEN="your-motherduck-token"
```

---

## Run TPC-H locally and on MotherDuck

### Validate locally on DuckDB at SF 0.01

```bash
uv run benchbox run --platform duckdb --benchmark tpch --scale 0.01 \
  --output ./benchmark_runs/duckdb-sf001
```

### Preview and validate on MotherDuck at SF 0.01

```bash
uv run benchbox run --platform motherduck --benchmark tpch --scale 0.01 --dry-run ./preview

uv run benchbox run --platform motherduck --benchmark tpch --scale 0.01 \
  --acknowledge-billable-platform --output ./benchmark_runs/motherduck-sf001
```

### Run local DuckDB and MotherDuck side by side at SF 1

```bash
# Local baseline
uv run benchbox run --platform duckdb --benchmark tpch --scale 1 \
  --output ./benchmark_runs/duckdb-sf1

# Cloud run
uv run benchbox run --platform motherduck --benchmark tpch --scale 1 \
  --acknowledge-billable-platform --output ./benchmark_runs/motherduck-sf1

# Compare local vs cloud
uv run benchbox compare \
  ./benchmark_runs/duckdb-sf1/<result>.json \
  ./benchmark_runs/motherduck-sf1/<result>.json
```

Pass `--queries Q1,Q6,Q14` to inspect specific queries during troubleshooting.

---

## Avoid MotherDuck plan and storage traps

- **Pulse vs Standard instance variance**: Check which instance type your account runs in the MotherDuck UI before comparing run-to-run latency variance (Lite runs on Pulse; Standard instances require a paid plan or active Business trial)[^1].
- **10 GB Lite storage ceiling**: List databases in MotherDuck (`SHOW DATABASES;`) and drop temporary benchmark databases right after capturing your result JSON (`DROP DATABASE IF EXISTS <your_benchbox_db>;`).
- **Business plan base fee**: Paid Business plans add a $250/month base fee per organization on top of hourly compute[^1]; include it when comparing post-trial costs.

### Archive results and drop databases before day 7

Export your Pulse usage totals alongside your JSON result files and drop temporary databases before the 7-day Business trial ends.

---

## References

[^1]: [MotherDuck Pricing](https://motherduck.com/product/pricing/) - MotherDuck Documentation
[^2]: [MotherDuck Billing](https://motherduck.com/docs/about-motherduck/billing/pricing/) - MotherDuck Documentation
[^3]: [MotherDuck Authentication](https://motherduck.com/docs/key-tasks/authenticating-and-connecting-to-motherduck/authenticating-to-motherduck/) - MotherDuck Documentation

---

*Questions or feedback? [Open an issue](https://github.com/BenchBox-dev/BenchBox/issues) or join the discussion.*
