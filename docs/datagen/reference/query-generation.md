---
tags: [reference, data]
---

# Generating benchmark queries

Datagen renders query text and draws parameters; it does not execute SQL or load data. Use the [Python API](python-api.md) with the corresponding [TPC-H](../generators/tpc-h.md) or [TPC-DS](../generators/tpc-ds.md) generator scale. Rendering and table generation have different scale limits. Supply your own authorized copies of the named templates and distribution files: the Python package does not supply these query assets, and this manual does not redistribute them. Pass file **contents**, not paths.

## TPC-H: render one template

Pass a string ID (`"1"` through `"22"`, or `"15a"`), the matching SQL template as text, and `dists.dss` as text. Scale must be positive and finite. The return value is `(sql, values)`, with values as strings in parameter order. With `default_params=True`, the renderer uses qgen's qualification values. Otherwise pass a seed in `0..2147483646`; there is no time-based default. Seed `0` is rejected for Q7 and Q12 because the reference's distinct-value draw never terminates. `stream` substitutes `:s` and defaults to 0; it does not change the execution order. `permutation` must remain `None`: qgen's `-p` is not implemented, so order queries in the caller as BenchBox does. Explicit parameter overrides are not a supported TPC-H call form.

```python
from pathlib import Path

import benchbox_datagen as dg

assets = Path("my-tpch-assets")
template = (assets / "1.sql").read_text(encoding="utf-8")
distributions = (assets / "dists.dss").read_text(encoding="utf-8")
sql, drawn = dg.generate_query("tpch", "1", template, distributions, 1.0, seed=42)
qualification_sql, qualification_values = dg.generate_query(
    "tpch", "1", template, distributions, 1.0, default_params=True,
)
```

## TPC-DS: template assets and explicit values

Pass a string ID from `"1"` to `"99"` with a variant suffix as needed, the matching `.tpl` contents, `tpcds.idx` as bytes or text, and `dialect_text`. Read the binary index as bytes for a lossless copy. `netezza.tpl` is the dialect used by BenchBox; other dialects and arbitrary third-party templates are not covered by that corpus. Scale must be greater than zero and at most `100000`, and whole at or above 1. `rowcount()` uses Datagen's scale model, including fractional counts and active locations. For Q93 below scale 1, provide the caller's sub-scale template override yourself. The renderer rejects `range()` and rejects `list`/`ulist` modifiers on `text()` or `date()`; no BenchBox template uses those forms. `default_params=True` and `permutation` are not supported.

The seed defaults to `19620718`; the accepted range is `0..2147483646`. With `stream=None`, the renderer uses the single-query output form. An explicit stream number is zero-based and rendering it also runs all preceding streams. The return is `(sql, values, wrapped)`: `values` is a parameter-name-to-string dictionary for the evaluated template, not a list of SQL bindings.

`parameters` accepts a sequence of `(name, value)` string pairs. Keys must include an indexed suffix, for example `YEAR.1` or `YEAR.01`; position 1 also matches `[YEAR]`. Matching tokens are replaced literally before seeded rendering. A key with no matching token is accepted only if the template declares that name with `define`; it may have no visible effect. This does not change the template's definitions, force new draws, or quote or bind SQL values. Supply only trusted SQL fragments, with any quotes and escaping the target SQL requires. Invalid keys, unknown parameters and unsupported template expressions raise `ValueError`.

```python
from pathlib import Path

import benchbox_datagen as dg

assets = Path("my-tpcds-assets")
name = "query1.tpl"
template = (assets / name).read_text(encoding="utf-8")
dialect = (assets / "netezza.tpl").read_text(encoding="utf-8")
index = (assets / "tpcds.idx").read_bytes()
sql, values, wrapped = dg.generate_query(
    "tpcds", "1", template, index, 1.0, seed=42, dialect_text=dialect,
    parameters=[("YEAR.1", "2001")],
)
log, streams = dg.generate_tpcds_streams(
    [(name, template)], dialect, index, 1.0, seed=42, streams=2,
)
for stream_number, statements in streams:
    for filename, statement, parameter_pairs, did_wrap in statements:
        print(stream_number, filename, did_wrap)
```

`generate_tpcds_streams` takes a nonempty sequence of `(filename, template_text)` pairs and a positive stream count. By default it uses DSQGEN stream permutations; `qualify=True` keeps the supplied template order. This API has no explicit parameter override argument. It retains the log and all rendered statements in memory; each stream has a zero-based number and each statement includes ordered parameter pairs.

### When a unique list wraps

In C dsqgen, a uniform `ulist` requesting more entries than its key permutation holds can read past the end of the permutation. The values can depend on allocator state, even when the only change to the invocation is logging. Datagen repeats the shuffled permutation in order instead. When the permutation has one key, the value is always the minimum as in C, and `wrapped` remains false. With at least two keys but fewer keys than requested, `wrapped` is true; inspect it on each result rather than hard-coding a scale list.

| Queries | List length | Affected scale on the dsdgen grid (available keys) |
| --- | ---: | --- |
| 16 | 5 | 10 (3) |
| 27, 27a | 6 | 10 (3) |
| 34, 36, 73 | 8 | 10 (3) |
| 46 | 5 | 1 (2) |

These are the affected cases on the grid `1`, `10`, `100`, `300`, `1000`, `3000`, `10000`, `30000`, `100000`. Off-grid examples include Q16 at scales 6–9 (2 keys), 50 (3) and 200 (4); Q27, Q27a and Q36 at 6–9 (2), 2000 (5) and 20000 (5); and Q46 at 4 (3) and 7 (4). Datagen does not reproduce the out-of-bounds C values. See [Reference compatibility](compatibility.md) for what the corpus verifies.

## Standalone draws and query ordering

[TSBS DevOps](../generators/tsbs-devops.md) and [NYC Taxi](../generators/nyctaxi.md) draw zero-based offsets and entity indices. The helpers reproduce NumPy's `default_rng([seed, crc32(query_id.encode("utf-8"))])` draws: offset, then host and region for TSBS; offset, then zone for NYC Taxi. The seed and sizes are unsigned 64-bit integers; durations must be positive, TSBS dataset hours must be positive, and NYC Taxi accepts a zero-day dataset. The upper offset bound is exclusive: `max(1, dataset_size - duration)`. A window as long as or longer than the dataset starts at 0. Effective bounds, including entity counts, must be from `1` to `2**63` inclusive. Apply overrides after the full draw, so changing one parameter does not shift the next.

```python
import benchbox_datagen as dg

hour, host, region = dg.tsbs_query_draw(42, "cpu", 48, 2, 10, 3)
host = 2  # Keep the generated hour and region when pinning a host.
day, zone = dg.nyctaxi_query_draw(42, "trips", 30, 7, 265)

query_ids = [1, 2, 3, 4]
standard_order = dg.tpcds_query_order(query_ids, standard=True, seed=42, random_seed=0)
shuffle_order = dg.tpcds_query_order(query_ids, standard=False, seed=None, random_seed=42)
```

`tpcds_query_order` orders BenchBox query IDs **before variant expansion**. With `standard=True` and a non-`None` seed it uses BenchBox's deterministic swaps; otherwise it matches `random.Random(random_seed).shuffle` on a copy. Items and seeds are signed 64-bit integers, and both seed arguments must be supplied (`seed` may be `None`). It does not mutate the input, Python's random state, or DSQGEN's stream order.
