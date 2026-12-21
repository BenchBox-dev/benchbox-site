---
tags: [reference, data]
---

# AMPLab synthetic data

`amplab` generates synthetic web pages, rankings, and visits for the [AMPLab benchmark](../../benchmarks/amplab.md). It follows the schema and distributions of BenchBox's legacy generator, not the original benchmark corpus. It makes no network requests, and its seeded output is not byte-identical to legacy output.

## Tables and schema

Multiply each base count by the scale factor (`SF`) and round down. No minimum row count is imposed: a positive scale below `1 / base` produces an empty table. At the upper end, the scale must leave room for the final block boundary and signed URL and destination ID arithmetic. Counts do not depend on the seed.

| Table | Base count | Columns in output order, with Arrow types |
| --- | ---: | --- |
| `rankings` | 250,000 | `pageURL`: `utf8`; `pageRank`, `avgDuration`: `int64` |
| `documents` | 125,000 | `url`, `contents`: `utf8` |
| `uservisits` | 2,500,000 | `sourceIP`, `destURL`: `utf8`; `visitDate`: `date32`; `adRevenue`: `decimal128(8, 2)`; `userAgent`, `countryCode`, `languageCode`, `searchWord`: `utf8`; `duration`: `int64` |

All fields are nullable in Arrow. The generated `searchWord` is null with probability 50%.

## Value rules

- `rankings.pageURL` and `documents.url` have the form `http://<domain>/<path>/<n>`, with `n` the one-based row number. The 15 domains and six paths are drawn uniformly. The row number makes the URLs unique within each of those tables.
- `uservisits.destURL` draws its row-number component from `1..N` with probability 80%, where `N` is the `rankings` count. Otherwise it draws from `N + 1` through `N + 50,000`, including when `N` is zero. The domain and path are drawn independently of `rankings`, so choosing an in-range number does not guarantee a URL match. There is no foreign key between the tables.
- `pageRank` is `floor(10 * Pareto(1.16))`, capped at 10,000. `visitDate` is uniform from 2000-01-01 through 2000-03-31, inclusive. `adRevenue` is zero with probability 90%; otherwise it is drawn uniformly between 0.01 and 5.00 and rounded to cents.

## Generate data

All three tables split. The default seed is `42`; no generator-specific options are accepted. The native delimited files are pipe-separated, headerless `.tbl` files. Dates use `YYYY-MM-DD`; revenue is not padded to two decimals in text (`0.0`, `2.5`). Parquet retains the decimal scale.

```python
import benchbox_datagen as dg

files = dg.write_tables("amplab", 0.00001, "amplab-small", format="tbl", seed=42)
for file in files:
    print(file.table, file.rows)
```

See the [Python API](../reference/python-api.md), [distributed generation](../distributed-generation.md), and [output formats](../output-formats.md).
