# Companion Outline: Parquet basics (Post #1)

**Maintained draft:** [`../drafts/01-parquet-basics.md`](../drafts/01-parquet-basics.md)
**Measurement receipt:** [`../research/format-measurements-v060-2026-12-27.md`](../research/format-measurements-v060-2026-12-27.md)
**Chart:** [`../images/parquet_sf1_codecs.png`](../images/parquet_sf1_codecs.png)

**Thesis and evidence boundary:**

- At TPC-H SF 1 on BenchBox 0.6.0 and DuckDB 2.0.1 (`122,880` rows per row group, PyArrow 24.0.0; do not call observed `1.0` metadata PyArrow's default, which is `2.6`), Parquet `zstd` cuts storage 58% vs uncompressed Parquet (`262.6` vs `626.0 MiB`) with nearly identical 22-query median total (`645.0` vs `644.5 ms`) and 10% higher per-query geometric mean (`25.6` vs `23.3 ms`).
- Snappy (`953.8 ms`) and Gzip (`1,235.0 ms`) lagged both; do not speculate on Snappy's decode bottleneck without profiling.
- Do not extrapolate SF 100 cloud row-group sizing from local SF 1 measurements; note BenchBox 0.6.0's `benchbox convert` default is `snappy`, so always pass `--compression zstd` explicitly.
