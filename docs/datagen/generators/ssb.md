---
tags: [reference, data]
---

# Star Schema Benchmark data generator

Use `ssb` to generate the [Star Schema Benchmark](../../benchmarks/ssb.md) fact table and its four dimensions. It streams Arrow batches or writes Parquet or headerless, pipe-delimited `.tbl` files.

| Table | Columns | Row rule at scale factor `SF` | Key |
| --- | ---: | --- | --- |
| `date` | 17 | 2,556 at every scale | `d_datekey` |
| `customer` | 8 | `30,000 × SF` | `c_custkey` |
| `supplier` | 7 | `2,000 × SF` | `s_suppkey` |
| `part` | 9 | `200,000 × SF` below 1; `200,000 × floor(1 + log2(SF))` otherwise | `p_partkey` |
| `lineorder` | 17 | `6,000,000 × SF` | `lo_orderkey`, `lo_linenumber` |

Scaled row counts are truncated to integers, with a minimum of one. The Arrow schema uses `int64` and UTF-8 text, with nullable fields to match BenchBox's schema. For example, `lineorder.lo_orderdate` and `lo_commitdate` are integer date keys that refer to `date.d_datekey`, not Arrow date columns; `date.d_date` is text. The fact table also carries customer, part and supplier keys. The date dimension runs from 1992-01-01 through 1998-12-30 inclusive.

## Orders, seed, and reference limits

Rows for an order are consecutive. Each order draws a line count uniformly from one through seven, and line numbers restart at one for each order. The last order is cut to reach the exact fact row count. There are roughly `1,500,000 × SF` orders, not an exact fixed number. For one-based order ordinal `n`, the sparse order key is `((n >> 3) << 5) + (n & 7)`, populating the first eight positions of each block of 32 keys.

Pass an unsigned 64-bit `seed` to change the generated values and order lengths without changing row counts. The default is `42`; there are no nonempty generator `options` and no refresh sets. The schema and value domains follow BenchBox's legacy SSB generator, but the random stream is different: equal seeds do not imply equal rows. The common 2,556 date rows match legacy date data apart from line endings; the legacy writer emitted CRLF and included 1998-12-31 as a 2,557th row.

The cardinalities follow SSB reference rules with two fractional-scale differences. Below 1, some reference generators shrink the calendar, which can leave fact keys without a parent; this generator keeps all 2,556 dates. For non-integer scales at or above 1, the reference truncates the scale before using it. The library scales customer, supplier, and lineorder by the requested value and applies the part formula to that same value.

## Write a small fact table

```python
import benchbox_datagen as dg

files = dg.write_tables(
    "ssb", 0.001, "out/ssb", format="tbl", tables=["lineorder"], seed=42, parts=2,
)
print(sum(file.rows for file in files))
```

Every table except `date` splits. Parts are contiguous row ranges; a boundary can fall inside an order. Later `lineorder` parts take longer to yield their first batch because the generator advances past earlier rows. The multipart writer emits `date` once without a part suffix. See [distributed generation](../distributed-generation.md), [reproducibility](../reproducibility.md), and the [Python API](../reference/python-api.md).
