---
tags: [data, python]
---

# Output contracts

A generator's manifest maps named cases to SHA-256 digests. A case records a specific tested output: for example, a table at a known scale, an Arrow schema, part boundaries or generated query text. Check the cases that matter to your consumer, not just the package version.

## Check a required case

This example uses the published TPC-H reference for uncompressed `lineitem` at scale 0.01. Keep expected digests from an independently accepted baseline, not from the candidate wheel you are testing.

```python
import hashlib
from pathlib import Path
import benchbox_datagen as dg

case = "dbgen/0.01/lineitem"
expected = "517b566190fbeadc638602554d109a463631e19788936ccb97196ebd407b51f1"
manifest = dg.output_contract_manifest("tpch")
if manifest.get(case) != expected:
    raise RuntimeError(f"Missing or changed generator case: {case}")

file, = dg.write_tables("tpch", 0.01, "data/check", format="tbl", tables=["lineitem"])
with Path(file.path).open("rb") as data:
    assert hashlib.file_digest(data, "sha256").hexdigest() == expected
```

The first check asks whether the installed library declares the case. The second checks actual bytes for this particular file. Do not compare a compressed file, a shard or a Parquet file with this text digest.

## Compare versions

- `output_contract_manifest(benchmark)` returns the installed cases. An unrelated new case does not invalidate a required case. A missing or different one needs investigation.
- `released_output_contracts()` maps recorded versions to benchmarks to manifests. A missing case in a historical manifest means it was not frozen there, not that the old generator produced different data. The installed release need not be in its own history.
- `output_contract(benchmark)` is a display identifier. It hashes the sorted manifest entries as `<case>\t<digest>\n`, without timestamps or package versions. Any addition changes it. `output_contracts()` returns these IDs for every benchmark.

Names are case-insensitive; unknown benchmarks raise `ValueError`. Coverage includes source-file generators, not just tables. The `parts/<n>/<scale factor>` cases cover half-open source-row ranges, not file checksums. The TPC-H and TPC-DS boundaries are pinned at 2, 4 and 8 parts at scales 1, 10 and 100; synthetic boundaries are pinned at four parts.

Within a minor series such as 0.4.x, a patch can add cases but must not change or remove released cases. An incompatible change requires a new minor series. This protects registered cases, not every possible parameter combination. See [reproducibility](../reproducibility.md) for what to record and [the contract tooling](https://github.com/BenchBox-dev/benchbox-datagen/tree/v0.4.8/tools) for how the library checks them.
