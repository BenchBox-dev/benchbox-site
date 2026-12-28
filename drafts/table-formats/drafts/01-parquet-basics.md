---
blogpost: true
date: [TODO: set on publication]
author: Joe Harris
series: table-formats
post_number: 1
type: methodology-guide
tags: [benchbox, benchmarking, methodology, table-formats, parquet, compression, columnar]
meta_description: "Compare four Parquet codecs at TPC-H SF 1 on DuckDB 2.0.1. See how row groups and compression change storage size and 22-query runtimes with BenchBox 0.6.0."
---

# Parquet basics: how layout and codecs affect benchmarks

At TPC-H SF 1 on DuckDB 2.0.1, Zstd used 58% less space than uncompressed Parquet. The median time for all 22 queries was nearly identical (645.0 vs 644.5 ms), although the per-query geometric mean was 10% higher (25.6 vs 23.3 ms).

**TL;DR**: Parquet is the one columnar format every major engine reads natively. At TPC-H SF 1 on BenchBox 0.6.0, Parquet Zstd shrinks 1,041.5 MiB of `.tbl` text to 262.6 MiB and beats Snappy (953.8 ms) and Gzip (1,235.0 ms) on DuckDB 2.0.1; pass `--compression zstd` explicitly to keep runs reproducible.

---

## Use the same Parquet files across engines

Apache Parquet[^1] is read natively by DuckDB, Spark, Snowflake, BigQuery, Polars, DataFusion, Trino, and ClickHouse. Comparing engines on raw delimited text (`.tbl` / `.csv`) measures text parsing and full-row scanning instead of query execution:

| Aspect | Delimited Text (TBL / CSV) | Parquet (BenchBox 0.6.0) |
| --- | --- | --- |
| SF 1 file size | 1,041.5 MiB | 246.8 to 341.7 MiB compressed (3x to 4.2x smaller) |
| Parsing | Text parsing on every query | Native binary types |
| Column pruning | No (reads full lines) | Yes (reads only projected columns) |
| Row-group skipping | No | Yes (min/max footer stats) |
| Schema | External | Embedded in file footer |

---

## Tune the three Parquet levers that affect speed

### Size row groups for parallelism and skipping

Parquet splits a file into horizontal row groups read independently across CPU cores:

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

BenchBox defaults to **122,880 rows per row group** (matching DuckDB's vector-aligned group size). On TPC-H SF 1 `lineitem` (`6,001,215` rows), `benchbox convert` writes 49 groups: 48 full groups of 122,880 rows plus one trailing group of 102,975 rows.

### Let binary types and encodings shrink data before compression

Before any codec runs, Parquet stores native binary values per column and applies encodings such as dictionary encoding (mapping low-cardinality strings like `l_returnflag` to integer codes), run-length encoding, and bit-packing.[^2][^3] Together, binary types and encodings cut raw `.tbl` (`1,041.5 MiB`) by 40% to `626.0 MiB` before compression runs.

### Use row-group min/max stats to skip chunks

The Parquet footer records per-column min/max values and null counts for every row group. On a filter like `WHERE l_shipdate > '1998-01-01'`, any row group whose max `l_shipdate` is `'1997-12-31'` is skipped without decompressing a page.

---

## Convert explicitly before running external mode

Watch two CLI rules in BenchBox 0.6.0:

1. **Pin `--compression` on `benchbox convert`**: 0.6.0 defaults `benchbox convert` to `snappy` (later releases switch to `zstd`) with PyArrow's default file format version `1.0` and 122,880 rows per group. Always pass `--compression zstd` explicitly.
2. **Convert in place before querying**: on `benchbox run`, `--compression` compresses delimited datagen files, **not** Parquet output. Convert the datagen directory in place so `_datagen_manifest.json` records the Parquet files, then run external mode (`--phases load,power`):

```bash
# 1. Generate TPC-H SF 1 source data
benchbox run --platform duckdb --benchmark tpch --scale 1 --phases generate --non-interactive

# 2. Convert in place to Parquet with an explicit codec (updates _datagen_manifest.json)
benchbox convert --input ./benchmark_runs/datagen/tpch_sf1__backend_native \
  --format parquet --compression zstd

# 3. Query converted Parquet files directly in DuckDB external mode
benchbox run --platform duckdb --benchmark tpch --scale 1 --phases load,power \
  --table-mode external --table-format parquet --iterations 3 --non-interactive
```

(Pass `--output <dir>` to `benchbox convert` only when you want an isolated directory for inspecting file sizes; external-mode runs read the files registered in `_datagen_manifest.json`.)

---

## Measure all four Parquet codecs at TPC-H SF 1

We converted the identical TPC-H SF 1 dataset (`1,041.5 MiB` raw `.tbl`, `8,661,245` rows) with all four `benchbox convert` codecs (`none`, `snappy`, `zstd`, `gzip`) and ran all 22 TPC-H queries on DuckDB 2.0.1 (3 timed iterations after 1 warmup, `read_parquet`[^4] verified via `duckdb_views()`):

![Two-panel chart comparing the four BenchBox 0.6.0 Parquet codecs at TPC-H SF 1: on-disk storage in MiB and convert time on the left and DuckDB 2.0.1 22-query median runtime on the right.](../images/parquet_sf1_codecs.png)

| Codec | SF 1 Size (MiB) | Ratio vs TBL | Convert Time | DuckDB 2.0.1 Median (22 Queries) | Per-Query Geometric Mean |
| --- | ---: | ---: | ---: | ---: | ---: |
| `none` | 626.0 MiB | 0.60x | 2.54 s | **644.5 ms** | 23.3 ms |
| `zstd` | 262.6 MiB | 0.25x | 2.40 s | **645.0 ms** | 25.6 ms |
| `snappy` | 341.7 MiB | 0.33x | 2.44 s | **953.8 ms** | 37.2 ms |
| `gzip` | 246.8 MiB | 0.24x | 4.02 s | **1,235.0 ms** | 49.3 ms |

Three findings stand out:

1. **Zstd cuts storage 58% with nearly identical 22-query total time.** Parquet `zstd` totaled 645.0 ms versus 644.5 ms for `none` while shrinking files from 626.0 to 262.6 MiB in 2.40 s, though its per-query geometric mean was 10% higher (25.6 vs 23.3 ms).
2. **Snappy lagged both Zstd and uncompressed Parquet on DuckDB 2.0.1.** At 953.8 ms, Snappy trailed both `zstd` and `none`. Because uncompressed Parquet read 83% more bytes yet finished faster in local page cache, file size alone does not explain the gap; profiling DuckDB's Snappy decode path is needed to isolate the cause.
3. **Gzip trades steep CPU cost for 15.8 MiB of savings.** Gzip shrank files only 6% past Zstd (`246.8` vs `262.6 MiB`), while taking 1.68x longer to convert (`4.02 s`) and 1.91x longer to query (`1,235.0 ms`).

---

## Avoid three common Parquet benchmarking traps

1. **Querying raw `.tbl` files by mistake**: running `--phases generate,load,power --table-mode external` without converting first binds DuckDB views to `read_csv('*.tbl.*')`, slowing SF 1 from 0.65 s to 9.5-15.9 s per pass.
2. **Mixing table modes across engines**: comparing native internal tables on one engine against external Parquet on another measures storage layout alongside query execution.
3. **Ignoring row-group sorting**: narrow range filters skip far more chunks on sorted files. Check sort order before crediting compression for a speedup, and re-measure row-group size when moving to larger cloud datasets rather than extrapolating directly from local SF 1.

---

## Verify the test environment and limits

- **Hardware**: Apple M4, 10 CPU cores, 16 GB RAM, local SSD (macOS 27.0.1 arm64, 2026-12-27).
- **Software**: BenchBox 0.6.0, DuckDB 2.0.1, Python 3.12.15, PyArrow 24.0.0.
- **Benchmark**: TPC-H SF 1 (`8,661,245` rows; `lineitem` = `6,001,215` rows; derived from TPC-H data, not an official TPC benchmark result).
- **Protocol and limits**: Conversion size and time were measured in fresh directories per codec; DuckDB query runtime was measured over 3 timed iterations after 1 warmup. Local SF 1 runs fit in OS page cache and do not measure remote object-storage I/O or SF 100+ row-group sizing.

---

## References

[^1]: [Apache Parquet Documentation](https://parquet.apache.org/docs/), Apache Software Foundation.
[^2]: [Parquet Format Specification](https://github.com/apache/parquet-format), Apache Parquet on GitHub.
[^3]: [PyArrow Parquet Documentation](https://arrow.apache.org/docs/python/parquet.html), Apache Arrow.
[^4]: [DuckDB Parquet Support](https://duckdb.org/docs/data/parquet), DuckDB Documentation.
