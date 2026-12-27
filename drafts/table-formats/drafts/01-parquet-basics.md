---
blogpost: true
date: [TODO: set on publication]
author: Joe Harris
series: table-formats
post_number: 1
type: methodology-guide
tags: benchbox, benchmarking, methodology, table-formats, parquet, compression, columnar
meta_description: "Parquet compression shapes benchmark storage and query speed. Learn how row groups (122,880 rows), codecs, and statistics work in BenchBox 0.6.0."
---

# Parquet basics: the foundation of modern analytics

> At TPC-H SF 1, uncompressed Parquet is already 40% smaller than raw pipe-delimited source files. Understanding why, and how compression codecs behave when DuckDB scans them, determines whether your benchmark is measuring the database or the file layout.

**TL;DR**: Parquet's columnar layout enables efficient analytical queries through column pruning and predicate pushdown. On BenchBox 0.6.0 and DuckDB 2.0.1 at TPC-H SF 1, Parquet with Zstd compression cuts storage to 262.6 MiB (versus 626.0 MiB uncompressed and 1,041.5 MiB raw TBL) while matching uncompressed Parquet's query runtime (645.0 ms vs 644.5 ms across all 22 queries). BenchBox writes 122,880 rows per row group by default and recommends specifying `--compression zstd` explicitly for reproducible cross-platform benchmarks.

---

## Introduction

Apache Parquet has become the universal language of analytical data.[^1] Created in 2013 as a collaboration between Twitter and Cloudera, it is now an Apache top-level project with native support across virtually every analytics platform.

We treat Parquet as the cross-platform baseline in BenchBox because it is the one columnar format we can count on everywhere. DuckDB, Spark, Snowflake, BigQuery, Polars, DataFusion, Trino, and ClickHouse all read Parquet natively. That universality matters when you run the same benchmark across engines.

Using Parquet fairly still requires understanding a few core concepts: row groups, column chunks, encodings, compression codecs, and how BenchBox's CLI actually writes and scans Parquet files.

---

## Why columnar matters for analytics

Before diving into Parquet specifics, here is why columnar storage helps analytical workloads.

### Row vs. columnar storage

| Storage Type | Data Layout | Best For |
| --- | --- | --- |
| Row-oriented | All columns for row 1, then all columns for row 2... | OLTP, full-row access |
| Columnar | All values for column 1, then all values for column 2... | OLAP, analytical queries |

Analytical queries typically read few columns but many rows:

```sql
-- Only needs 'l_extendedprice', across all 6M rows
SELECT SUM(l_extendedprice) FROM lineitem;

-- Only needs 4 columns out of 16
SELECT l_returnflag, l_linestatus, SUM(l_quantity)
FROM lineitem
GROUP BY l_returnflag, l_linestatus;
```

With row storage, the query reads entire rows, including columns it does not need. With columnar storage, it reads only the columns requested.

### Parquet vs. TBL/CSV for benchmarking

| Aspect | Delimited Text (TBL / CSV) | Parquet |
| --- | --- | --- |
| File size (TPC-H SF 1) | 1,041.5 MiB (text encoding) | 246.8 to 341.7 MiB compressed (3x to 4.2x smaller) |
| Parsing | Text parsing on every query | Binary native types |
| Column pruning | No (read full lines) | Yes (read only projected columns) |
| Predicate pushdown | No | Yes (skip row groups via min/max stats) |
| Schema | External | Embedded in file footer |

BenchBox generates TPC-H data in TBL format (pipe-delimited text), then either loads it into a platform's native storage or converts it to Parquet via `benchbox convert`. All measurements below come from BenchBox 0.6.0 converting the identical TPC-H SF 1 dataset and querying it with DuckDB 2.0.1.[^5]

---

## Parquet concepts for benchmarkers

### Row groups

Parquet files are divided into row groups: horizontal chunks of rows stored together. Each row group is independently readable, enabling parallel scans.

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

**Why row groups matter for benchmarks:**

- **Parallelism**: Each row group can be scanned independently across CPU cores.
- **Memory**: Larger row groups buffer more column data per worker thread; smaller row groups reduce peak memory.
- **Statistics**: Parquet stores min/max values per column per row group. Queries with selective range filters skip entire row groups without reading them.

**BenchBox default**: **122,880 rows per row group** (`DEFAULT_ROW_GROUP_SIZE = 122_880` in `benchbox/utils/format_converters/base.py`, matching DuckDB's standard 122,880-row vector-aligned row group size). On TPC-H SF 1 `lineitem` (`6,001,215` rows), `benchbox convert` writes 49 row groups (48 full groups of 122,880 rows plus one trailing group of 102,975 rows), verified directly via PyArrow metadata.[^5]

### Column chunks

Within each row group, data is stored by column. This is where columnar benefits appear:

- **Column pruning**: A query selecting 4 columns from a 16-column table skips the other 12 column chunks completely.
- **Better compression**: Similar values sit side by side. A column of dates or low-cardinality flags compresses far better than mixed-type rows.
- **Vectorized processing**: Modern engines decode column chunks straight into SIMD-friendly vectors.

### Encodings

Before compression runs, Parquet *encodes* values to shrink repeated patterns.[^2] The most important encoding for TPC-H is dictionary encoding: Parquet builds a lookup table of unique values and stores compact integer indices instead of repeating strings. For `l_returnflag` (3 distinct values across 6 million rows), dictionary encoding alone eliminates most of the column's size. High-cardinality text columns like `l_comment` fall back to PLAIN encoding.

PyArrow (which BenchBox uses to write Parquet files)[^3] enables dictionary encoding by default (`use_dictionary=True`) alongside RLE/bit-packing and type-specific encodings. Combined with binary types, encodings explain why uncompressed Parquet (`626.0 MiB`) is already 40% smaller than raw TBL (`1,041.5 MiB`) before any codec runs.

### Compression options

`benchbox convert --compression` exposes four codecs in BenchBox 0.6.0:

| Algorithm | Convert Speed (SF 1) | SF 1 Size | DuckDB 2.0.1 Query Median | When to Use |
| --- | ---: | ---: | ---: | --- |
| `none` | 2.54 s | 626.0 MiB | 644.5 ms | Debugging, decompression-overhead baseline |
| `snappy` | 2.44 s | 341.7 MiB | 953.8 ms | Legacy compatibility (`convert` default in v0.6.0) |
| `zstd` | 2.40 s | 262.6 MiB | 645.0 ms | Default recommendation: compact and fast to scan |
| `gzip` | 4.02 s | 246.8 MiB | 1,235.0 ms | Maximum compatibility with older tools |

### Statistics

Parquet stores per-row-group statistics in the file footer:

- **Min/max values** per column per row group
- **Null counts**
- **Distinct counts** and **Bloom filters** (optional)

```sql
-- Query with range filter
SELECT * FROM lineitem WHERE l_shipdate > '1998-01-01';
```

If a row group's maximum `l_shipdate` is `'1997-12-31'`, the query engine skips that entire row group without decompressing its column chunks. Statistics add negligible footer overhead while accelerating selective filters.

---

## BenchBox Parquet workflow

### Actual BenchBox 0.6.0 defaults

In BenchBox 0.6.0:

- **Row group size**: `DEFAULT_ROW_GROUP_SIZE = 122_880` (`benchbox/utils/format_converters/base.py`)
- **`benchbox convert` default compression**: `snappy` in `0.6.0` (switching to `zstd` on `develop` for upcoming releases)
- **PyArrow metadata**: format version `1.0` with dictionary encoding enabled by default

Because the `convert` default shifts from `snappy` to `zstd` after 0.6.0, always pass `--compression` explicitly in scripts and published commands.

### Running Parquet benchmarks via CLI

Note a common CLI trap: on `benchbox run`, `--compression` configures compressed delimited datagen files (`zstd`, `zstd:9`, `gzip:6`, `none`), **not** Parquet conversion. To convert generated data to Parquet with a chosen codec and query it in DuckDB external mode, run `benchbox convert` followed by `benchbox run --table-mode external --table-format parquet`:

```bash
# Step 1: generate TPC-H SF 1 source data
benchbox run --platform duckdb --benchmark tpch --scale 1 --phases generate --non-interactive

# Step 2: convert to Parquet with explicit compression (updates _datagen_manifest.json)
benchbox convert --input ./benchmark_runs/datagen/tpch_sf1__backend_native \
  --format parquet --compression zstd

# Step 3: query the Parquet files directly in DuckDB external mode
benchbox run --platform duckdb --benchmark tpch --scale 1 --phases load,power \
  --table-mode external --table-format parquet --iterations 3 --non-interactive
```

To compare codecs (`none`, `snappy`, `gzip`, `zstd`), re-run Step 2 with each `--compression` value (or convert into separate directories) before running Step 3.

### Platform-specific Parquet readers

Each platform uses its own Parquet reader:

| Platform | Implementation | Notes |
| --- | --- | --- |
| DuckDB | Native C++ (`read_parquet`) | Parallel row-group scans and filter pushdown[^4] |
| Polars | Native Rust | Fast columnar scans with streaming support |
| DataFusion | Arrow Rust Parquet | Tight Arrow zero-copy integration |
| Spark | Hadoop / vectorized Parquet | Mature distributed reader |
| Snowflake / BigQuery | Native cloud readers | Optimized for object-storage I/O |

Because BenchBox writes standard Parquet files through PyArrow, the same converted directory can be read consistently across platforms.

---

## Compression comparison (BenchBox 0.6.0 / DuckDB 2.0.1)

We converted the same TPC-H SF 1 source dataset (`1,041.5 MiB` raw TBL, `8,661,245` rows) to Parquet with all four `benchbox convert` codecs and ran all 22 TPC-H queries on DuckDB 2.0.1 (3 measurement iterations after 1 warmup, `read_parquet` views verified via `duckdb_views()`).[^5]

![TPC-H SF 1 on-disk storage size and DuckDB 2.0.1 22-query median runtime across formats and codecs](../images/tpch_sf1_format_storage_and_query.png)

### Storage size, conversion time, and query runtime

| Compression | SF 1 Size (MiB) | Ratio vs None | Ratio vs TBL | Convert Time | DuckDB 2.0.1 Median (22 Queries) | Per-Query Geomean |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `none` | 626.0 MiB | 1.00x | 0.60x | 2.54 s | **644.5 ms** | 23.3 ms |
| `snappy` | 341.7 MiB | 0.55x | 0.33x | 2.44 s | **953.8 ms** | 37.2 ms |
| `zstd` | 262.6 MiB | 0.42x | 0.25x | 2.40 s | **645.0 ms** | 25.6 ms |
| `gzip` | 246.8 MiB | 0.39x | 0.24x | 4.02 s | **1,235.0 ms** | 49.3 ms |

Three results stand out even at local SF 1:

1. **Zstd matches uncompressed Parquet in query speed.** At 645.0 ms vs 644.5 ms, Parquet `zstd` runs at the exact same 22-query pace as uncompressed Parquet while occupying 58% less disk space (`262.6 MiB` vs `626.0 MiB`) and converting just as fast (`2.40 s` vs `2.54 s`).
2. **Snappy was slower than Zstd in DuckDB 2.0.1 scans.** Despite Snappy's reputation for fast decompression, DuckDB 2.0.1 completed the 22-query pass faster on Zstd (645.0 ms) than on Snappy (953.8 ms) because Zstd reads 23% fewer bytes (`262.6 MiB` vs `341.7 MiB`) and DuckDB decodes Zstd pages efficiently across 8 threads.
3. **Gzip trades too much CPU for 15.8 MiB of savings.** Gzip shrinks the dataset only 6% further than Zstd (`246.8 MiB` vs `262.6 MiB`), but takes 1.68x longer to convert (`4.02 s`) and 1.91x longer to query (`1,235.0 ms`).

(Note: `benchbox convert` does not expose `lz4` or explicit numeric levels such as `zstd:9` on the CLI; if you need custom PyArrow writer options, call `pyarrow.parquet.write_table` directly.)

---

## Best practices

### Recommended commands for reproducible Parquet benchmarks

```bash
# Standard cross-platform baseline (explicit zstd)
benchbox run --platform duckdb --benchmark tpch --scale 10 --phases generate --non-interactive
benchbox convert --input ./benchmark_runs/datagen/tpch_sf10__backend_native \
  --format parquet --compression zstd
benchbox run --platform duckdb --benchmark tpch --scale 10 --phases load,power \
  --table-mode external --table-format parquet --iterations 3 --non-interactive

# Decompression-overhead baseline (explicit none)
benchbox convert --input ./benchmark_runs/datagen/tpch_sf10__backend_native \
  --format parquet --compression none --output ./converted/tpch_sf10_none
```

### When to adjust row group size

BenchBox's 122,880-row default aligns cleanly with DuckDB's vectorized execution engine and works well across SF 1 to SF 100. Only consider custom PyArrow row group sizes when:

- **Increasing row group size**: Running at SF 100+ on cloud object storage (S3/GCS) where fewer large GET requests reduce per-request latency and footer size.
- **Keeping or decreasing row group size**: Running on memory-constrained hosts or maximizing row-group parallelism across many CPU cores at smaller scale factors.

### Common mistakes to avoid

**1. Querying raw TBL/CSV in external mode by mistake.**
In BenchBox 0.6.0, running `--phases generate,load,power --table-mode external` without running `benchbox convert` first binds DuckDB external views to `read_csv('*.tbl.*')`, which slows TPC-H SF 1 from ~0.65 s to ~10 s per pass. Convert first, then run `--phases load,power --table-mode external --table-format parquet`.

**2. Relying on implicit compression defaults.**
Different tools (and different BenchBox releases) default to Snappy or Zstd. Always pass `--compression zstd` (or `none` / `snappy` / `gzip`) explicitly so every run is reproducible.

**3. Comparing across formats unintentionally.**
Parquet vs. TBL or native materialized tables vs. external Parquet measures storage layout alongside engine performance. Hold table mode, format, and codec constant when comparing engines.

**4. Forgetting about row-group statistics.**
Queries with selective range predicates benefit heavily from min/max pruning. Check whether your benchmark queries actually filter on sorted or clustered columns before attributing a speedup solely to compression.

---

## Conclusion

At TPC-H SF 1 on BenchBox 0.6.0 and DuckDB 2.0.1, Parquet with Zstd is the clear default: 262.6 MiB on disk (4x smaller than raw TBL), 2.40 s to convert, and 645.0 ms across all 22 TPC-H queries, matching uncompressed Parquet while beating both Snappy and Gzip.

More important than any single codec is consistency. Hold format, row-group layout, and compression identical across every engine in a comparison, and separate conversion time from query time so your benchmark measures what you intend to measure.

---

## References

[^1]: [Apache Parquet Documentation](https://parquet.apache.org/docs/), Apache Software Foundation.
[^2]: [Parquet Format Specification](https://github.com/apache/parquet-format), Apache Parquet on GitHub.
[^3]: [PyArrow Parquet Documentation](https://arrow.apache.org/docs/python/parquet.html), Apache Arrow.
[^4]: [DuckDB Parquet Support](https://duckdb.org/docs/data/parquet), DuckDB Documentation.
[^5]: BenchBox 0.6.0 and DuckDB 2.0.1 TPC-H SF 1 measurements (PyArrow 24.0.0, Apple M4, 10 cores, 16 GB RAM, local SSD, 2026-12-27): see `drafts/table-formats/research/format-measurements-v060-2026-12-27.md` in [benchbox-site](https://github.com/BenchBox-dev/benchbox-site).

---

*Questions or feedback? [Open an issue](https://github.com/BenchBox-dev/BenchBox/issues) or join the discussion.*
