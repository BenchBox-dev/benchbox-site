---
blogpost: true
date: [TODO: set on publication]
author: Joe Harris
series: free-trial-benchmarking
post_number: 8
type: tutorial
tags: benchmarking, benchbox, tutorial, fabric, azure, free-trial
meta_description: "How to benchmark Microsoft Fabric's 60-day 64 CU trial with BenchBox v0.6.0 across fabric_dw and fabric-spark using --platform-option."
hold: "Pending live vendor verification and real BenchBox runs (2027 schedule)"
---

# Free trial benchmarking: Microsoft Fabric

> Microsoft Fabric offers a capacity-based 60-day trial (64 CU) instead of a dollar credit pool. Exceeding capacity throttles queries rather than halting them, so monitor Fabric Capacity Metrics and run benchmarks in isolation.

**TL;DR**: Microsoft Fabric's trial provides 64 Capacity Units (CU) over 60 days with OneLake storage (verify current terms and eligibility before sign-up). BenchBox v0.6.0 supports both Fabric Data Warehouse (`--platform fabric_dw`) and Fabric Spark (`--platform fabric-spark`), configured via `--platform-option` flags and Azure authentication rather than custom `FABRIC_*` environment variables.

> [!NOTE]
> Trial capacity limits, CU pricing, Spark autoscale billing rules, and throttling thresholds require live verification on Microsoft Learn before publication. Measured BenchBox v0.6.0 timings will be recorded before lifting the hold.

---

## What you get

**Trial planning figures (verify on Microsoft Learn[^1][^2]):**

- **Capacity**: 64 CU trial capacity[^1]
- **Duration**: 60 days[^1]
- **Storage**: OneLake storage included up to trial quota
- **Prerequisite**: Supported Microsoft / Power BI account eligible for Fabric trial[^1]

**Capacity throttling vs. credit cutoffs[^4]:**

Instead of stopping immediately when credits hit zero, Fabric smooths burst usage and applies progressive throttling when sustained demand exceeds capacity: interactive delays first, then interactive rejections, and finally background rejections during severe overage[^4]. For benchmark validity, avoid running while throttled, because throttling distorts query timings.

**When the trial ends[^1]:**

Trial capacity expires at 60 days; migrate workspaces to a paid Fabric capacity or export your data and result files beforehand.

---

## Explore with MCP

Before consuming trial capacity, connect `benchbox-mcp` to your AI assistant:

1. **Check drivers:** Call `check_dependencies(platform="fabric_dw")` for SQL Warehouse mode or `check_dependencies(platform="fabric-spark")` for Spark mode.
2. **Inspect benchmark metadata:** Call `get_benchmark_info(benchmark="tpch")` to inspect table and query details.
3. **Preview without touching capacity:** Call `run_benchmark(platform="fabric_dw", benchmark="tpch", scale_factor=0.01, dry_run=true)` or run `--dry-run ./preview` from the CLI.

---

## The game plan

### Isolating benchmark runs from capacity noise

Because Fabric capacity is shared across every workspace item assigned to that trial capacity (Power BI semantic models, pipelines, notebooks, warehouses), run benchmarks in a dedicated workspace with no competing background refreshes. Check the Fabric Capacity Metrics app before and after each run to confirm zero throttling occurred during measured queries[^4].

### Scaling progression

1. **SF 0.01 on `fabric_dw`**: Confirm ODBC Driver 18, Azure authentication, OneLake staging, and 22/22 validation.
2. **SF 0.01 on `fabric-spark`**: Confirm Livy/Spark session startup and validation if evaluating Spark mode.
3. **SF 1 on `fabric_dw` and/or `fabric-spark`**: Collect baseline JSON result files and confirm zero throttling in Capacity Metrics.
4. **SF 10**: Run only if SF 1 capacity usage shows enough headroom to complete without triggering throttling.

---

## BenchBox setup

### Install dependencies

```bash
# Fabric Data Warehouse (SQL mode: --platform fabric_dw)
uv add "benchbox[fabric]"

# Fabric Spark (--platform fabric-spark)
uv add "benchbox[cloud-spark-azure]"
```

For `fabric_dw`, also install Microsoft ODBC Driver 18 for SQL Server on your client machine.

### Authentication and platform options

BenchBox's `fabric_dw` and `fabric-spark` adapters authenticate through Azure (`DefaultAzureCredential` via `az login` or `AZURE_TENANT_ID`, `AZURE_CLIENT_ID`, and `AZURE_CLIENT_SECRET`) and read workspace, server, database, and lakehouse identifiers from `--platform-option` flags (there are no `FABRIC_WORKSPACE_ID` / `FABRIC_WAREHOUSE_ID` / `FABRIC_LAKEHOUSE_ID` environment variables in BenchBox `v0.6.0`).

```bash
# Authenticate interactively with Azure CLI (recommended for local trials)
az login

# Or configure service-principal environment variables for DefaultAzureCredential:
export AZURE_TENANT_ID="your-tenant-id"
export AZURE_CLIENT_ID="your-client-id"
export AZURE_CLIENT_SECRET="your-client-secret"
```

Find your SQL analytics endpoint (`server`), workspace name/ID, warehouse database name, or lakehouse ID in the Fabric portal (`app.fabric.microsoft.com`) under workspace item settings.

---

## Running the benchmarks

### Step 1: Preview locally

```bash
uv run benchbox run --platform fabric_dw --benchmark tpch --scale 0.01 \
  --platform-option server=your-endpoint.datawarehouse.fabric.microsoft.com \
  --platform-option workspace=your-workspace-name \
  --platform-option database=your-warehouse-name \
  --dry-run ./preview
```

### Step 2: Validate `fabric_dw` at SF 0.01

```bash
uv run benchbox run --platform fabric_dw --benchmark tpch --scale 0.01 \
  --platform-option server=your-endpoint.datawarehouse.fabric.microsoft.com \
  --platform-option workspace=your-workspace-name \
  --platform-option database=your-warehouse-name \
  --acknowledge-billable-platform \
  --output ./benchmark_runs/fabric-dw-sf001
```

### Step 3: Validate `fabric-spark` at SF 0.01

```bash
uv run benchbox run --platform fabric-spark --benchmark tpch --scale 0.01 \
  --platform-option workspace_id=your-workspace-guid \
  --platform-option lakehouse_id=your-lakehouse-guid \
  --acknowledge-billable-platform \
  --output ./benchmark_runs/fabric-spark-sf001
```

### Step 4: Baseline at SF 1

Run the same commands with `--scale 1` once SF 0.01 completes cleanly, and verify in the Fabric Capacity Metrics app that no throttling occurred during execution. Use `--queries Q1,Q6,Q14` for targeted checks.

---

## Reproducing and comparing

Compare `fabric_dw` and `fabric-spark` runs at the same scale factor from the CLI:

```bash
uv run benchbox compare \
  ./benchmark_runs/fabric-dw-sf1/<result>.json \
  ./benchmark_runs/fabric-spark-sf1/<result>.json
```

Or inspect saved runs via MCP with `get_results` and `analyze_results`. Measured Fabric SF 0.01 and SF 1 timings and CU consumption will be added after verified live runs.

---

## Trial traps to avoid

### 1. Exporting unread `FABRIC_*` environment variables

**The trap**: Exporting `FABRIC_WORKSPACE_ID` or `FABRIC_WAREHOUSE_ID` and expecting BenchBox to pick them up automatically.

**The fix**: Pass `server`, `workspace`, and `database` via `--platform-option` for `fabric_dw`, and `workspace_id` and `lakehouse_id` via `--platform-option` for `fabric-spark`.

### 2. Sharing the trial capacity with other workloads

**The trap**: Running Power BI dataset refreshes or pipelines on the same capacity skews benchmark timings and triggers throttling[^4].

**The fix**: Isolate benchmarks in a dedicated workspace and run them when no other capacity jobs are active.

### 3. Ignoring throttling during a measured run

**The trap**: Treating throttled SF 10 timings as representative baseline performance.

**The fix**: Inspect the Fabric Capacity Metrics app after every run and discard or flag any run that experienced throttling.

### 4. Overlooking Spark billing and pool settings

**The trap**: Running default Spark pools without reviewing Fabric Spark capacity billing behavior[^3].

**The fix**: Review workspace Spark pool and autoscale billing settings before running larger scale factors.

### Cleanup checklist before the 60-day trial ends

- [ ] Copy all JSON result files from your `--output` directory
- [ ] Export CU utilization screenshots or summaries from the Fabric Capacity Metrics app
- [ ] Delete temporary benchmark tables and OneLake staging files
- [ ] Decide whether to assign the workspace to paid capacity or export artifacts before expiration

---

## Summary

1. Install `benchbox[fabric]` for `fabric_dw` (plus ODBC Driver 18) or `benchbox[cloud-spark-azure]` for `fabric-spark`.
2. Authenticate via Azure (`az login` or service-principal variables) and pass Fabric identifiers via `--platform-option`.
3. Preview with `--dry-run ./preview`, validate at SF 0.01, and verify zero throttling in Fabric Capacity Metrics before comparing SF 1+ runs.
4. Export JSON result files before the 60-day capacity trial expires.

---

## References

[^1]: [Microsoft Fabric Trial](https://learn.microsoft.com/en-us/fabric/fundamentals/fabric-trial) - Microsoft Documentation
[^2]: [Microsoft Fabric Pricing](https://azure.microsoft.com/en-us/pricing/details/microsoft-fabric/) - Azure Documentation
[^3]: [Fabric Spark Billing and Capacity Management](https://learn.microsoft.com/en-us/fabric/data-engineering/billing-capacity-management-for-spark) - Microsoft Documentation
[^4]: [Microsoft Fabric Throttling](https://learn.microsoft.com/en-us/fabric/enterprise/throttling) - Microsoft Documentation

---

*Questions or feedback? [Open an issue](https://github.com/BenchBox-dev/BenchBox/issues) or join the discussion.*
