---
tags: [data, python]
---

# Output formats

Choose `format="parquet"` when a reader understands Arrow types and can skip columns. Choose `format="tbl"` for a text loader or a byte comparison with reference data. Use [Arrow streaming](generating-data.md#stream-a-table) if you do not need files.

## Write and inspect compressed files

```python
import benchbox_datagen as dg

for fmt in ("parquet", "tbl"):
    files = dg.write_tables(
        "tpch", 0.01, f"data/{fmt}", tables=["orders"],
        format=fmt, compression="zstd", threads=2,
    )
    for f in files:
        print(f.table, f.path, f.rows, f.bytes, f.layout_hash)
```

Each `FileStat` describes one physical file. `bytes` measures the stored file, including compression. Sum `rows` by table for a multipart write. Use the returned paths rather than guessing file extensions.

| Writer | Default | Other choices | Example output |
| --- | --- | --- | --- |
| Parquet | Snappy | `none`, `gzip`, `zstd` | `orders.parquet` |
| Delimited | Uncompressed | `gzip`, `zstd` | `orders.tbl.zst` |

Text compression streams directly to disk. To select a level use `compression={"codec": "zstd", "level": 9}`. Gzip accepts 0–9 (default 6); Zstandard accepts levels supported by the codec up to 22 (default 3). A level is invalid for uncompressed output or Parquet.

A large text file can contain several gzip members or Zstandard frames. Use a decoder that reads all of them. Compare decoded bytes to the uncompressed stream: compressed bytes depend on chunk boundaries, not thread count. Part numbers precede the compression suffix, as in `lineitem.tbl.2.zst`.

## Read Parquet metadata

The Rust writer preserves typed dates, decimals, nullability and fixed-width vector columns. The default row group holds up to 122,880 rows. The incremental vector writer also targets an estimated 128 MiB per group using the uncompressed width plus 128 bytes per row. This is not a limit on compressed file size. When the cap changes the layout, `benchbox.parquet_row_group_bytes` records it.

The `created_by` field and `benchbox.parquet_writer` use `benchbox-datagen-<major>` so a package patch alone does not change file identity. For physical ordering and custom row groups see [Data layout](data-layout.md).

## Load delimited files

TPC-H and TPC-DS use pipe-separated fields without a trailing pipe. Synthetic datasets choose their own delimiter, header and extension: `tbl` can produce CSV. Check the [generator catalogue](generators/index.md) before configuring a loader. With CSV quoting, a quoted empty string differs from an empty field (null). Fields containing quotes, delimiters or newlines are quoted. Only part 1 carries a header when the table has one.

| Synthetic value | Text representation |
| --- | --- |
| Integer, Boolean | Decimal digits; `true` or `false` |
| Date, timestamp | `YYYY-MM-DD`, or `YYYY-MM-DD HH:MM:SS` with six fractional digits only for nonzero microseconds |
| Float | Shortest round-trip Python-style representation unless the field fixes the number of decimals (round ties to even) |
| Decimal | Exactly the declared scale, except fields marked `benchbox.trimmed_decimal`, which use the float representation |
| Vector | Bracketed, comma-separated elements with six significant digits |
| Text | UTF-8; CSV quoting where applicable |

Text is not a lossless substitute for every Arrow type. For example, rounding vector elements can change distances. Unsupported text types fail before the writer emits data. See [compatibility](reference/compatibility.md) for reference-tool exceptions.
