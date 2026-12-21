---
tags: [data, python]
---

# BenchBox Data Generator

Use `benchbox-datagen` to create benchmark data without a database. The Rust library has a Python interface. It can write Parquet and delimited files, stream Arrow batches to another program, and create source files for workloads such as TPC-DI.

## Choose an entry point

| If you want to… | Start here |
| --- | --- |
| Create a small dataset in Python | [Getting started](getting-started.md) |
| Choose a workload and check what it writes | [Supported generators](generators/index.md) |
| Size a dataset, select tables or consume batches | [Generating data](generating-data.md) |
| Look up a function or return type | [Python API](reference/python-api.md) |
| Prepare and reuse data for a BenchBox run | [BenchBox data generation](../usage/data-generation.md) |

## Which version do I have?

This manual describes [benchbox-datagen 0.4.8](https://pypi.org/project/benchbox-datagen/0.4.8/). Check the package in the environment that will create the data:

```python
import benchbox_datagen as dg

print(dg.__version__)
```

The library and BenchBox have separate releases. BenchBox 0.6.0 accepts generator versions from 0.4.5 up to, but not including, 0.5. A compatible installation may therefore have an older Python interface. Use a separate environment to try this manual rather than replacing a benchmark's dependencies.

The [BenchBox CLI](../reference/cli/datagen.md) manages benchmark configuration, output paths and reuse. A Python option here does not imply a CLI flag. For example, a wider embedding supported by the library can still exceed the [BenchBox Vector Search limit](../benchmarks/vector-search.md#scale-factors).

For source code, issues and contributions, see the [generator repository](https://github.com/BenchBox-dev/benchbox-datagen).
