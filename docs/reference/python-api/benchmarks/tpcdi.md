---
tags: [reference, python-api, tpc-di]
---

# TPC-DI Benchmark API

> [!IMPORTANT]
> TPC-DI in BenchBox is a beta ETL workload with no query set. It runs in SQL mode and in DataFrame mode, where the warehouse is written to Delta Lake and DuckDB audits it; see the [supported engines and tested scales](../../../benchmarks/tpc-di.md#supported-engines-and-tested-scales). BenchBox reports `TPC_DI_RPS` when the audit passes. Derived from TPC-DI; not an audited TPC result. See the [TPC-DI Benchmark](../../../benchmarks/tpc-di.md) page for the workload, platforms and attribution.

Python API reference for the TPC-DI (Data Integration) benchmark.

## Overview

`TPCDI` generates the TPC-DI source data and exposes the warehouse schema. The ETL itself runs through the CLI: `benchbox run --benchmark tpcdi` loads the warehouse (a historical load and two incremental updates), runs the audit and records the result. There are no BenchBox-written TPC-DI queries and no `benchbox[tpcdi]` extra; `benchbox-datagen` installs with BenchBox and needs no Java.

## Quick Start

```python
from benchbox import TPCDI

benchmark = TPCDI(scale_factor=0.01, output_dir="tpcdi_data")
benchmark.generate_data()
print(benchmark.get_queries())
print(benchmark.get_create_tables_sql()[:60])
```

To run the ETL and the audit, use the CLI:

```bash
benchbox run --platform duckdb --benchmark tpcdi --scale 0.01 --phases generate,load,power
```

## API Reference

### TPCDI Class

#### `benchbox.TPCDI`

<span id="benchbox.tpcdi.TPCDI"></span>

Creates the TPC-DI benchmark. `TPCDI` is the public facade over `benchbox.core.tpcdi.benchmark.TPCDIBenchmark` and inherits the common lifecycle described in [Base Benchmark API](../base.md).

**Import:** `from benchbox import TPCDI`

##### Parameters

| Name | Type | Default | Meaning |
| --- | --- | --- | --- |
| `scale_factor` | `float` | `1.0` | Standard scale factors are 3, 5, 10 and 100; 0.01, 0.1 and 1 are unofficial test scales. The CLI default is 5. |
| `output_dir` | `str`, `Path` or `None` | `None` | Output root for the generated source data. |
| `**kwargs` | keyword arguments | none | Passed to the base benchmark, for example `verbose` and `quiet`. |

##### Limits

TPC-DI warehouse tables cannot be sorted, partitioned or clustered; only the input files have [layout options](../../../usage/organized-data-generation.md#tpc-di-input-files). `--datagen-backend legacy` is refused for TPC-DI.

### Methods

<span id="benchbox.tpcdi.TPCDI.generate_data"></span>

#### generate_data()

Generates the source staging data with `benchbox-datagen` and returns a list holding the output directory. At scale factors of 3 or more it writes the native data; at 0.01, 0.1 and 1 it derives a seeded, deterministic downsample of the scale factor 3 data.

<span id="benchbox.tpcdi.TPCDI.get_queries"></span>

#### get_queries(dialect=None)

Returns an empty dictionary: TPC-DI defines no BenchBox queries.

<span id="benchbox.tpcdi.TPCDI.get_query"></span>

#### get_query(query_id, \*, params=None)

Always raises `ValueError` (`TPC-DI defines no BenchBox queries`).

<span id="benchbox.tpcdi.TPCDI.run_benchmark"></span>

#### run_benchmark(connection, query_ids=None, fetch_results=False, setup_database=True)

Always raises `ValueError`: there are no queries to run. Use `benchbox run --benchmark tpcdi`.

<span id="benchbox.tpcdi.TPCDI.get_schema"></span>

#### get_schema(dialect="standard")

Returns a mapping from table name to a definition with `name` and `columns` for the TPC-DI warehouse and staging tables.

<span id="benchbox.tpcdi.TPCDI.get_create_tables_sql"></span>

#### get_create_tables_sql(dialect="standard", tuning_config=None)

Returns the `CREATE TABLE IF NOT EXISTS` statements for the TPC-DI tables. TPC-DI declares no primary or foreign keys, so a tuning configuration that requests them adds nothing.

## Core Implementation Class

### `benchbox.core.tpcdi.benchmark.TPCDIBenchmark`

<span id="benchbox.core.tpcdi.benchmark.TPCDIBenchmark"></span>

The implementation behind `TPCDI`. It subclasses `BaseBenchmark`, sets `SKIP_DATA_LOADING = True` (the ETL loads the staging files itself) and additionally accepts a `TPCDIConfig` as `config`. `generate_source_data(timeout_seconds=None)` returns the staging result for the generated files.

**Import:** `from benchbox.core.tpcdi.benchmark import TPCDIBenchmark`

### `benchbox.core.tpcdi.config.TPCDIConfig`

<span id="benchbox.core.tpcdi.config.TPCDIConfig"></span>

A dataclass of generation and validation settings that `TPCDIBenchmark` accepts as `config`. A `scale_factor` of 0 or less is replaced by `1.0`, and `chunk_size` is clamped to 1000 to 50000.

**Import:** `from benchbox.core.tpcdi.config import TPCDIConfig`

| Field | Type | Default | Meaning |
| --- | --- | --- | --- |
| `scale_factor` | `float` | `1.0` | Data size multiplier. |
| `output_dir` | `Path` or `None` | `None` | Output root; `None` uses the default benchmark-runs datagen directory. |
| `chunk_size` | `int` | `10000` | Rows per processing chunk. |
| `generation_seed` | `int` | `42` | Seed for generated data. |
| `enable_validation` | `bool` | `True` | Turns on data validation. |
| `strict_validation` | `bool` | `False` | Strict validation mode. |
| `optimize_memory` | `bool` | `True` | Turns on memory-saving processing. |
| `log_level` | `str` | `"INFO"` | `DEBUG`, `INFO`, `WARNING`, `ERROR` or `CRITICAL`. |

## See Also

- [Benchmark APIs](index.md) - Benchmark API overview
- [TPC-H Benchmark API](tpch.md) - TPC-H benchmark API
- [TPC-DS Benchmark API](tpcds.md) - TPC-DS benchmark API
- [Base Benchmark API](../base.md) - Base benchmark interface
- [Results API](../results.md) - Results API
- [TPC-DI Benchmark](../../../benchmarks/tpc-di.md) - TPC-DI workload, platforms and attribution

### External Resources

- [TPC-DI Specification](http://www.tpc.org/tpcdi/) - Official TPC-DI documentation
- [Slowly Changing Dimensions](https://en.wikipedia.org/wiki/Slowly_changing_dimension) - SCD patterns
