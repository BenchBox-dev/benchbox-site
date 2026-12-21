---
tags: [data, python]
---

# Supported generators

Pass the identifier, not the display name, to the [Python API](../reference/python-api.md). Use `generate_table` for Arrow or `write_tables` for files, except for `tpcdi` and `tpcds_obt`, which use `write_source_files`.

| Generator | Identifier | What you get |
| --- | --- | --- |
| [TPC-H](tpc-h.md) | `tpch` | Eight relational tables for orders, parts and suppliers |
| [TPC-DS](tpc-ds.md) | `tpcds` | 24 retail tables with correlated sales and returns |
| [TPC-DI](tpc-di.md) | `tpcdi` | Three staging batches and audit files |
| [TPC-DS OBT](tpc-ds-obt.md) | `tpcds_obt` | Denormalized sales and returns plus a manifest |
| [SSB](ssb.md) | `ssb` | Line orders and four dimensions |
| [ClickBench](clickbench.md) | `clickbench` | Synthetic web traffic, not the downloaded hits dataset |
| [TPC-H skew](tpch-skew.md) | `tpch_skew` | TPC-H tables with configurable skew |
| [Vector Search](vector-search.md) | `vector_search` | Normalized embeddings and 100 probes |
| [CoffeeShop](coffeeshop.md) | `coffeeshop` | Order lines, products and locations |
| [H2ODB](h2odb.md) | `h2odb` | Trips for analytical queries |
| [Synthetic Join Order](joinorder-synthetic.md) | `joinorder_synthetic` | Synthetic movie data, not the canonical IMDb download |
| [AMPLab](amplab.md) | `amplab` | Rankings, visits and documents |
| [NYC Taxi](nyctaxi.md) | `nyctaxi` | Trips and related tables |
| [FlightData](flightdata.md) | `flightdata` | Synthetic flights and dimensions |
| [TSBS DevOps](tsbs-devops.md) | `tsbs_devops` | Time series for simulated hosts |

Scale is specific to each workload. For example, TPC-DI starts at integer scale 3, while TPC-H can generate a small fractional dataset. Use [dataset inspection](../generating-data.md) before planning storage. To choose a workload by the queries it runs, see the [BenchBox catalogue](../../benchmarks/index.md).
