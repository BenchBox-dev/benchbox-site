---
tags: [data, python]
---

# Reproducible generation

First decide what must match: the logical rows, the order, the stored bytes, or the generator's published compatibility cases. Each requires a different check.

## Record the inputs

Keep the library version, generator and table names, scale factor, options, seed, format, compression, part count and selection, and physical layout with each run. For query generation also keep the exact template and distribution inputs, parameters and stream settings. Record thread count for performance comparisons even when it does not affect output.

Seeded synthetic generators use 42 by default and accept unsigned 64-bit seeds. Not every generator draws random values: CoffeeShop accepts a seed without changing its rows. TPC-H rejects an explicit table seed. Query and refresh seeds have [separate rules](reference/query-generation.md).

## Check thread independence

Synthetic tables use deterministic blocks. Independent named random streams and ordered output keep worker scheduling from changing the bytes. A block is normally 65,536 rows, but workloads can use a different block size. The library does not promise to replay the legacy Python random stream.

```python
from pathlib import Path
import benchbox_datagen as dg

samples = []
for threads in (1, 2):
    result, = dg.write_tables(
        "ssb", 0.01, f"data/ssb-{threads}", tables=["customer"],
        format="tbl", seed=42, threads=threads,
    )
    samples.append(Path(result.path).read_bytes())
assert samples[0] == samples[1]
```

For large files compare streaming digests instead of holding files in memory. Keep the same file boundaries, writer and settings. If downstream software rewrites a Parquet file, compare schema and rows, including duplicate counts. Compare order only when it is meaningful. Sorting both sides can hide an ordering regression.

## Check changes across releases

Use [output contracts](reference/output-contracts.md) to check the registered cases your consumer needs. Then verify the files you actually stored. A matching contract is not a checksum of your output directory, and an unchanged row count does not imply unchanged values.

See [reference compatibility](reference/compatibility.md) for tested scales and exceptions, [distributed generation](distributed-generation.md) for split output and [refresh sets](reference/refresh-sets.md) for update data.
