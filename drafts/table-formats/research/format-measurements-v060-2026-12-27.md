# Table Formats TPC-H SF 1 Measurements (BenchBox v0.6.0 / DuckDB 2.0.1)

> Shared measurement receipt for `00-table-formats-what-we-learned.md` and
> `01-parquet-basics.md`. Conversion time and query time are measured and
> reported separately. Every unsupported combination is recorded as unsupported
> rather than estimated.

## Environment Snapshot

- Date (UTC): `2026-12-27` (`05:42Z` to `06:11Z`)
- OS: macOS `27.0.1` (`arm64`)
- Hardware: Apple M4, 10 CPU cores, 16 GB RAM, local SSD
- Python: `3.12.15`
- BenchBox: `0.6.0` (published release via `uvx --from 'benchbox[table-formats]==0.6.0' --with 'duckdb==2.0.1'`, plus `--with 'pyiceberg[sql-sqlite]==0.12.0'` for Iceberg conversion)
- DuckDB: `2.0.1`
- PyArrow: `24.0.0`
- `deltalake`: `1.7.0`
- `pyiceberg`: `0.12.0` (`sql-sqlite` extra for local SQLite catalog)
- `vortex-data`: `0.99.0`
- Benchmark: TPC-H SF 1 (`8,661,245` total rows across 8 tables; `lineitem` = `6,001,215` rows)
- Storage units: Primary values use **MiB** (`bytes / 1,048,576`, matching BenchBox CLI's binary `MB` display). Decimal **MB** (`bytes / 1,000,000`) and exact byte counts are listed alongside every row.

## Source Data Generation

Command:

```bash
benchbox run --platform duckdb --benchmark tpch --scale 1 --phases generate --non-interactive
```

Observed behavior on BenchBox `0.6.0`:

- Exit status: `0` (elapsed `2.91 s`; generator step `1.83 s`)
- Default output directory created: `benchmark_runs/datagen/tpch_sf1__backend_native` (contains `_datagen_manifest.json` and 62 `.tbl` / `.tbl.1`..`10` sharded files)
- Total source directory size: `1,092,050,937` bytes (`1,041.46 MiB` / `1,092.05 MB` decimal; CLI prints `1041.4 MB`)

## Part 1: Format Conversion Time and Storage Size

Each conversion ran `benchbox convert` against the identical SF 1 source directory into a fresh output directory (`--compression` accepts `none`, `snappy`, `gzip`, `zstd`; default is `snappy` in `v0.6.0`, switching to `zstd` on `develop`).

```bash
benchbox convert --input ./benchmark_runs/datagen/tpch_sf1__backend_native \
  --format <parquet|delta|iceberg|vortex|ducklake> \
  [--compression <none|snappy|gzip|zstd>] \
  --output <out-dir>
```

| Format / codec | Exact bytes | Size (MiB) | Size (MB dec) | Ratio vs Parquet (none) | Ratio vs TBL (`1,041.5 MiB`) | Convert wall time (s) | Files | Notes |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| Raw TBL source | 1,092,050,937 | 1,041.46 | 1,092.05 | 1.66x | 1.00x | 2.91 | 63 | 62 `.tbl` files + `_datagen_manifest.json` |
| Parquet (`none`) | 656,436,108 | 626.03 | 656.44 | 1.00x | 0.60x | 2.54 | 8 | Columnar + dictionary encoding, no compression |
| Parquet (`snappy`) | 358,314,928 | 341.72 | 358.31 | 0.55x | 0.33x | 2.44 | 8 | `benchbox convert` default in `v0.6.0` |
| Parquet (`zstd`) | 275,349,502 | 262.59 | 275.35 | 0.42x | 0.25x | 2.40 | 8 | Fast write, strong compression |
| Parquet (`gzip`) | 258,805,048 | 246.82 | 258.81 | 0.39x | 0.24x | 4.02 | 8 | Smallest Parquet output, slowest conversion |
| Delta Lake (`snappy`) | 324,568,964 | 309.53 | 324.57 | 0.49x | 0.30x | 4.36 | 17 | Parquet data + `_delta_log` JSON (`deltalake` 1.7.0) |
| Delta Lake (`zstd`) | 241,897,457 | 230.69 | 241.90 | 0.37x | 0.22x | 4.45 | 17 | Smallest overall footprint; `deltalake` 1.7.0 honors `zstd` |
| Iceberg (`snappy`) | 322,097,517 | 307.18 | 322.10 | 0.49x | 0.29x | 5.34 | 41 | Requires `pyiceberg[sql-sqlite]`; Parquet + metadata manifests |
| Iceberg (`zstd`) | 247,670,656 | 236.20 | 247.67 | 0.38x | 0.23x | 5.23 | 41 | Requires `pyiceberg[sql-sqlite]` |
| Vortex | 264,922,736 | 252.65 | 264.92 | 0.40x | 0.24x | 5.20 | 8 | Composable encodings via `vortex-data` 0.99.0 |
| DuckLake (`snappy`) | 354,693,494 | 338.26 | 354.69 | 0.54x | 0.32x | 4.70 | 15 | Includes 8 per-table `metadata.ducklake` files (~31 MiB total) |
| DuckLake (`zstd`) | 354,834,826 | 338.40 | 354.83 | 0.54x | 0.32x | 4.57 | 15 | Same size as `snappy`; DuckLake converter writes default Parquet compression in `v0.6.0` |

### Parquet `lineitem.parquet` Metadata Verification (PyArrow 24.0.0)

Inspected directly with `pyarrow.parquet.ParquetFile` across all four Parquet codecs:

- `num_rows`: `6,001,215`
- `num_row_groups`: `49`
- `row_group_0_rows`: `122,880` (matches `DEFAULT_ROW_GROUP_SIZE = 122_880` in `v0.6.0:benchbox/utils/format_converters/base.py`)
- `row_group_last_rows`: `102,975` (`48 * 122,880 + 102,975 = 6,001,215`)
- `format_version`: `"1.0"` (observed `ParquetFile.metadata.format_version` on the written file; PyArrow's documented `write_table` default is `2.6`, so do not describe `1.0` as PyArrow's default)
- Column 0 compression: `UNCOMPRESSED`, `SNAPPY`, `GZIP`, `ZSTD` respectively

## Part 2: DuckDB 2.0.1 Query Timings (Separated from Conversion Time)

### Important BenchBox v0.6.0 External-Table Workflow Note

To query converted Parquet, Delta Lake, or Vortex files in DuckDB external mode (`--table-mode external`), run `benchbox convert` against the datagen directory first (without redirecting `--output` elsewhere, so `_datagen_manifest.json` records the converted files), then run `benchbox run --phases load,power --table-mode external --table-format <format>`:

```bash
benchbox run --platform duckdb --benchmark tpch --scale 1 --phases generate --non-interactive
benchbox convert --input ./benchmark_runs/datagen/tpch_sf1__backend_native --format parquet --compression zstd
benchbox run --platform duckdb --benchmark tpch --scale 1 --phases load,power \
  --table-mode external --table-format parquet --iterations 3 --non-interactive
```

When `--phases generate,load,power --table-mode external --table-format ...` was invoked without converting first, DuckDB external views bound to `read_csv('*.tbl.*')` (~9.5 to 15.9 s per 22-query pass). Every external query measurement below was verified via `SELECT sql FROM duckdb_views() WHERE view_name = 'lineitem'` to confirm the exact scanner (`read_parquet`, `delta_scan`, or `read_vortex`).

### DuckDB 2.0.1 Results (3 Measurement Iterations After 1 Warmup; 22 TPC-H Queries)

| Mode / Format | CLI command pattern | Verified DuckDB scanner | Load / view creation (ms) | Iteration totals (22 queries, ms) | Median 22-query total (ms) | Per-query median geomean (ms) |
| --- | --- | --- | ---: | --- | ---: | ---: |
| **DuckDB native** | `--platform duckdb --phases load,power` | Materialized tables | 3,261.0 | 292.84, 292.35, 300.76 | **292.8** | 10.8 |
| **Vortex (external)** | `convert --format vortex` + `--table-mode external --table-format vortex` | `read_vortex(...)` | 84.3 | 400.71, 455.30, 435.58 | **435.6** | 17.0 |
| **DuckLake platform** | `--platform ducklake --phases load,power` | DuckLake catalog | 1,287.1 | 579.20, 583.87, 574.51 | **579.2** | 24.1 |
| **Parquet (`none`)** | `convert --format parquet --compression none` + `--table-mode external --table-format parquet` | `read_parquet(...)` | 21.8 | 656.49, 514.33, 644.46 | **644.5** | 23.3 |
| **Parquet (`zstd`)** | `convert --format parquet --compression zstd` + `--table-mode external --table-format parquet` | `read_parquet(...)` | 9.4 | 689.33, 641.88, 644.97 | **645.0** | 25.6 |
| **Parquet (`snappy`)** | `convert --format parquet --compression snappy` + `--table-mode external --table-format parquet` | `read_parquet(...)` | 11.7 | 975.90, 953.82, 870.96 | **953.8** | 37.2 |
| **Delta Lake (`snappy`)** | `convert --format delta --compression snappy` + `--table-mode external --table-format delta` | `delta_scan(...)` | 182.3 | 1,094.95, 1,177.91, 1,171.69 | **1,171.7** | 45.7 |
| **Parquet (`gzip`)** | `convert --format parquet --compression gzip` + `--table-mode external --table-format parquet` | `read_parquet(...)` | 11.5 | 1,234.96, 1,268.78, 1,222.96 | **1,235.0** | 49.3 |
| **Delta Lake (`zstd`)** | `convert --format delta --compression zstd` + `--table-mode external --table-format delta` | `delta_scan(...)` | 261.4 | 1,273.78, 1,198.20, 1,347.92 | **1,273.8** | 49.9 |

## Part 3: Verified Support Limits in BenchBox v0.6.0

1. **Iceberg on DuckDB external mode is unsupported in `v0.6.0`:**
   `benchbox run --platform duckdb --benchmark tpch --scale 1 --phases load,power --table-mode external --table-format iceberg` exits with code `1`:
   `Platform 'DuckDB' does not support table format 'iceberg'. Supported formats: ['tbl', 'parquet', 'csv', 'ducklake', 'vortex', 'delta']`.
   Iceberg conversion requires installing `pyiceberg[sql-sqlite]` alongside `benchbox[table-formats]`.
2. **DuckLake is selected as a platform, not a `--table-format` value:**
   `benchbox run --platform duckdb ... --table-format ducklake` exits with code `2`:
   `Invalid value for '--table-format': Invalid format 'ducklake'. Valid formats: parquet, vortex, delta, iceberg`.
   Use `benchbox run --platform ducklake --benchmark tpch --scale 1 --phases load,power` to benchmark DuckLake queries.
3. **`benchbox convert` CLI codecs:**
   `benchbox convert --compression` accepts `none`, `snappy`, `gzip`, `zstd` (default `snappy` in `v0.6.0`; `develop` changes the default to `zstd`). It does not expose `lz4` or explicit numeric compression levels like `zstd:9` on the CLI; `--compression` on `benchbox run` controls delimited datagen file compression (`zstd`, `zstd:9`, `gzip:6`, `none`), not Parquet conversion.
4. **Platform compatibility matrix source (`v0.6.0:benchbox/platforms/base/format_capabilities.py`):**
   - Parquet: Native on DuckDB, DataFusion, ClickHouse, Databricks, Snowflake, BigQuery, Redshift, Spark, Fabric, Trino, Presto, Athena, Polars (DataFrame); Extension on PostgreSQL, `pg_duckdb`, SQLite.
   - Delta Lake: Native on Databricks, Fabric Spark, Synapse Spark, Polars; Extension on DuckDB, DataFusion, Trino, Presto, Spark.
   - Iceberg: Native on Quanton; Extension on DataFusion, Trino, Presto, Spark (plus Databricks/Snowflake/BigQuery lakehouse support); Experimental on DuckDB.
   - Vortex: Extension on DuckDB; Experimental on DataFusion.
   - DuckLake: DuckDB-native ACID (`--platform ducklake`).
