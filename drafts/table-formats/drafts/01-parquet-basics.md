---
blogpost: true
date: [TODO: set on publication]
author: Joe Harris
series: table-formats
post_number: 1
type: methodology-guide
tags: [benchbox, benchmarking, methodology, table-formats, parquet, compression, columnar]
meta_description: "Parquet compression and row groups shape benchmark storage and query speed. Compare none, Snappy, Zstd, and Gzip on DuckDB 2.0.1 in BenchBox 0.6.0."
---

# Parquet basics: how layout and codecs affect benchmarks

> At TPC-H SF 1, uncompressed Parquet is already 40% smaller than raw pipe-delimited text, and Parquet with Zstd cuts storage by 75% while matching uncompressed DuckDB scan speed (645.0 vs 644.5 ms).

**TL;DR**: On BenchBox 0.6.0 and DuckDB 2.0.1 at TPC-H SF 1, Parquet with Zstd compresses 1,041.5 MiB of raw `.tbl` text to 262.6 MiB and runs all 22 TPC-H queries in 645.0 ms, matching uncompressed Parquet (644.5 ms) and beating both Snappy (953.8 ms) and Gzip (1,235.0 ms). BenchBox writes 122,880 rows per row group by default; pass `--compression zstd` explicitly to keep cross-engine comparisons reproducible.

---

## Baseline cross-engine benchmarks on Parquet

Apache Parquet[^1] is the one columnar file format that DuckDB, Spark, Snowflake, BigQuery, Polars, DataFusion, Trino, and ClickHouse all read natively. BenchBox uses Parquet as its cross-platform baseline, yet fair comparisons still depend on row groups, encodings, compression codecs, and how the CLI writes and scans files.

## Replace delimited text with Parquet before timing

Analytical (scan-and-aggregate) queries read a few columns across millions of rows, unlike transactional (row-by-row) workloads. Storing values by column lets engines skip unread columns, compress homogeneous values tightly, and prune row chunks using embedded min/max statistics.

| Aspect | Delimited Text (TBL / CSV) | Parquet (BenchBox 0.6.0) |
| --- | --- | --- |
| SF 1 file size | 1,041.5 MiB | 246.8 to 341.7 MiB compressed (3x to 4.2x smaller) |
| Parsing | Text parsing on every query | Native binary types |
| Column pruning | No (reads full lines) | Yes (reads only projected columns) |
| Row-group skipping | No | Yes (min/max footer stats) |
| Schema | External | Embedded in file footer |

BenchBox generates TPC-H in pipe-delimited `.tbl` files, then either loads native tables or converts files via `benchbox convert`. All measurements below come from BenchBox 0.6.0 converting the identical TPC-H SF 1 dataset and querying it on DuckDB 2.0.1.

---

## Tune the four Parquet levers that affect speed

### Size row groups for parallelism and skipping

Parquet splits a file into horizontal row groups, each readable independently across CPU cores:

```text
lineitem.parquet (6,001,215 rows -> 49 row groups)
├── Row Group 0 (rows 0 to 122,879)
│   ├── Column: l_orderkey (INT64, compressed)
│   ├── Column: l_quantity (DECIMAL, compressed)
│   └── Column: l_extendedprice (DECIMAL, compressed)
├── Row Group 1 (rows 122,880 to 245,759)
│   └── ...
└── Footer (schema, min/max statistics, byte offsets)
```

BenchBox defaults to **122,880 rows per row group** (matching DuckDB's vector-aligned row group size). On TPC-H SF 1 `lineitem` (`6,001,215` rows), `benchbox convert` writes 49 row groups: 48 full groups of 122,880 rows plus one trailing group of 102,975 rows. Larger row groups buffer more memory per thread; smaller ones improve parallelism on small datasets.

### Rely on column chunks for pruning and compression

Inside each row group, values are stored per column. A query touching 4 columns of a 16-column table skips the other 12 column chunks, engines decode contiguous values into CPU-vectorized column batches, and similar values sitting side by side compress far tighter than mixed rows.

### Let dictionary encoding shrink data before compression

Before compression runs, Parquet encodes repeated patterns.[^2] Dictionary encoding replaces repeated strings (such as `l_returnflag`, which has only 3 distinct values across 6 million rows) with compact integer indices, while high-cardinality text like `l_comment` stays plain-encoded. PyArrow[^3] enables dictionary encoding alongside run-length and bit-packed encodings by default, which explains why uncompressed Parquet (`626.0 MiB`) is already 40% smaller than raw `.tbl` (`1,041.5 MiB`) before any codec runs.

### Use row-group min/max stats to skip chunks

The Parquet footer records per-column min/max values and null counts for every row group. On a filter like `WHERE l_shipdate > '1998-01-01'`, any row group whose max `l_shipdate` is `'1997-12-31'` is skipped without decompressing a single page.

---

## Configure and run Parquet in BenchBox 0.6.0

### Pin the compression flag instead of relying on defaults

BenchBox 0.6.0 writes PyArrow Parquet with data page version `1.0` (PyArrow's default for broad reader compatibility), 122,880 rows per group, and `snappy` as the `benchbox convert` default (switching to `zstd` in later releases). Always pass `--compression` explicitly in scripts and published commands so results stay reproducible across versions.

### Convert to Parquet before running external mode

Watch one CLI trap: on `benchbox run`, `--compression` compresses delimited datagen files (`zstd`, `gzip:6`, `none`), **not** Parquet output. Convert first with `benchbox convert`, then query with `--table-mode external --table-format parquet`:

```bash
# 1. Generate TPC-H SF 1 source data
benchbox run --platform duckdb --benchmark tpch --scale 1 --phases generate --non-interactive

# 2. Convert to Parquet with an explicit codec (updates _datagen_manifest.json)
benchbox convert --input ./benchmark_runs/datagen/tpch_sf1__backend_native \
  --format parquet --compression zstd

# Optional: write an uncompressed baseline to a separate directory
benchbox convert --input ./benchmark_runs/datagen/tpch_sf1__backend_native \
  --format parquet --compression none --output ./converted/tpch_sf1_none

# 3. Query converted Parquet files directly in DuckDB external mode
benchbox run --platform duckdb --benchmark tpch --scale 1 --phases load,power \
  --table-mode external --table-format parquet --iterations 3 --non-interactive
```

### Account for different Parquet readers across engines

BenchBox writes standard PyArrow Parquet files so every engine reads identical bytes. Reader speed still varies by engine implementation (DuckDB's C++ `read_parquet`[^4], Polars' Rust reader, DataFusion's Arrow reader, Spark's vectorized reader, and cloud warehouse readers), which is why holding the file layout constant matters.

---

## Measure all four Parquet codecs at TPC-H SF 1

We converted the identical TPC-H SF 1 dataset (`1,041.5 MiB` raw `.tbl`, `8,661,245` rows) with all four `benchbox convert` codecs and ran all 22 TPC-H queries on DuckDB 2.0.1 (3 timed iterations after 1 warmup, `read_parquet` verified via `duckdb_views()`):

![Two-panel chart comparing the four BenchBox 0.6.0 Parquet codecs at TPC-H SF 1: on-disk storage in MiB and convert time on the left (none 626.0, snappy 341.7, zstd 262.6, gzip 246.8 MiB) and DuckDB 2.0.1 22-query median runtime on the right (none 644.5 ms, zstd 645.0 ms, snappy 953.8 ms, gzip 1,235.0 ms).](../images/parquet_sf1_codecs.png)

| Codec | SF 1 Size (MiB) | Ratio vs None | Ratio vs TBL | Convert Time | DuckDB 2.0.1 Median (22 Queries) | Per-Query Geometric Mean |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `none` | 626.0 MiB | 1.00x | 0.60x | 2.54 s | **644.5 ms** | 23.3 ms |
| `zstd` | 262.6 MiB | 0.42x | 0.25x | 2.40 s | **645.0 ms** | 25.6 ms |
| `snappy` | 341.7 MiB | 0.55x | 0.33x | 2.44 s | **953.8 ms** | 37.2 ms |
| `gzip` | 246.8 MiB | 0.39x | 0.24x | 4.02 s | **1,235.0 ms** | 49.3 ms |

Three findings stand out:

1. **Zstd matches uncompressed scan speed at 58% less disk space.** Parquet `zstd` ran in 645.0 ms versus 644.5 ms for `none`, while cutting storage from 626.0 MiB to 262.6 MiB and converting in 2.40 s.
2. **Snappy was slower than both Zstd and uncompressed Parquet on DuckDB 2.0.1.** At 953.8 ms versus 645.0 ms (`zstd`) and 644.5 ms (`none`), Snappy lagged both. Because uncompressed Parquet read 83% more bytes yet finished faster than Snappy in local page cache, file size alone does not explain the gap; profiling DuckDB's Snappy decode path is needed to isolate the cause.
3. **Gzip trades steep CPU cost for 15.8 MiB of savings.** Gzip shrank files only 6% past Zstd (`246.8` vs `262.6 MiB`), but took 1.68x longer to convert (`4.02 s`) and 1.91x longer to query (`1,235.0 ms`).

*(Note: `benchbox convert` exposes `none`, `snappy`, `zstd`, and `gzip` without numeric compression levels or `lz4`; call `pyarrow.parquet.write_table` directly for custom writer options.)*

---

## Apply four rules for reproducible Parquet runs

### Keep 122,880 rows per group unless cloud I/O dominates

BenchBox's 122,880-row default aligns with DuckDB's execution vectors from SF 1 through SF 100. Increase row-group size only at SF 100+ on cloud object storage (S3/GCS) to reduce per-request GET overhead; keep or lower it on memory-constrained hosts.

### Avoid four common Parquet benchmarking traps

1. **Querying raw `.tbl` files in external mode by mistake**: running `--phases generate,load,power --table-mode external` without `benchbox convert` first binds DuckDB views to `read_csv('*.tbl.*')`, slowing TPC-H SF 1 from 0.65 s to 9.5 s to 15.9 s per pass. Convert first, then query with `--phases load,power`.
2. **Relying on implicit codec defaults**: tools and releases switch between Snappy and Zstd. Pass `--compression zstd` explicitly on every run.
3. **Mixing table modes across engines**: comparing native internal tables on one engine against external Parquet on another measures storage layout alongside query execution.
4. **Ignoring row-group sorting**: narrow range filters (like a one-month date window) skip far more chunks on sorted files. Check sort order before crediting compression alone for a speedup.

---

## Hold Parquet layout and codec constant across runs

At TPC-H SF 1 on BenchBox 0.6.0 and DuckDB 2.0.1, Parquet `zstd` is the clear default: 262.6 MiB on disk (4x smaller than raw `.tbl`), 2.40 s to convert, and 645.0 ms across all 22 queries. Hold row-group layout, table mode, and compression constant across every engine you compare, and keep conversion time separate from query time.

---

## Verify the test environment and limits

- **Hardware**: Apple M4, 10 CPU cores, 16 GB RAM, local SSD (macOS 27.0.1 arm64).
- **Software**: BenchBox 0.6.0, DuckDB 2.0.1, Python 3.12.15, PyArrow 24.0.0 (measured 2026-12-27).
- **Benchmark**: TPC-H SF 1 (`8,661,245` rows; `lineitem` = `6,001,215` rows; derived from TPC-H data, not an official TPC benchmark result).
- **Protocol**: Conversion wall time and disk size were measured in fresh directories per codec; DuckDB query runtime was measured over 3 timed iterations after 1 warmup with `read_parquet` views verified via `duckdb_views()`.
- **Limits**: Local SF 1 runs fit in OS page cache and do not measure remote object-storage latency or multi-node network I/O.

---

## References

[^1]: [Apache Parquet Documentation](https://parquet.apache.org/docs/), Apache Software Foundation.
[^2]: [Parquet Format Specification](https://github.com/apache/parquet-format), Apache Parquet on GitHub.
[^3]: [PyArrow Parquet Documentation](https://arrow.apache.org/docs/python/parquet.html), Apache Arrow.
[^4]: [DuckDB Parquet Support](https://duckdb.org/docs/data/parquet), DuckDB Documentation.

---

*Questions or feedback? [Open an issue](https://github.com/BenchBox-dev/BenchBox/issues) or join the discussion.*
