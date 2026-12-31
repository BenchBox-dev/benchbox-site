# Companion Outline: Table formats for benchmarking (Post #0)

**Maintained draft:** [`../drafts/00-table-formats-what-we-learned.md`](../drafts/00-table-formats-what-we-learned.md)
**Measurement receipt:** [`../research/format-measurements-v060-2026-12-27.md`](../research/format-measurements-v060-2026-12-27.md)
**Chart:** [`../images/tpch_sf1_format_storage_and_query.png`](../images/tpch_sf1_format_storage_and_query.png)

**Thesis and evidence boundary:**

- Changing the storage format and codec on one machine (DuckDB 2.0.1, BenchBox 0.6.0, TPC-H SF 1) swings external scan time nearly 3x (`435.6 ms` Vortex to `1,273.8 ms` Delta Zstd) and disk footprint 4.5x (`230.7` to `1,041.5 MiB`).
- Keep loaded platform runs (DuckDB native, `--platform ducklake`) clearly separated from external file scans (`read_vortex`, `read_parquet`, `delta_scan`), and compare Delta vs Parquet with codec held constant (`1.23x` Snappy, `1.97x` Zstd).
- Cite [docs.vortex.dev](https://docs.vortex.dev/) for Vortex (never DOI `10.1145/3626246.3653396`).

**Open pre-publication checks:**

- Confirm the `Table Format Guides` link resolves on `main` when moving to `blog/`.
- Keep SF 10 and cloud object-storage comparisons out of Post #0; those belong in Posts 2-4 once measured.
