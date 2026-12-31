---
tags: [advanced, concept, vector-search, custom-benchmark]
---

<!-- Copyright 2026 Joe Harris / BenchBox Project. Licensed under the MIT License. -->

# Vector Search Benchmark

> **CLI name:** `vector_search` - use `benchbox run --benchmark vector_search`
>
> **Query templates:** [every Vector Search query](queries/vector_search/index.md)

Vector Search compares exact k-nearest-neighbor (kNN) SQL with and without
metadata filters on analytical databases. The same synthetic embeddings let
you compare how engines rank vectors and what changes when a query filters the
candidate rows. This is a baseline for the retrieval step, not a measure of
embedding relevance or retrieval-augmented generation (RAG) quality.

[ANN-Benchmarks](https://ann-benchmarks.com/) inspired the methodology:
use a common workload and distinguish search speed from retrieval accuracy.
We surveyed [VectorDBBench](https://github.com/zilliztech/VectorDBBench) for
workload context. BenchBox generates its own data; it does not use either
project's datasets or claim conformance with either benchmark.

## Overview

| Property            | Value                                               |
| ------------------- | --------------------------------------------------- |
| **Total Queries**   | 6                                                   |
| **Data Source**     | Synthetic embeddings (reproducible)                 |
| **Default Dimensions** | 128                                              |
| **Primary Target**  | DuckDB (`array_cosine_similarity`, `array_distance`) |

## Query Coverage

| ID | Workload |
| --- | --- |
| Q1 | Top 10 by cosine similarity |
| Q2 | Top 10 by Euclidean (L2) distance |
| Q3 | Top 10 by cosine similarity within one category |
| Q4 | Top 100 by cosine similarity (large-k query) |
| Q5 | Approximate cosine top 10 with an HNSW index on DuckDB or PostgreSQL |
| Q6 | Top 20 by cosine similarity within three categories |

<span id="notes"></span>

Q1–Q5 use probe 1 and Q6 uses probe 2. On unit vectors, cosine and L2 give
essentially the same ranking. Q2 measures the cost of a different operator.
Q4 requests a larger exact result; it is not the reference for Q5.

## Measuring approximate search on DuckDB

To run Q5, install the [DuckDB VSS extension](https://duckdb.org/docs/stable/core_extensions/vss.html)
once for the DuckDB version and user that run BenchBox. In that DuckDB session, run:

```sql
INSTALL vss;
```

BenchBox does not install extensions for this workload. It loads VSS, obtains
the exact top 10 from the original table with Q1, and builds a cosine HNSW
index on a temporary copy of the IDs and embeddings. Allow memory for that
copy and the index. Neither setup nor the reference search counts toward Q5
latency. The index does not persist in the database.

BenchBox checks the plan for `HNSW_INDEX_SCAN`. Without VSS or that operator,
Q5 is skipped, not timed as a scan. A dry run shows the candidate SQL, but
does not prepare its temporary table or probe, verify the plan or measure recall.

In result bundles from schema 2.15, `benchmark.vector_search` reports:

- `recall_at_10`: the mean fraction of the ten exact IDs that the index returned,
  over all 100 generated probes. Seven matching IDs for a probe means 0.7,
  regardless of order.
- `min_recall_at_10`: the lowest recall of any probe. A good mean can hide
  probes that the index serves badly.
- `recall_probes`: the number of probes scored, always 100.
- `table_copy_ms` and `index_build_ms`: the setup cost, which Q5 latency excludes.
  PostgreSQL's index build time includes `ANALYZE`; DuckDB's does not.
- `latency_ms`: p50, plus p95 with at least 20 measurements and p99 with at
  least 100.
- `queries_per_second`: measured calls divided by their total execution time in seconds.
- `measurements`, `probe_id`, `query_id` and `operator`: the sample count and
  the timed search.

BenchBox scores recall after the timed queries, so scoring does not change the
timings. If any probe cannot be scored through the index, Q5 fails. Results
from schemas 2.13 and 2.14 hold recall for probe 1 only. Do not compare that
recall with the 100-probe mean. The run summary and `benchbox compare` name the
number of probes, and `compare` reports recall as not comparable when the two
results used different numbers.

Latency is still a serial rate for repeated searches with **one probe**, not
concurrent serving throughput. Results from before schema 2.13 repeated Q1 for
Q5, so their Q5 timings are not comparable.

A fast Q5 with low recall is not a win. Recall on this synthetic data falls as
the data grows, because the vectors point in random directions and the index
settings stay at their defaults. Real embeddings usually have more structure,
so measure recall on your own data. To change the index settings, see
[Tune the Vector Search Index](vector-search-tuning.md).

## Scale Factors

From BenchBox 0.6.0, scale targets a modeled data volume, not a fixed
number of rows. Wider embeddings leave room for fewer vectors. The count comes
from `benchbox_datagen.vector_search_vectors(scale_factor, dimensions)`, which
gives the same values in benchbox-datagen 0.4.4 and 0.4.5. The default width
of 128 still gives one million vectors at SF 1. `vector_queries` always
contains 100 probes.

| Dimensions | Vectors at SF 0.01 | Vectors at SF 0.1 | Vectors at SF 1 |
| ---: | ---: | ---: | ---: |
| 1 | 345,999 | 3,459,998 | 34,599,983 |
| 64 | 19,865 | 198,656 | 1,986,566 |
| 128 | 10,000 | 100,000 | 1,000,000 |
| 384 | 3,297 | 32,977 | 329,774 |
| 768 | 1,637 | 16,377 | 163,770 |
| 1,536 | 812 | 8,127 | 81,270 |
| 65,536 | 17 | 176 | 1,767 |

These are row counts, not file sizes. The [SF 1 calibration](sf1-calibrated-sizes.md)
used the default width of 128. In a separate
[Linux measurement](https://github.com/BenchBox-dev/BenchBox/actions/runs/49896986180),
benchbox-datagen 0.4.4 wrote about 1.31 to 1.34 GB of delimited data across
five widths at SF 1. The totals include both `vectors` and the 100 rows of
`vector_queries`. They are measured bytes, not estimates or Parquet sizes.

| Dimensions | Delimited bytes at SF 1 |
| ---: | ---: |
| 1 | 1,309,879,575 |
| 2 | 1,332,458,953 |
| 7 | 1,333,434,433 |
| 128 | 1,341,069,479 |
| 1,536 | 1,342,847,031 |

BenchBox 0.6.0 requires native generation and limits it to 65,536 dimensions.
Installing a newer benchbox-datagen does not raise the BenchBox limit.
The [standalone Vector Search generator](../datagen/generators/vector-search.md) documents its own width range and row-count formula.
`--datagen-backend legacy` is refused: BenchBox 0.5.1 was the last release
with the legacy NumPy generator.
Regenerate older datasets and reload DuckDB after upgrading or changing width.
For small runnable experiments, start with the [scenario cookbook](#scenario-cookbook).

## Usage

```bash
benchbox run --platform duckdb --benchmark vector_search --scale 1.0

benchbox run --platform duckdb --benchmark vector_search --scale 0.1 \
  --benchmark-option dimensions=64

benchbox run --platform duckdb --benchmark vector_search --scale 1.0 \
  --benchmark-option dimensions=768
```

The three commands generate 1,000,000, 198,656 and 163,770 vectors respectively.

## Benchmark Options

| Option       | Default | Description                    |
| ------------ | ------: | ------------------------------ |
| `dimensions` | 128 | Positive embedding width, up to 65,536. BenchBox refuses a larger width. PostgreSQL has [lower limits](#postgresql-limits). |

Each width other than 128 has its own ranking, trend and Results Explorer
group, and its label ends with the width, for example
`vector-count-scaled-1536`. Stored results of such a width that did not record
it are left out of rankings, trends and regression checks.

## Platform Support

DuckDB is the reference platform for the end-to-end examples above. BenchBox
also renders dialect-specific SQL for engines such as PostgreSQL (using
`pgvector`), ClickHouse, Snowflake, StarRocks, and Doris. A SQL rendering alone
does not establish that a platform can create the schema, load the embeddings,
and run all six queries. For known restrictions, see the
[compatibility matrix](../compat/capability-matrix.md).

On DuckDB and MotherDuck, use `--table-mode native` for Vector Search.
External CSV and Parquet views do not preserve the fixed width of each
embedding. BenchBox refuses that combination before generating data rather
than timing a conversion on every row. Native tables do not by themselves
enable Q5, which needs an index on a supported engine.

BenchBox refuses a platform only when it has a known Vector Search failure, and
the message gives the reason. BigQuery, CedarDB, DataFusion SQL, DuckLake,
LakeSail, pg_duckdb, pg_mooncake, QuestDB, Redshift, Snowflake, SQLite and
TimescaleDB are refused. For example, BigQuery cannot load repeated vector
fields from CSV, CedarDB cannot create a vector extension, DuckLake cannot store
fixed-size arrays, and Snowflake cannot `COPY INTO` a `VECTOR` column directly.
Other SQL platforms can start a run, but that is not a claim that BenchBox has
tested them.
StarRocks versions before 3.4 skip Q2 because they lack `l2_distance`. On
StarRocks, BenchBox 0.6.0 and earlier reported the squared Q2 distance. The
neighbors and their order were correct.

In DataFrame mode, pandas, Polars and PySpark run the five exact queries
(Q1–Q4 and Q6). They do not provide an indexed Q5 measurement.

For Q5, use DuckDB with VSS or PostgreSQL with `pgvector` already enabled.
BenchBox does not enable `pgvector`. Run `CREATE EXTENSION vector` in an empty
target database first. If BenchBox creates the database, or replaces it with
`--force datagen`, run it in `template1` instead.
PostgreSQL reports recall only when the plan uses the cosine HNSW index.
On a small table, PostgreSQL may choose a table scan instead, and then Q5 is
skipped.
Schema 2.15 distinguishes PostgreSQL evidence from DuckDB VSS evidence.
Compare Q5 results only within the same index backend and vector width.

### PostgreSQL limits

BenchBox skips Q5 above 2,000 dimensions, because a `pgvector` HNSW index
supports no more. The exact queries still run.

BenchBox refuses these runs before it generates data:

- More than 16,000 dimensions, the limit of the `pgvector` `vector` type.
- More than 2,000 dimensions when Q5 is the only query requested.
- `--table-format`, `--presort`, `--file-layout` or a file layout in a tuning
  file, because BenchBox cannot load vectors into PostgreSQL from Parquet.

## Scenario cookbook

Use Bash and `uv` with BenchBox 0.6.0. With the CLI installed in a virtual
environment, activate it and replace `uv run -- benchbox` with `benchbox`.
For the [worked examples](https://github.com/BenchBox-dev/BenchBox/blob/v0.6.0/examples/use_cases/vector_search.md)
and [neighbor check](https://github.com/BenchBox-dev/BenchBox/blob/v0.6.0/examples/use_cases/vector_search.py),
use the repository root at tag `v0.6.0`. The scripts are not CLI subcommands.

```bash
uv run -- python examples/use_cases/vector_search.py --dimensions 64
```

The script prints neighbor IDs from a separate run without timings. Rebuilding the
index can change the matches. Keep the same DuckDB version and user for
extension setup and the run. The five exact queries work without VSS.

### Can I run it locally?

Use a new output directory per experiment. This keeps an earlier database or
result from being mistaken for the current one. Keep this shell open for the
remaining recipes.

```bash
work=$(mktemp -d)
echo "$work"
vector_run() {
  local dir="$work/$1"
  BENCHBOX_OUTPUT_DIR="$dir" BENCHBOX_RESULTS_DIR="$dir/results" \
    uv run -- benchbox run --platform duckdb --benchmark vector_search \
    --mode sql --phases generate,load,power --scale "$2" \
    --benchmark-option dimensions="$3" --compression zstd:3 \
    --iterations 3 --seed 42 "${@:4}"
}
vector_run preview 0.01 64 --dry-run "$work/preview/sql"
vector_run small 0.01 64
```

The preview writes the schema and six query templates, not an index plan.
The second command generates data, loads DuckDB and measures the queries.
Keep the main JSON path printed at the end. A skipped Q5 means no ANN
measurement, not zero recall. The seed does not rotate the probe vectors.

### Is approximate search worth missing some neighbors?

With VSS installed, run `vector_run indexed 0.01 64`. Check the operator,
measurement count and recall in the JSON using the Python recipe below.
Compare Q1 and Q5 only within the same run, using the same probe and top ten.

In a check of the 0.6.0 wheel with DuckDB 2.0.1 and benchbox-datagen 0.4.5,
the small run searched 19,865 vectors. Q1 and Q5 took 1.156 and 0.726 ms
at p50 across three measurements each. The index returned nine of the ten
exact neighbors. A recall floor of 0.95 would rule it out for that probe,
despite the lower latency. Without VSS, Q5 was skipped and the result
contained no ANN metrics.

The following historical example predates volume-based sizing. Do not
compare timings across the two datasets.

A DuckDB 2.0.1 development run with benchbox-datagen 0.4.2, 10,000 vectors,
64 dimensions, Zstandard level 3 and three measurements per query gave:

| Query | Median (ms) | Interpretation |
| --- | ---: | --- |
| Q1 | 0.700 | Exact cosine top ten |
| Q2 | 0.625 | L2 on the same unit vectors |
| Q3 | 0.523 | One category |
| Q4 | 0.716 | Exact cosine top 100 |
| Q5 | 0.672 | HNSW, recall@10 of 0.80 |
| Q6 | 0.713 | Three categories, different probe and limit |

Q5 returned eight of the ten exact neighbors on average. Its serial rate was
1,495 queries/s. The median ratio was only about 1.04 (0.700 / 0.672).
Three observations do not establish a speed advantage or meaningful tail
latency. If the application needs at least 0.95 recall, this run misses the
target regardless of speed. Test more than one probe outside this workload
before applying the result to production.

### What if a RAG application restricts candidates by category?

Use `vector_run filtered 0.01 64` and compare Q1 with Q3. The latter selects
`category_01` before ranking. In the example the filtered median was lower,
but the sample is too small to attribute the difference confidently.
Q6 searches `category_01`, `category_02` and `category_03` with probe 2 and
returns up to 20 rows. It does not isolate the effect of widening the filter.
These are exact searches, not filtered HNSW, authorization tests or measures
of answer relevance.

### What does a wider embedding cost?

```bash
for width in 128 384 768 1536; do
  vector_run "width-$width" 0.01 "$width" || break
done
du -sh "$work"/width-*
```

Compare Q1 and Q2 within each run to isolate operator choice. Check
`tables.vectors.rows`: the four runs search 10,000, 3,297, 1,637 and 812
vectors respectively. A faster Q1 at a larger width may simply scan fewer
rows. This compares fixed scale, not the cost of width alone. The directory
sizes include databases and results. Record the backend and data identity
and use a fresh database for each width.

### At what size would an index pay for itself?

```bash
for sf in 0.01 0.02 0.05; do
  vector_run "scale-$sf" "$sf" 64 || break
done
```

For each size, compare Q1 and Q4 to see what returning 100 rather than ten
costs. For indexing, require acceptable Q5 recall first. Add `table_copy_ms` and
`index_build_ms` from `benchmark.vector_search` to get the setup cost. Divide it
by the median time Q5 saves over Q1, and round up. For example, a 200 ms setup
and a 0.5 ms saving break even after 400 lookups. If Q5 is no faster, the index
never pays for itself. That is common on small data, where an exact scan can
beat the index. Results before schema 2.15 do not record setup cost.

We measured this on DuckDB 2.0.1 with 128 dimensions and default index settings:

| Vectors | Q1 exact (ms) | Q5 indexed (ms) | Setup (s) | Break-even lookups | Mean recall@10 |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 10,000 | 1.12 | 0.73 | 0.34 | 866 | 0.60 |
| 50,000 | 4.42 | 1.01 | 2.50 | 734 | 0.31 |
| 100,000 | 8.54 | 1.16 | 6.74 | 909 | 0.21 |
| 1,000,000 | 37.34 | 1.61 | 122.07 | 3,451 | 0.05 |

Each value is the median of three runs, with 20 timed measurements per query in
each run. At 10,000 vectors the break-even point ranged from 745 to 1,270 lookups.

**These break-even points are not a reason to use the index as configured.** At
one million vectors it returned about one in twenty of the true neighbors, and
some probes found none. Speed is worth paying for only once recall meets your
target. The runs used BenchBox commit `01f512e2ca`, eight threads and an Apple
M4 with 16 GB of memory. Do not extend them to other sizes, engines or real
embeddings.

### How do I inspect the JSON in Python?

Save this as `inspect_vectors.py` and run it with the **main** JSON file,
not a plan or tuning sidecar. The example uses the standard library and
BenchBox's nearest-rank p50 convention. For 1 and 9 ms, p50 is 1 ms, not
the arithmetic median of 5 ms.

```python
import json
import sys
from pathlib import Path

bundle = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
benchmark = bundle["benchmark"]
print(bundle["platform"]["engine_version"], benchmark["data_generation_hash"])
print(bundle["tables"]["vectors"]["rows"], "vectors")
for number in range(1, 7):
    times = [
        row["ms"] for row in bundle["queries"]
        if str(row["id"]).removeprefix("Q") == str(number)
        and row.get("run_type") == "measurement" and row["status"] == "SUCCESS"
    ]
    if times:
        p50 = sorted(times)[(len(times) - 1) // 2]
        print(f"Q{number}: {len(times)} samples, p50 {p50:.3f} ms")
ann = benchmark.get("vector_search")
revisions = benchmark.get("query_revisions") or {}
revision = revisions.get("Q5", "")
if ann and revision.startswith("duckdb-hnsw") and ann["operator"] == "HNSW_INDEX_SCAN":
    print(revision, ann["operator"], ann["probe_id"], ann["measurements"])
    print(ann["recall_at_10"], ann["queries_per_second"], ann["latency_ms"])
    print(ann.get("recall_probes", 1), "probes scored; lowest recall", ann.get("min_recall_at_10"))
    print("setup ms:", ann.get("table_copy_ms"), ann.get("index_build_ms"))
else:
    print("No revision-stamped HNSW measurement")
```

```bash
uv run -- python inspect_vectors.py "$work"/small/results/vector_search_*.json
```

Use one result per directory. A successful Q5 row alone does not establish
index use: older releases timed an exact scan. Look for `HNSW_INDEX_SCAN`.

### Did a DuckDB upgrade cause a regression?

Run the quickstart twice with separate environments and matching VSS builds.
Set `baseline` and `candidate` to the two main JSON paths. Verify that only
the intended engine version changed: match BenchBox, hardware, thread count,
scale, width, data hash, phases, query revisions, warmups and sample counts.

```bash
uv run -- python inspect_vectors.py "$baseline"
uv run -- python inspect_vectors.py "$candidate"
uv run -- benchbox compare "$baseline" "$candidate" --fail-on-regression 10%
```

Exit 3 signals a timing or availability regression, 4 a refused comparison
(such as different timing methods), and 1 an error. A data hash mismatch
can produce a warning with exit 0. Do not use those deltas. Exit 0 does
not certify recall either. Check revisions **before**
running the comparison: BenchBox 0.6.0 can report a timing change for
numeric query ID `5` across the switch from exact to indexed search.
Discard that comparison. Require `duckdb-hnsw`, or the same tuned revision,
for Q5 in both `benchmark.query_revisions` mappings and verified measurements
on both sides before comparing ANN. A skipped search gives no quality delta.

For example, we compared DuckDB 1.5.5 and 2.0.1 on the same 10,000 vectors with
128 dimensions, using the setup described above:

| Query | 1.5.5 (ms) | 2.0.1 (ms) | Result |
| --- | ---: | ---: | --- |
| Q1 | 1.11 (1.07–1.14) | 1.15 (1.14–1.17) | Inconclusive |
| Q2 | 0.69 (0.66–0.71) | 0.96 (0.95–0.97) | Slower on 2.0.1 |
| Q3 | 0.47 (0.42–0.47) | 0.67 (0.66–0.69) | Slower on 2.0.1 |
| Q4 | 1.11 (1.07–1.13) | 1.17 (1.17–1.18) | About 5% slower on 2.0.1 |
| Q5 | 0.68 (0.51–0.69) | 0.82 (0.80–0.85) | Slower on 2.0.1 |
| Q6 | 0.68 (0.65–0.70) | 0.98 (0.94–0.99) | Slower on 2.0.1 |

Each cell is the median of three alternating runs, with the range in brackets.
Mean recall was 0.59 on 1.5.5 and 0.60 on 2.0.1, which is within the variation
between runs. The timing gate exited 3 for all three pairs and the recall check
exited 0. These differences are fractions of a millisecond on one small dataset
and one machine. They do not show that one version is slower in general.

At 1,000,000 vectors the result reversed. DuckDB 2.0.1 was faster on all five
exact queries:

| Query | 1.5.5 (ms) | 2.0.1 (ms) | Change on 2.0.1 |
| --- | ---: | ---: | ---: |
| Q1 | 46.95 (46.88–47.09) | 37.47 (37.20–38.62) | 20% faster |
| Q2 | 37.35 (37.03–38.28) | 31.33 (31.14–31.56) | 16% faster |
| Q3 | 31.52 (30.51–33.06) | 22.78 (22.54–23.33) | 28% faster |
| Q4 | 47.01 (46.85–47.15) | 35.18 (33.95–36.53) | 25% faster |
| Q6 | 35.37 (34.50–36.14) | 29.40 (28.56–30.13) | 17% faster |

Each cell is again the median of three runs, with the range in brackets and 20
timed measurements per query in each run. Q5 was not run, so this says nothing
about indexed search. The runs used BenchBox commit `88620e0ecc`, 128 dimensions,
ten threads and an Apple M4 with 16 GB of memory. The commit and thread count
differ from the smaller test, so compare versions within one table, not times
between the two. Each version loaded its own database file, so storage
differences are part of the result.

Choose a separate recall tolerance before running. With a maximum loss of
0.05, a drop from 0.80 to 0.75 is at the limit; 0.70 fails even if latency
improves. Repeat suspected changes with more measurements and inspect the plan.
Save the bundles you need, then remove only your new experiment directory.

## See Also

- [Tune the Vector Search Index](vector-search-tuning.md) - HNSW settings for Q5 on DuckDB and PostgreSQL
- [AI Primitives](ai-primitives.md) - SQL-based AI functions on cloud platforms
- [Read Primitives](read-primitives.md) - companion SQL operation coverage
