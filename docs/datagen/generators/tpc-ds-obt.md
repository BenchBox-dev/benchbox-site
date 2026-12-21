---
tags: [reference, data]
---

# TPC-DS one big table generator

`write_source_files("tpcds_obt", ...)` writes the denormalized table used by the [TPC-DS one big table benchmark](../../benchmarks/tpc-ds-obt.md). It generates the data directly from the [TPC-DS generators](tpc-ds.md), without a database or any prewritten TPC-DS files. It is a BenchBox adaptation, not the relational TPC-DS schema.

## Rows and columns

The table is `tpcds_sales_returns_obt`. Each row represents one sales line from the selected store, web, or catalog channels, with its matching return if present and attributes of the dimensions referenced by its keys. An unmatched sale remains in the output; returns do not add rows. The `channel` column identifies the source and `has_return` is `Y` for lines with a matching return. `full` mode has 715 columns; `minimal` mode has 424. Parquet uses `int32`, `decimal128(15, 2)`, UTF-8 strings and `date32`; the [column lineage](../../benchmarks/tpc-ds-obt-lineage.md) describes source fields and dimension roles.

The base TPC-DS scale rules apply, including the minimum `0.009` and whole scales from `1` up. For example, at scale `0.01` with all channels, either mode has 50,335 sales lines: 28,810 store, 7,212 web and 14,313 catalog, of which 4,891 have returns. The manifest records counts by channel, return counts, coverage, column count and the data files. When all three channels are selected in `full` mode at scale 1 or higher, every item must sell and every day of 1998–2002 must have at least one sale; failure raises `RuntimeError`.

## Options and output

Pass generator options to `write_source_files`, not to `write_tables`:

| Option | Values and default |
| --- | --- |
| `dimension_mode` | `full` (default) or `minimal`. |
| `channels` | Sequence of case-insensitive names, in output order, without duplicates. Omit it or pass an empty sequence for `store`, `web`, then `catalog`. |
| `format` | `parquet` (default) or `dat`. `.dat` uses pipes, no header and empty fields for nulls. |
| `compression` | Parquet only: `none`, `snappy` (default), `gzip`, or `zstd`. |
| `discard_output` | `False` by default. `True` generates and encodes for measurement but writes neither data nor manifest. Returned data statistics describe the discarded output. |

A normal small write returns a `FileStat` for `tpcds_sales_returns_obt.parquet` (or `.dat`) and one for `tpcds_sales_returns_obt_manifest.json`. Large Parquet output can span multiple files; read `output_files` in the manifest to find them. There is no caller-selected `part` or `seed`. `threads=None` uses up to eight available CPUs, and changing threads does not change the output bytes. Parquet uses 122,880-row groups, with one open group held by the writer; the dimensions are generated and retained in memory, so plan memory for the chosen scale.

The table matches the BenchBox reference DuckDB build at the row and column level, except for a source `call_center` value written literally as `NULL` by `dsdgen`: this writer uses a genuine null where the reference build read the string `NULL`. That case does not occur at scales `0.01`, `1`, or `10`.

## Write a compact sample

```python
import benchbox_datagen as dg

files = dg.write_source_files(
    "tpcds_obt", 0.01, "out/tpcds-obt",
    options={"dimension_mode": "minimal", "channels": ["web", "store"]},
)
for file in files:
    print(file.path, file.rows)
```

See the [Python API](../reference/python-api.md) for error types and return values, and [output contracts](../reference/output-contracts.md) for checking reference cases across versions.
