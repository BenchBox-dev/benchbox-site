---
tags: [reference, data]
---

# Vector Search data generator

Use `vector_search` to generate synthetic unit vectors and probes for the [Vector Search benchmark](../../benchmarks/vector-search.md). The library preserves the legacy BenchBox generator's schema and value domains but uses a different random stream from the legacy NumPy generator. These vectors are not model embeddings or a measure of retrieval relevance.

## Tables and values

The following columns are listed in file order. All are non-nullable. `D` is the number of dimensions and `N` is the generated vector count.

| Table | Rows | Columns |
| --- | --- | --- |
| `vectors` | `N` | `id` (`int64`, 1–`N`); `embedding` (fixed-size list of `float32`, length `D`); `category` (`utf8`); `doc_id` (`utf8`). |
| `vector_queries` | 100 | `query_id` (`int64`, 1–100); `query_vector` (fixed-size list of `float32`, length `D`). |

`category` is `category_{id % 10 + 1:02d}` and `doc_id` is `doc_{id}`. Only the vectors are sampled: each row draws `D` independent standard normal values and divides them by the row's Euclidean norm. At width 1 a vector is always `[1]` or `[-1]`. Both tables default to seed 42. At a fixed seed and width, the 100 probes are independent of scale. The key ranges are `1..N` for `vectors.id` and `1..100` for `vector_queries.query_id`.

## Dimensions and scale

Pass `options={"dimensions": D}`, with an integer width between 1 and 1,048,576 inclusive. The default width is 128. Pass the same options to generation and metadata calls: dimensions change both list types and the `vectors` row count, but not the probe count. The standalone library's upper limit is not the BenchBox CLI limit: BenchBox 0.6.0 caps `--benchmark-option dimensions` at 65,536 even with a newer datagen library installed.

At the default width, scale factor `SF` gives `max(1, floor(1,000,000 * SF))` vectors. At other widths the generator targets comparable delimited volume, not comparable row counts:

```text
N = max(1, floor(1,000,000 * SF * R(128) / R(D)))
R(D) = 2 * mean_id_digits + 20 + D * (mean_element_bytes + 1)
```

`R(D)` models the bytes in one delimited row. The mean digit count is over IDs from 1 through `max(1, floor(128,000,000 / D))`; IDs appear in both `id` and `doc_id`. The fixed allowance covers separators, brackets, category text and the newline. The model adds one comma byte per element and estimates `%.6g` element lengths from a standard normal divided by `sqrt(D)` (with a separate case for width 1). Across the supported widths, the modeled volume stays within 25% of the default-width volume, which is about 1.34 GB per scale factor. This is not a file-size guarantee: counts round down to whole rows with a minimum of one, the 100 probes are extra, and actual text lengths and Parquet compression vary.

`dg.vector_search_vectors(SF, D)` returns the same `N` as `row_counts` for those options. The scale must be positive and finite, and the modeled row count must fit below the signed 64-bit ID ceiling with room for 32,768 rows. Invalid dimensions or overflowing counts raise `ValueError`. Wider vectors reduce the number of rows generated together to keep buffers bounded: data blocks have at most 32,768 rows at 128 dimensions and four rows at the maximum width. The probes fit in one generation block through 65,536 dimensions; above that, they use smaller blocks but still form one output table.

## Output and parts

Only `vectors` splits into parts. `vector_queries` is written whole, by the selection containing part 1 when writing selected parts. With `format="tbl"`, files are `vectors.csv` and `vector_queries.csv`: pipe-delimited with column headers, and vectors printed as `[v1,v2,...]` with each component at `%.6g` precision. Parquet stores the fixed-size lists of floats directly; an engine may expose them as variable-length lists, so cast to the fixed-length array type if its vector functions require it. See [Output formats](../output-formats.md) and [Distributed generation](../distributed-generation.md).

## Example

Generate a small dataset and plan its vector count with the [Python API](../reference/python-api.md):

```python
import benchbox_datagen as dg

scale = 0.0001
options = {"dimensions": 64}
print(dg.vector_search_vectors(scale, options["dimensions"]))
for file in dg.write_tables("vector_search", scale, "tiny-vectors", options=options):
    print(file.table, file.rows)
```
