---
tags: [reference, data]
---

# Writing TPC refresh sets

`write_refresh` writes update files for [TPC-H](../generators/tpc-h.md) or [TPC-DS](../generators/tpc-ds.md). It does not generate the base dataset, load inserts, or apply deletes to a database. Use the same benchmark and scale as your base dataset. These files use the reference generators' delimited formats; there is no Parquet, part selection, or layout option. See the [Python API](python-api.md) for the call signature and `FileStat` fields.

Each call starts at set 1 and writes through `sets`, inclusive. There is no start-set argument: to obtain set 127, request 127 sets and select the files for set 127. `sets` must be a positive signed 32-bit integer. SSB and the other generators do not support this API; [TPC-DI staging batches](../generators/tpc-di.md) use `write_source_files` instead.

## TPC-H: inserted orders, line items and deleted order keys

A set contains `orders.tbl.u<N>`, `lineitem.tbl.u<N>` and `delete.<N>`, where `<N>` is the set number. Orders and line items have matching inserted order keys and no trailing `|`. The delete file has one base order key per line. A set inserts and deletes `10 * floor(150 * scale_factor)` orders, with a variable number of line items. For a whole-number refresh stream, the base order count must be divisible by 100 and the set must contain at least one order. The scale must also support supplier links, as for base line items. TPC-H does not accept `rng_seed`.

```python
from pathlib import Path

import benchbox_datagen as dg

out = Path("out/tpch-refresh-sf0.01")
files = dg.write_refresh("tpch", 0.01, out, sets=2)
for file in files:
    print(file.table, Path(file.path).name, file.rows, file.bytes)
```

At scale 0.01 this produces six files, with ten inserted orders and ten deleted order keys in each set. The committed `dbgen -U` comparison checks the names and SHA-256 digests of all 60 files for sets 1–20 at this scale.

## TPC-DS: staging files and delete ranges

Positive scales below 1 are accepted, even below the base-table generation floor of 0.009. At or above 1, only the `dsdgen -update` grid is supported: `1`, `10`, `100`, `300`, `1000`, `3000`, `10000`, `30000`, `100000`. The bundled reference aborts off that grid for the tested scales at or above 1; Datagen raises `ValueError` listing the accepted scales before creating the directory or any file. `rng_seed` corresponds to `dsdgen -rngseed`: it is a signed 32-bit integer and defaults to `19620718`.

Each set can contain 21 staging files, named `s_<table>_<N>.dat`, plus `delete_<N>.dat` and `inventory_delete_<N>.dat`. The two delete files each contain three `start_date|end_date` rows. The staging file stems are:

| Group | Stems after `s_` |
| --- | --- |
| Catalog | `catalog_order`, `catalog_order_lineitem`, `catalog_page`, `catalog_returns` |
| Store | `purchase`, `purchase_lineitem`, `store`, `store_returns` |
| Web | `web_order`, `web_order_lineitem`, `web_page`, `web_returns`, `web_site` |
| Shared | `call_center`, `customer`, `customer_address`, `inventory`, `item`, `promotion`, `warehouse`, `zip_to_gmt` |

Like `dsdgen`, Datagen omits a staging file if the set has no rows for it. Observed first-set counts with the default seed are 13 files at scale 0.0001, 19 at 0.003, and 23 at 0.008 and 0.01. Do not assume every run yields 23 files per set. The reference's leap-year calendar lookup advances a 31 December date to 1 January in a corner case; Datagen reproduces that behavior. With the default seed at scale 0.01, the first row of `delete_127.dat` is `2000-12-31|2001-01-01`.

```python
from pathlib import Path

import benchbox_datagen as dg

files = dg.write_refresh("tpcds", 0.01, Path("out/tpcds-refresh-sf0.01"), sets=2)
delete_ranges = next(Path(file.path) for file in files if Path(file.path).name == "delete_2.dat")
for line in delete_ranges.read_text(encoding="utf-8").splitlines():
    start_date, end_date = line.split("|")
    print(start_date, end_date)
```

SHA-256 agreement with the bundled `dsdgen -update <N> -terminate n` was observed at scales 0.0001, 0.003, 0.005, 0.008, 0.05, 0.5, 10 and 100 (set 1), 0.01 (sets 1 and 127), and 1 (sets 1–7 with the default seed, and sets 1–2 with seed `20260709`). Committed reference hashes cover scales 0.0001, 0.01, 1, 10 and 100; the checks at 10 and 100 are opt-in. This is evidence for those comparisons, not an exhaustive test of all accepted scales, seeds or set numbers.

## Return values, failures and overwrites

A successful call returns one `FileStat` per file actually written; no entry is made for an omitted table. `rows` counts records, including rows in delete files, `bytes` is the size written, and `layout_hash` is `None`. Use the returned path and filename to distinguish sets and delete files rather than assuming a fixed list order or relying on the table label alone.

Invalid requests or scale-dependent generation errors raise `ValueError`; filesystem failures raise `OSError`. Scale-dependent arithmetic and indexing failures are reported as errors. A Python interrupt requests cancellation and propagates the original interrupt. A failed or cancelled write removes only the files that run newly created. It does **not** restore your original contents at an existing path: that file is overwritten when reached and may be left incomplete. Unrelated files and stale files for skipped tables or unrequested sets are not cleared. Use a fresh directory for each run if you need an isolated set of files; only consume it after the call succeeds.

For base-table and query comparisons rather than refresh-file comparisons, see [Reference compatibility](compatibility.md).
