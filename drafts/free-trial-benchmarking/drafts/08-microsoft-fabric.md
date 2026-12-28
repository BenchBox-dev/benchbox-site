---
blogpost: true
date: [TODO: set on publication]
author: Joe Harris
series: free-trial-benchmarking
post_number: 8
type: tutorial
tags: [benchmarking, benchbox, tutorial, fabric, azure, free-trial]
meta_description: "Benchmark Microsoft Fabric's 60-day trial capacity with BenchBox on fabric_dw while avoiding throttling, destructive table loads, and workspace conflicts."
hold: "Pending live vendor verification and real BenchBox runs (2027 schedule)"
---

# Free trial benchmarking: Microsoft Fabric

Microsoft Fabric offers a 60-day capacity trial (provisioned as F4 or F64 trial capacity) instead of a dollar credit pool. Exceeding capacity throttles queries rather than stopping billing, so isolate runs and check Fabric Capacity Metrics after every test.

**TL;DR**: Fabric's 60-day trial provides shared Capacity Units (F4 or F64 depending on tenant/provisioning) plus OneLake storage. Run BenchBox against a dedicated, empty Fabric Data Warehouse (`--platform fabric_dw`) via Azure CLI login and verify zero throttling in Fabric Capacity Metrics.

> [!NOTE]
> Verify current Fabric trial capacity size (F4 vs F64), tenant eligibility, and Spark billing rules on Microsoft Learn before signing up. Shared installation and result workflows live in the [series introduction](00-series-intro.md).

---

## Check Fabric trial capacity and throttling rules

- **Capacity and window**: 60-day trial capacity (**F4 or F64** depending on tenant eligibility and Microsoft's current trial allocation) plus OneLake storage[^1]. Requires an eligible Microsoft Entra work or school tenant (personal accounts are ineligible; tenant admins may need to enable Fabric trials)[^1].
- **Progressive throttling**: Fabric smooths short bursts, then throttles sustained overage in three stages: interactive delays, interactive rejections, and background rejections[^4]. Discard any benchmark run that hits throttling, because delayed queries skew timings.
- **After 60 days**: Trial capacity expires; export data or migrate workspaces to a paid capacity beforehand[^1][^2].

---

## Run benchmarks in a dedicated, idle workspace

Because Fabric capacity is shared across every Power BI report, data refresh, pipeline, notebook, and warehouse assigned to that capacity, run benchmarks in a dedicated workspace while no other jobs run. Install the **Fabric Capacity Metrics** app (not pre-installed by default) and inspect it before and after every run to verify zero throttling[^4].

---

## Install drivers and authenticate with Azure

Install the Fabric Data Warehouse extra (plus Microsoft ODBC Driver 18 for SQL Server):

```bash
uv add "benchbox[fabric]"
```

(Fabric Spark is also available via the Python API; the `fabric-spark` CLI adapter does not accept `workspace_id` or `lakehouse_id` as `--platform-option` keys, so this CLI playbook focuses on the runnable `fabric_dw` Warehouse path.)

Authenticate through Azure CLI (`az login` locally, or service principal credentials):

```bash
az login
```

Collect three values from `app.fabric.microsoft.com`: `server` (your warehouse SQL connection host under **Settings -> SQL connection string**), `workspace` (workspace name), and `database` (warehouse name). `fabric_dw` reads these from `--platform-option` flags rather than `FABRIC_*` environment variables.

---

## Run TPC-H on Fabric Data Warehouse

> [!WARNING]
> Use an empty warehouse or a dedicated schema. BenchBox replaces tables named `orders`, `customer`, and other benchmark tables during loading, even without `--force`.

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
  --phases generate,load,power --acknowledge-billable-platform \
  --output ./benchmark_runs/fabric-dw-sf001
```

### Run SF 1 baselines and compare configurations

Run SF 1 (`--scale 1`, `--output ./benchmark_runs/fabric-dw-sf1-untuned`), verify zero throttling in the Fabric Capacity Metrics app, and compare matching SF 1 runs (for example, untuned vs tuned):

```bash
uv run benchbox run --platform fabric_dw --benchmark tpch --scale 1 \
  --platform-option server=your-endpoint.datawarehouse.fabric.microsoft.com \
  --platform-option workspace=your-workspace-name \
  --platform-option database=your-warehouse-name \
  --phases generate,load,power --acknowledge-billable-platform \
  --output ./benchmark_runs/fabric-dw-sf1-untuned

uv run benchbox compare \
  ./benchmark_runs/fabric-dw-sf1-untuned/results/*.json \
  ./benchmark_runs/fabric-dw-sf1-tuned/results/*.json
```

---

## Export results and delete staging data before day 60

Archive your JSON result files and Capacity Metrics summaries, and delete temporary benchmark tables and OneLake staging files before day 60.

---

## References

[^1]: [Microsoft Fabric Trial](https://learn.microsoft.com/en-us/fabric/fundamentals/fabric-trial) - Microsoft Documentation
[^2]: [Microsoft Fabric Pricing](https://azure.microsoft.com/en-us/pricing/details/microsoft-fabric/) - Azure Documentation
[^3]: [Fabric Spark Billing and Capacity Management](https://learn.microsoft.com/en-us/fabric/data-engineering/billing-capacity-management-for-spark) - Microsoft Documentation
[^4]: [Microsoft Fabric Throttling](https://learn.microsoft.com/en-us/fabric/enterprise/throttling) - Microsoft Documentation
