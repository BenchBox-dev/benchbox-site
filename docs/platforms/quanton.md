---
tags: [intermediate, guide, quanton, cloud-platform, spark]
---

<!-- Copyright 2026 Joe Harris / BenchBox Project. Licensed under the MIT License. -->

# Onehouse Quanton Platform

Onehouse Quanton is a serverless managed Spark compute runtime that delivers 2-3x better price-performance versus AWS EMR and Databricks, with multi-table-format support for Apache Hudi, Apache Iceberg, and Delta Lake.

## Features

- **Multi-format native** - Hudi, Iceberg, and Delta Lake support
- **Serverless Spark** - No cluster management overhead
- **Apache XTable** - Cross-format metadata translation
- **Cost-efficient** - No per-cluster fees, pay-as-you-go compute
- **Open standards** - 100% Spark SQL compatible

## Prerequisites

- Onehouse account ([onehouse.ai](https://www.onehouse.ai/))
- AWS account with S3 access for data staging
- Onehouse API key

## Installation

```bash
pip install requests boto3
```

Install the required dependencies directly. There is no dedicated BenchBox extra for Quanton.

## Configuration

### Environment Variables (Recommended)

```bash
export ONEHOUSE_API_KEY=your-onehouse-api-key
```

### CLI Options

```bash
benchbox run --platform quanton --benchmark tpch --scale 1.0 \
  --table-format delta \
  --platform-option api_key=your-api-key \
  --platform-option s3_staging_dir=s3://your-bucket/benchbox-data \
  --platform-option table_format=delta
```

## Platform Options

| Option | Default | Description |
|--------|---------|-------------|
| `api_key` | (env) | Onehouse API key |
| `s3_staging_dir` | (required) | S3 path for data staging (e.g., s3://bucket/path) |
| `region` | us-east-1 | AWS region for cluster deployment |
| `database` | benchbox | Database name for benchmarks |
| `table_format` | iceberg | Table format: iceberg, hudi, or delta |
| `compute_size` | small | Cluster size: small, medium, large, xlarge |

The Hudi settings `record_key`, `precombine_field`, and `hudi_table_type`, and the job `timeout_minutes`, are
`QuantonAdapter` keyword arguments in the Python API. The CLI does not accept them. In the Python API, the cluster
size argument is `compute_size`.

## Table Format Selection

Quanton supports three open table formats. BenchBox 0.6.1 can load generated data only into Delta Lake tables on it:

| Format | Best For | Key Features |
|--------|----------|--------------|
| **Iceberg** | Enterprise data lakes, multi-engine access | Schema evolution, hidden partitioning, partition evolution |
| **Hudi** | Streaming workloads, record-level updates | Record-level ACID, incremental processing, efficient upserts |
| **Delta** | Databricks interop, time travel queries | ACID transactions, unified batch/streaming |

### Iceberg (Default)

Iceberg is the adapter's default table format. BenchBox 0.6.1 cannot load generated data into Iceberg tables on
Quanton, so set `--table-format delta --platform-option table_format=delta`.

### Hudi

```python
from benchbox.platforms.onehouse import QuantonAdapter

adapter = QuantonAdapter(
    s3_staging_dir="s3://bucket/data",
    table_format="hudi",
    record_key="l_orderkey",
    precombine_field="l_shipdate",
)
```

Hudi requires `record_key` for write operations, and the CLI cannot set it. BenchBox 0.6.1 cannot load generated data
into Hudi tables on Quanton.

### Delta Lake

```bash
benchbox run --platform quanton --benchmark tpch --scale 1.0 --table-format delta \
  --platform-option s3_staging_dir=s3://bucket/data \
  --platform-option table_format=delta
```

## Usage Examples

### Basic Benchmark

```bash
benchbox run --platform quanton --benchmark tpch --scale 1.0 --table-format delta \
  --platform-option s3_staging_dir=s3://my-bucket/benchbox \
  --platform-option table_format=delta
```

### Production Benchmark

```bash
benchbox run --platform quanton --benchmark tpch --scale 10.0 --table-format delta \
  --platform-option s3_staging_dir=s3://my-bucket/benchbox \
  --platform-option compute_size=medium \
  --platform-option table_format=delta
```

### Python API

```python
from pathlib import Path

from benchbox import TPCH
from benchbox.platforms.onehouse import QuantonAdapter

adapter = QuantonAdapter(
    api_key="your-onehouse-api-key",
    s3_staging_dir="s3://my-bucket/benchbox-data",
    region="us-east-1",
    table_format="delta",
    compute_size="small",
)

benchmark = TPCH(scale_factor=1.0)
data_dir = Path("/path/to/tpch/delta")  # data generated with --table-format delta

connection = adapter.create_connection()
adapter.create_schema(benchmark, connection)
adapter.stage_and_register_tables(
    benchmark, connection, data_dir, ["lineitem", "orders", "customer"], "delta", "delta"
)

result = adapter.execute_query(connection, "SELECT COUNT(*) FROM lineitem", "count_lineitem")

adapter.close()
```

## Cluster Sizing

| Size | Workers | Recommended Scale | Use Case |
|------|---------|-------------------|----------|
| Small | 1-2 | SF 0.01-1.0 | Development, testing |
| Medium | 2-5 | SF 1.0-10.0 | Standard benchmarks |
| Large | 5-10 | SF 10.0-100.0 | Production workloads |
| XLarge | 10+ | SF 100.0+ | Large-scale analytics |

## Hudi-Specific Configuration

When using Hudi table format, additional configuration is required. Set it through `QuantonAdapter` keyword arguments
in the Python API.

### Record Key

The record key uniquely identifies each record for ACID operations. Pass one column or a comma-separated composite key:

```python
QuantonAdapter(s3_staging_dir="s3://bucket/data", table_format="hudi", record_key="l_orderkey,l_linenumber")
```

The adapter applies the same record key to every table it creates.

### Precombine Field

The precombine field orders records during deduplication:

```python
QuantonAdapter(s3_staging_dir="s3://bucket/data", table_format="hudi", record_key="l_orderkey", precombine_field="l_shipdate")
```

This example uses a date field for ordering.

### Table Type

Choose between COPY_ON_WRITE (faster reads) or MERGE_ON_READ (faster writes):

```python
QuantonAdapter(s3_staging_dir="s3://bucket/data", table_format="hudi", record_key="l_orderkey", hudi_table_type="MERGE_ON_READ")
```

`COPY_ON_WRITE` is the default and suits analytics workloads. `MERGE_ON_READ` suits write-heavy workloads.

## Cost Optimization

### Serverless Benefits

- No idle cluster costs
- Pay only for compute time used
- Automatic scaling based on workload

### Cluster Auto-Stop

Clusters automatically terminate after idle timeout (default: 15 minutes).

### S3 Data Reuse

Data staged to S3 is reused across runs:

```bash
benchbox run --platform quanton --benchmark tpch --scale 1.0 --table-format delta \
  --platform-option s3_staging_dir=s3://bucket/data \
  --platform-option table_format=delta

benchbox run --platform quanton --benchmark tpch --scale 1.0 --table-format delta \
  --platform-option s3_staging_dir=s3://bucket/data \
  --platform-option table_format=delta
```

The first run uploads the data. Subsequent runs skip the upload.

## Troubleshooting

### Authentication Failed

Verify that the API key is valid:

```bash
curl -H "Authorization: Bearer $ONEHOUSE_API_KEY" \
  https://api.onehouse.ai/v1/health
```

### S3 Access Denied

Ensure your AWS credentials have access to the S3 staging bucket:

```bash
aws s3 ls s3://your-bucket/benchbox-data/
```

### Job Timeout

For large-scale benchmarks, increase the per-query timeout (default 60 minutes) in the Python API:

```python
QuantonAdapter(s3_staging_dir="s3://bucket/data", timeout_minutes=120)
```

### Hudi Write Failures

Ensure `record_key` is specified for Hudi format. Without it, BenchBox logs a "No record_key configured" warning and
uses a placeholder key column named `<table>_key`, which the benchmark tables do not have. Fix it by passing the
`record_key` argument:

```python
QuantonAdapter(s3_staging_dir="s3://bucket/data", table_format="hudi", record_key="primary_key_column")
```

## Related Documentation

- [Databricks](databricks.md) - Alternative lakehouse platform
- [Spark](spark.md) - Open-source Spark
- [Open Table Formats Guide](../advanced/format-conversion.md) - Delta, Iceberg, and Hudi comparison
- [Platform Comparison](comparison-matrix.md) - Full platform matrix
