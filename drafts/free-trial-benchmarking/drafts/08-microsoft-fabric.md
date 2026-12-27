---
blogpost: true
date: [TODO: set on publication]
author: Joe Harris
series: free-trial-benchmarking
post_number: 8
type: tutorial
tags: [benchmarking, benchbox, tutorial, fabric, azure, free-trial]
meta_description: "Benchmark Microsoft Fabric's 60-day 64 CU trial with BenchBox across fabric_dw and fabric-spark while avoiding capacity throttling and CLI option mismatches."
hold: "Pending live vendor verification and real BenchBox runs (2027 schedule)"
---

# Free trial benchmarking: Microsoft Fabric

> Microsoft Fabric offers a 60-day capacity trial (64 Capacity Units) instead of a dollar credit pool. Exceeding capacity throttles queries rather than stopping billing, so isolate runs and check Fabric Capacity Metrics after every test.

**TL;DR**: Microsoft Fabric's 60-day trial grants 64 Capacity Units (CU, Fabric's shared compute pool equivalent to an F64 SKU) plus OneLake (Fabric's built-in cloud storage layer). BenchBox supports both Fabric Data Warehouse (`--platform fabric_dw`) and Fabric Spark (`--platform fabric-spark`), authenticating via Azure and reading workspace details from `--platform-option` flags.

> [!NOTE]
> Verify current Fabric trial capacity limits, eligibility rules, and Spark billing behavior on Microsoft Learn before signing up. For shared BenchBox installation, MCP setup, and comparison workflows, see the [series introduction](00-series-intro.md).

---

## Check Fabric trial capacity and throttling rules

- **Capacity and window**: 64 CUs and OneLake storage for 60 days[^1]. Requires an eligible Microsoft Entra work or school tenant (personal accounts are ineligible; tenant admins may need to enable Fabric trials)[^1].
- **Progressive throttling**: Fabric smooths short bursts, then throttles sustained overage in three stages: interactive delays, interactive rejections, and background rejections[^4]. Discard any benchmark run that hits throttling, because delayed queries skew timings.
- **After 60 days**: Trial capacity expires; export data or migrate workspaces to a paid capacity beforehand[^1][^2].

---

## Run benchmarks in a dedicated, idle workspace

Because Fabric capacity is shared across every Power BI report, data refresh, pipeline, notebook, and warehouse assigned to that capacity, run benchmarks in a dedicated workspace while no other jobs run. Install the **Fabric Capacity Metrics** app (not pre-installed by default) and inspect it before and after every run to verify zero throttling[^4].

---

## Install drivers and authenticate with Azure

Install the extra matching your engine (verify via MCP with `check_dependencies(platform="fabric_dw")` or `fabric-spark`):

```bash
# Fabric Data Warehouse (SQL mode: --platform fabric_dw; also install Microsoft ODBC Driver 18)
uv add "benchbox[fabric]"

# Fabric Spark (--platform fabric-spark, remote Spark sessions via Fabric's Livy API)
uv add "benchbox[cloud-spark-azure]"
```

### Sign in to Azure and collect Fabric IDs

Both Fabric adapters authenticate through Azure's default credential chain (`az login` locally, or `AZURE_TENANT_ID`, `AZURE_CLIENT_ID`, and `AZURE_CLIENT_SECRET` for service principals):

```bash
az login
```

Pass Fabric identifiers with `--platform-option` flags rather than environment variables. Note the naming split between the two adapters:

- **`fabric_dw`** (underscore) takes `server` (your warehouse's SQL connection host under **Settings -> SQL connection string** in `app.fabric.microsoft.com`), `workspace` (**name**), and `database` (warehouse name).
- **`fabric-spark`** (hyphen) takes `workspace_id` (**GUID**, found in the workspace URL `/groups/<workspace-guid>/`) and `lakehouse_id` (**GUID**, found in the lakehouse URL `/lakehouses/<lakehouse-guid>`).

---

## Run TPC-H on Fabric Data Warehouse and Spark

### Preview and validate `fabric_dw` at SF 0.01

```bash
uv run benchbox run --platform fabric_dw --benchmark tpch --scale 0.01 \
  --platform-option server=your-endpoint.datawarehouse.fabric.microsoft.com \
  --platform-option workspace=your-workspace-name \
  --platform-option database=your-warehouse-name \
  --dry-run ./preview

uv run benchbox run --platform fabric_dw --benchmark tpch --scale 0.01 \
  --platform-option server=your-endpoint.datawarehouse.fabric.microsoft.com \
  --platform-option workspace=your-workspace-name \
  --platform-option database=your-warehouse-name \
  --acknowledge-billable-platform --output ./benchmark_runs/fabric-dw-sf001
```

### Validate `fabric-spark` at SF 0.01

```bash
uv run benchbox run --platform fabric-spark --benchmark tpch --scale 0.01 \
  --platform-option workspace_id=your-workspace-guid \
  --platform-option lakehouse_id=your-lakehouse-guid \
  --acknowledge-billable-platform --output ./benchmark_runs/fabric-spark-sf001
```

### Run SF 1 baselines and compare engines

Repeat both commands with `--scale 1` (`--output ./benchmark_runs/fabric-dw-sf1` and `./benchmark_runs/fabric-spark-sf1`), confirm zero throttling in the Fabric Capacity Metrics app, and compare saved runs:

```bash
uv run benchbox compare \
  ./benchmark_runs/fabric-dw-sf1/<result>.json \
  ./benchmark_runs/fabric-spark-sf1/<result>.json
```

Pass `--queries Q1,Q6,Q14` for targeted checks.

---

## Avoid Fabric capacity and configuration traps

- **Adapter naming and option mismatch**: Double-check underscore `fabric_dw` (`workspace` name) versus hyphen `fabric-spark` (`workspace_id` GUID); neither adapter reads `FABRIC_*` environment variables.
- **Unchecked throttling**: Always inspect the Fabric Capacity Metrics app after SF 1 and SF 10 runs and discard any throttled timings[^4]. Also review workspace Spark pool settings if evaluating Spark autoscale billing[^3].

### Export results and delete staging data before day 60

Archive your JSON result files and Capacity Metrics summaries, and delete temporary benchmark tables and OneLake staging files before day 60.

---

## References

[^1]: [Microsoft Fabric Trial](https://learn.microsoft.com/en-us/fabric/fundamentals/fabric-trial) - Microsoft Documentation
[^2]: [Microsoft Fabric Pricing](https://azure.microsoft.com/en-us/pricing/details/microsoft-fabric/) - Azure Documentation
[^3]: [Fabric Spark Billing and Capacity Management](https://learn.microsoft.com/en-us/fabric/data-engineering/billing-capacity-management-for-spark) - Microsoft Documentation
[^4]: [Microsoft Fabric Throttling](https://learn.microsoft.com/en-us/fabric/enterprise/throttling) - Microsoft Documentation

---

*Questions or feedback? [Open an issue](https://github.com/BenchBox-dev/BenchBox/issues) or join the discussion.*
