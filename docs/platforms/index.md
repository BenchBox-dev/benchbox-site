---
tags: [guide]
---

<!-- Copyright 2026 Joe Harris / BenchBox Project. Licensed under the MIT License. -->

# Platform Documentation

Documentation for database platforms supported by BenchBox.

## Platform Guides

- [Platform Selection Guide](platform-selection-guide.md) - Choose the right platform for your needs
- [Quick Reference](quick-reference.md) - Quick comparison and feature matrix
- [Comparison Matrix](comparison-matrix.md) - Detailed platform comparison
- [Support Status](support-status.md) - Registry support taxonomy and optional import diagnostics
- [**Deployment Modes**](deployment-modes.md) - Platform deployment architecture (local, self-hosted, cloud)

## DataFrame Platforms (Native API)

BenchBox supports benchmarking DataFrame libraries using their native APIs instead of SQL. This enables direct performance comparison between SQL and DataFrame paradigms on identical workloads.

- [**DataFrame Platforms Overview**](dataframe.md) - Architecture, installation, and usage guide

### Available DataFrame Platforms

| Platform | CLI Name | Family | Status | Documentation |
|----------|----------|--------|--------|---------------|
| **Polars** | `polars-df` | Expression | Production-ready | [Polars DataFrame](polars.md) |
| **Pandas** | `pandas-df` | Pandas | Production-ready | [Pandas DataFrame](pandas-dataframe.md) |
| **Dask** | `dask-df` | Pandas | Production-ready | [Dask DataFrame](dask-dataframe.md) |
| **cuDF** | `cudf-df` | Pandas | Production-ready | [cuDF DataFrame](cudf.md) |
| **PySpark** | `pyspark-df` | Expression | Production-ready | [PySpark DataFrame](pyspark-dataframe.md) |
| **LakeSail** | `lakesail-df` | Expression | Production-ready | [LakeSail DataFrame](lakesail.md) |
| **DataFusion** | `datafusion-df` | Expression | Production-ready | [DataFusion DataFrame](datafusion-dataframe.md) |
| **Databricks** | `databricks-df` | Expression | Production-ready | [Databricks DataFrame](databricks-dataframe.md) |

```bash
benchbox run --platform polars-df --benchmark tpch --scale 0.1
benchbox run --platform pandas-df --benchmark tpch --scale 0.1
benchbox run --platform dask-df --benchmark tpch --scale 0.1
benchbox run --platform cudf-df --benchmark ssb --scale 0.1
benchbox run --platform pyspark-df --benchmark tpch --scale 0.1
benchbox run --platform lakesail-df --benchmark tpch --scale 0.1
benchbox run --platform datafusion-df --benchmark tpch --scale 0.1
benchbox run --platform databricks-df --benchmark tpch --scale 0.1

benchbox run --platform polars --benchmark tpch --scale 0.1
benchbox run --platform polars-df --benchmark tpch --scale 0.1
```

Polars is the recommended starting point because it is fast. Pandas offers a familiar API. Dask is distributed. cuDF runs on GPUs and works on Linux only. PySpark fits the Spark ecosystem. LakeSail runs on Sail, a fast Spark-compatible engine. Databricks uses Databricks Connect.

The last two commands compare SQL and DataFrame execution on the same workload: `--platform polars` is SQL mode and `--platform polars-df` is DataFrame mode.

## SQL Platforms

### Core Local Databases

These platforms are included in the base BenchBox installation with no additional dependencies:

- [**DuckDB**](duckdb.md) - Embedded analytical database (default local platform)
- [**SQLite**](sqlite.md) - Embedded row-store database for lightweight testing

### Local/Embedded Analytics Engines

- [Apache DataFusion](datafusion.md) - Rust-based in-memory query engine
- [ClickHouse Local](clickhouse-local-mode.md) - Embedded ClickHouse via chDB (zero-config)
- [ClickHouse Server](clickhouse-server.md) - Self-hosted ClickHouse via clickhouse-driver
- [Polars](polars.md) - High-performance DataFrame library with SQL support

### Traditional Relational Databases

- [PostgreSQL](postgresql.md) - Open-source relational database with TimescaleDB support
- [CedarDB](cedardb.md) - High-performance HTAP engine over PostgreSQL wire protocol (formerly Umbra)
- [GizmoSQL](gizmosql.md) - DuckDB over Arrow Flight SQL through the official ADBC driver (experimental)
- [Hardcharger](hardcharger.md) - GizmoData's distributed DuckDB-SQL server over the Chargewire protocol (beta)

### PostgreSQL Extensions

- [pg_duckdb](pg_duckdb.md) - DuckDB-powered Postgres extension for vectorized OLAP
- [pg_mooncake](pg_mooncake.md) - Columnar storage for Postgres with Iceberg and Delta Lake support
- [paradedb](paradedb.md) - Hybrid search and analytics Postgres distribution (BM25 via pg_search)
- [citus](citus.md) - Distributed Postgres extension with sharded tables

### Self-Hosted OLAP Databases

- [StarRocks](starrocks.md) - MPP columnar OLAP database (MySQL protocol + Stream Load)
- [Apache Doris](doris.md) - MPP real-time analytical database (MySQL protocol + Stream Load)
- [SingleStore](singlestore.md) - Distributed SQL with columnstore analytics (MySQL protocol + LOAD DATA)
- [QuestDB](questdb.md) - Time-series database (PostgreSQL wire protocol + REST API)

### Distributed SQL Engines

- [PrestoDB](presto.md) - Distributed SQL query engine (Facebook fork)
- [Trino](trino.md) - Distributed SQL query engine (community fork, formerly PrestoSQL)
- [Apache Spark](spark.md) - Unified analytics engine for large-scale data processing
- [LakeSail Sail](lakesail.md) - High-performance Spark-compatible engine (Spark Connect)
- [Apache Gluten + Velox](velox.md) - Spark plugin that offloads physical operators to a vectorized C++ engine (Linux-only, Docker on macOS/Windows)

### Cloud Data Warehouses

- [**ClickHouse Cloud**](clickhouse-cloud.md) - Managed ClickHouse service (inherits ClickHouse dialect)
- [**Snowflake**](snowflake.md) - Cloud-native data platform (AWS, Azure, GCP)
- [**Databricks**](databricks.md) - Lakehouse platform with Unity Catalog support
- [**Onehouse Quanton**](quanton.md) - Serverless Spark with multi-format support (Hudi, Iceberg, Delta)
- [**Google BigQuery**](bigquery.md) - Serverless data warehouse
- [**Amazon Redshift**](redshift.md) - Columnar data warehouse
- [**MotherDuck**](motherduck.md) - Serverless DuckDB cloud (inherits DuckDB dialect)
- [**DuckLake**](ducklake.md) - DuckDB lakehouse format (Parquet data + SQL catalog; inherits DuckDB dialect)
- [**Starburst**](starburst.md) - Managed Trino / Starburst Galaxy (inherits Trino dialect)
- [Amazon Athena](athena.md) - Serverless query service for S3
- [Firebolt](firebolt.md) - High-performance cloud analytics (Core + Cloud modes)
- [Databend](databend.md) - Cloud-native OLAP warehouse (Snowflake-compatible SQL, S3/MinIO storage)
- [Azure Synapse Analytics](azure-platforms.md) - Microsoft cloud analytics platform
- [Microsoft Fabric Warehouse](microsoft-fabric.md) - T-SQL warehouse with OneLake-native storage
- [Microsoft Fabric Lakehouse SQL](fabric-lakehouse.md) - Read-only SQL endpoint over Fabric lakehouses
- [TimescaleDB / TigerData](timescaledb.md) - TimescaleDB with managed TigerData cloud mode (`timescaledb:cloud`)

### GPU-Accelerated Platforms

- [CUDF](cudf.md) - NVIDIA RAPIDS GPU-accelerated DataFrames

## Platform Categories

### By Installation Complexity

**Zero Config** (included in base install):

- DuckDB, SQLite

**Single Extra** (one `pip install` command):

- DataFusion, Polars, PostgreSQL, ClickHouse

**Cloud SDK Required** (authentication setup needed):

- Databricks SQL, Databend, BigQuery, Redshift, Snowflake, Amazon Athena, Firebolt, Azure Synapse Analytics

**Infrastructure Required** (external cluster needed):

- Trino, Presto, Spark, LakeSail, Gluten+Velox (Linux/Docker), StarRocks, Doris, QuestDB, ClickHouse (server mode)

### By Use Case

**Local Development & Testing:**

- DuckDB (recommended), SQLite, DataFusion, Polars

**Production Benchmarking:**

- Databricks, Snowflake, BigQuery, Redshift

**Self-Hosted Analytics:**

- ClickHouse, StarRocks, Doris, QuestDB, PostgreSQL, Trino, Presto, Spark, LakeSail, Gluten+Velox

**GPU Workloads:**

- CUDF (NVIDIA GPUs required)

## Quick Start by Platform

### Local Platforms (No Setup Required)

```bash
benchbox run --platform duckdb --benchmark tpch --scale 0.01

benchbox run --platform sqlite --benchmark ssb --scale 0.01
```

The SQLite command runs SSB because SQLite refuses benchmarks with DECIMAL columns, such as TPC-H.

DuckDB is the default and is included in the base install. SQLite is also included in the base install.

### Cloud Platforms (Credentials Required)

> [!WARNING]
> On any database server, give BenchBox an empty database of its own. A run can replace the database you name. See
> [Existing Databases](../reference/cli/run.md#existing-databases).

```bash
benchbox run --platform databricks --benchmark tpch --scale 1.0

benchbox run --platform bigquery --benchmark tpch --scale 1.0

benchbox run --platform snowflake --benchmark tpch --scale 1.0
```

Databricks requires `DATABRICKS_TOKEN` and `DATABRICKS_HOST`.

For BigQuery, Snowflake and Redshift, `benchbox setup --platform <name>` saves the credentials, and `benchbox run` reads those saved credentials rather than environment variables. If none are saved, `run` offers to start setup (and stops in non-interactive mode). Setup can fill its answers from environment variables when you accept auto-detection:

- BigQuery setup needs both `GOOGLE_APPLICATION_CREDENTIALS` (a service account JSON key file) and `BIGQUERY_PROJECT`; `BIGQUERY_DATASET`, `BIGQUERY_LOCATION` and `BIGQUERY_STORAGE_BUCKET` are optional. Without them, setup prompts for the project ID and key file path.
- Snowflake setup reads `SNOWFLAKE_ACCOUNT`, `SNOWFLAKE_USERNAME`, `SNOWFLAKE_PASSWORD`, `SNOWFLAKE_WAREHOUSE` and `SNOWFLAKE_DATABASE`.
- Redshift setup reads `REDSHIFT_HOST`, `REDSHIFT_USERNAME`, `REDSHIFT_PASSWORD` and `REDSHIFT_DATABASE`.

```bash
benchbox setup --platform bigquery
benchbox run --platform bigquery --benchmark tpch --scale 1.0
```

## Future Platforms

- [Development Roadmap](../development/roadmap.md) - Planned platform and benchmark additions

## Related Documentation

- [Getting Started](../usage/getting-started.md) - Quick start guide
- [Cloud Storage Guide](../guides/cloud-storage.md) - Cloud storage configuration for staging data
- [Platform Configuration](../usage/configuration.md) - Detailed configuration options

- [Platform Selection Guide](platform-selection-guide.md)
- [Multi-Platform Database Support](quick-reference.md)
- [Platform Comparison Matrix](comparison-matrix.md)
- [Platform Support Status](support-status.md)
- [Platform Deployment Modes](deployment-modes.md)
- [DataFrame Platforms](dataframe.md)
- [DuckDB Platform](duckdb.md)
- [SQLite Platform](sqlite.md)
- [Polars Platform](polars.md)
- [Pandas DataFrame Platform](pandas-dataframe.md)
- [Migrating from the Modin DataFrame platform](modin-dataframe.md)
- [Dask DataFrame Platform](dask-dataframe.md)
- [cuDF DataFrame Platform](cudf.md)
- [PySpark Platform (SQL & DataFrame)](pyspark-dataframe.md)
- [DataFusion DataFrame Platform](datafusion-dataframe.md)
- [Databricks DataFrame Platform](databricks-dataframe.md)
- [Apache Spark Platform](spark.md)
- [LakeSail Sail Platform](lakesail.md)
- [Apache Gluten + Velox Platform](velox.md)
- [Velox Jar Setup](velox_jar_setup.md)
- [StarRocks Platform](starrocks.md)
- [Apache Doris Platform](doris.md)
- [SingleStore Platform](singlestore.md)
- [QuestDB Platform](questdb.md)
- [Databend Platform](databend.md)
- [CedarDB Platform](cedardb.md)
- [GizmoSQL Platform](gizmosql.md)
- [Hardcharger Platform](hardcharger.md)
- [ClickHouse Local Mode](clickhouse-local-mode.md)
- [ClickHouse Server Platform](clickhouse-server.md)
- [ClickHouse Cloud Platform](clickhouse-cloud.md)
- [ClickHouse Platform Migration Guide](clickhouse-migration.md)
- [PostgreSQL Platform](postgresql.md)
- [pg\_duckdb Platform](pg_duckdb.md)
- [pg\_mooncake Platform](pg_mooncake.md)
- [ParadeDB Platform](paradedb.md)
- [Citus Platform](citus.md)
- [PrestoDB Platform Guide](presto.md)
- [Trino Platform](trino.md)
- [Snowflake Platform](snowflake.md)
- [Databricks Platform](databricks.md)
- [BigQuery Platform](bigquery.md)
- [Redshift Platform](redshift.md)
- [MotherDuck Platform](motherduck.md)
- [DuckLake Platform](ducklake.md)
- [Starburst Platform](starburst.md)
- [Onehouse Quanton Platform](quanton.md)
- [Amazon Athena Platform](athena.md)
- [Amazon Athena for Apache Spark Platform](athena-spark.md)
- [Firebolt Platform](firebolt.md)
- [Microsoft Fabric](microsoft-fabric.md)
- [Microsoft Fabric Lakehouse SQL](fabric-lakehouse.md)
- [Azure Analytics Platforms](azure-platforms.md)
- [Apache DataFusion Platform Guide](datafusion.md)
- [InfluxDB](influxdb.md)
- [TimescaleDB Platform](timescaledb.md)
- [AWS Glue Platform](aws-glue.md)
- [Google Cloud Dataproc Platform](gcp-dataproc.md)
- [Google Cloud Dataproc Serverless Platform](dataproc-serverless.md)
- [Amazon EMR Serverless Platform](emr-serverless.md)
- [Microsoft Fabric Spark Platform](fabric-spark.md)
- [Azure Synapse Analytics Spark Platform](synapse-spark.md)
- [Snowpark Connect for Spark](snowpark-connect.md)
