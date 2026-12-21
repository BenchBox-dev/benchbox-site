---
tags: [reference, data]
---

# Reference compatibility

A byte match is specific to a reference, operation and output format. The comparisons below cover the documented cases, not all combinations of scale, seed, template or layout. They do not establish TPC certification or make a Datagen run an audited benchmark result. See the [Python API](python-api.md) for supported call forms.

## Base tables

| Generator | What was compared |
| --- | --- |
| [TPC-H](../generators/tpc-h.md) | All eight delimited tables at scale 0.01 and 0.1 against the bundled `dbgen`, without a trailing `\|`. The supplier correction below is outside those two frozen scales. |
| [TPC-DS](../generators/tpc-ds.md) | All 24 delimited benchmark tables at scale 0.01, 0.1 and 1 against the bundled patched `dsdgen` with `-TERMINATE n`. `dbgen_version` is not a benchmark table and is not exported. Additional tests check Arrow schemas, counts, active locations and key integrity. |

Arrow schemas follow BenchBox's converter, including integer, decimal and date types and non-nullability. Arrow and Parquet are not byte comparisons with the C tools' text files. Delimited bytes depend on the selected format, and Parquet bytes also depend on the writer and layout options. Thread count does not change the generated content or the bytes for identical writer settings.

### TPC-H fractional supplier correction

The reference supplier step uses integer division: `floor(S / 4) + floor((partkey - 1) / S)` for `S = floor(10000 * SF)` suppliers. If `k * step` is divisible by `S` for some `k` from 1 through 3, two of the four supplier slots coincide. Datagen tries the closest alternate steps in the order `+1`, `-1`, `+2`, `-2`, and so on until the four suppliers are distinct. Only `partsupp` and `lineitem` supplier assignments for affected parts differ; other tables are unchanged. Generating supplier links requires at least four suppliers.

At or above BenchBox's minimum scale 0.01, the affected supplier counts are every multiple of 3 from 102 through 240, in the range `0.0102 <= SF < 0.0241`. For counts 231, 234, 237 and 240, an additional condition holds: `floor(200000 * SF) > 20 * S`. Below 0.01, use the step rule rather than that list. Keep cached results at affected scales separate from data produced without the correction. The synthetic `tpch_skew` generator follows TPC-H for `partsupp` but draws its `lineitem` supplier keys independently.

### TPC-DS scale models

Base-table generation starts at scale 0.009, accepts fractional scales below 1, and requires whole scales from 1 upward. Below 1, the patched reference model uses `max(1, floor(SF1 rows * SF))` for scaled tables while leaving six static tables fixed. The model also retains active location counts; a sales or returns source-row count is not necessarily the number of output rows. [Query rendering](query-generation.md) accepts positive fractional scales below 1 and whole scales through 100000. [Refresh generation](refresh-sets.md) accepts positive fractional scales below 1 but only the nine `dsdgen` grid values at or above 1. Acceptance by one operation does not imply acceptance by another.

## Queries and refresh files

The TPC-H replay compares parameter lists for the pinned BenchBox corpus's named and random qgen cases. It expects quick errors for the seed-0 nontermination cases (Q7 and Q12), not a timeout. Datagen also declines qgen's implicit time seed and `-p` permutations; callers must request qualification values or supply a seed and manage query ordering independently.

The TPC-DS corpus covers single-template output, per-template streams, full-corpus streams, and explicit parameter overrides. It matches defined C output in the corpus; for short `ulist` permutations it verifies the deterministic repetition instead of comparing allocator-dependent values. On affected explicit cases only the seeded round-trip comparison is omitted; the rewritten template, explicit SQL and applicable alternate-seed comparisons still run. The [query reference](query-generation.md) lists the affected grid cases, off-grid examples and unsupported expressions. The corpus is not a validation of arbitrary SQL dialects or caller templates.

Refresh verification compares **complete file sets** and file digests against the matching bundled update generator. It covers 20 TPC-H sets at scale 0.01 and a selection of TPC-DS scales, sets and seeds. See [Writing TPC refresh sets](refresh-sets.md) for the exact matrix, tiny-scale omissions and the preserved leap-year behavior in set 127.

## Source files and synthetic workloads

- [TPC-DI](../generators/tpc-di.md) writes the 476-file DIGen 1.1.0 / PDGF 2.5 staging tree, not a loaded warehouse. Reference hashes and line counts were checked at integer scales 3, 5, 10 and 100. The exception is `digen_report.txt`: its generator line names Datagen, it omits the Java version, and its time, command line and throughput lines differ as they can between DIGen runs. The report comparison normalizes those differences. Scale must be a whole number of at least 3.
- [TPC-DS one big table](../generators/tpc-ds-obt.md) is compared with BenchBox's DuckDB build using row and column equality with duplicate counts, not with a TPC-provided OBT or Parquet byte stream. Datagen preserves a missing call-center field as a true SQL null where the reference build read the literal `NULL` as text. No call-center row at scales 0.01, 1 or 10 has such a field. Both dimension modes have frozen hashes for a sorted delimited reference export and per-channel counts at 0.01.
- [SSB](../generators/ssb.md) follows the legacy BenchBox schema and value domains, but uses a different random stream. The date table has exactly 2,556 rows at every scale, including fractional scales where the reference would shrink it and leave missing parents. Its shared rows match the legacy date file apart from line endings; Datagen omits the legacy 2,557th day. At non-integral scale at or above 1, the reference truncates the scale first; Datagen scales customer, supplier and line-order counts from the actual scale and uses its actual base-two logarithm for parts. The final order can be cut at the exact line-order count. Acceptance checks exercise key integrity, distributions and the 13-query DuckDB/DataFusion comparison, not byte parity for randomized tables.
- Other [synthetic workloads](../generators/index.md) produce deterministic instances, not copies of downloaded data such as canonical ClickBench hits or IMDb. For tests against legacy BenchBox generators, distinguish schema, distribution and query checks from exact file comparisons. CoffeeShop order lines match the legacy calculation apart from LF versus CRLF, but the dual-engine query verification is bounded to scales 0.01, 0.1 and 1. Vector Search's dual-engine cases compare result IDs using common SQL expressions, not bit-identical floating-point scores.

## Check compatibility for a cached artifact

Use case-level [output contracts](output-contracts.md) to check the recorded cases your consumer needs across package versions. An aggregate contract ID can change because a case was added, even if every case you require still matches. A scale, template, seed or set missing from the manifest does not get a compatibility guarantee from a nearby case. For such artifacts record the package version and full generation inputs, and compare the generated content or hashes that matter to your consumer.

```python
import benchbox_datagen as dg

benchmark = "tpch"
case = "dbgen/0.01/lineitem"
expected = dg.released_output_contracts()["0.4.8"][benchmark][case]
current = dg.output_contract_manifest(benchmark)
if current.get(case) != expected:
    raise RuntimeError(f"{benchmark} output contract changed for {case}")
```

This compares recorded digests. It does not generate data, examine any cached file, or validate a caller's template assets.
