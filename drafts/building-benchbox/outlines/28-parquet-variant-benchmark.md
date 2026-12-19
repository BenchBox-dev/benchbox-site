# Post outline: Building BenchBox, a Parquet VARIANT benchmark built on Ramona C. Truta's study

**Series**: Building BenchBox | **Post #28**
**Type**: architecture-design
**Target length**: 1,500-2,000 words
**Requires release**: 0.6.1 (held until v0.6.1 with SF 1+ measurements; core benchmark #5073 and site guide #384 merged for experimental preview in 0.6.0)

---

## Thesis

> Ramona C. Truta's study showed that Parquet VARIANT results depend on layout, codec, row-group size, storage mode and reader, and that a fair comparison needs the same bytes and the same answers. BenchBox's experimental `semi_structured` benchmark turns that method into one repeatable run: it checks every answer against an oracle, records the layout that was actually written, and scores only complete runs.

## Audience

Data engineers who store event data as JSON text, typed columns or Parquet VARIANT and want to measure the choice on their own engine. BenchBox users curious about the new benchmark. Maintainers of VARIANT readers.

## Sources (all checked)

- Truta, "Measuring Parquet Variant Across DataFusion and DuckDB" (published 2026-12-10), <https://ramonactruta.substack.com/p/measuring-parquet-variant-across>
- sqlbenchdag, <https://github.com/rctruta/sql-benchmarks-dagster> (Apache-2.0)
- datafusion-variant, <https://github.com/datafusion-contrib/datafusion-variant> (Apache-2.0)
- Core README section "Semi-structured data (experimental)", `changelog.d/feat-semi-structured.json`, PR #5073 body
- Site page `docs/benchmarks/semi-structured.md` (site PR #384), example scripts `duckdb_semi_structured.py` and `duckdb_semi_structured_layouts.py` (core PR #5105)
- SQLGlot fork change, BenchBox-dev/benchbox-sqlglot#246

## Guardrails

- Credit Truta, sqlbenchdag and datafusion-variant early and accurately. She did not review or endorse this work, and the post says so.
- Keep the current design draft withheld (`hold:` + `requires_release: 0.6.1`) until SF 1+ measurements exist. Never publish SF 0.01 smoke runs as performance rankings.
- Distinguish the 20 canonical VARIANT queries from layout-applicable subsets (typed struct layouts exclude VARIANT-only dynamic-key queries), and distinguish the normal DataFusion 55.0.0 adapter from the optional DataFusion 56.0.0 VARIANT binding.
- Every command and snippet is copied from the README, the site page or the example scripts.
- No new numbers from Truta's study beyond what the post needs to describe her setup (1,000,000 Bluesky events, six experiments).

## Sections

### 1. The inspiration: a study that held the bytes constant (about 350 words)

- Truta pointed her sqlbenchdag harness at 1,000,000 Bluesky events and ran six experiments on single-node engines: DataFusion through datafusion-variant, and DuckDB 1.5 and 2.0.
- What she varied: shredding depth, codec, row-group size, write cost, external Parquet versus DuckDB's native storage.
- What she held fixed: identical bytes, identical timing boundary, identical thread budget, identical answers, and a check that the writer did not handicap either reader.
- Why it matters: her results contradicted first-principles expectations, and the findings depend on whether a reader pushes field access into Parquet subcolumns. A VARIANT number without its layout and its reader is hard to interpret.
- Say plainly: Spark was outside her scope; the events and queries in BenchBox are ours; she has not reviewed this work.

### 2. What BenchBox added, and why (about 550 words)

Lead with the gap: a study is a result, a benchmark is a method others can rerun. Each addition answers one way a VARIANT comparison goes wrong.

| Addition | The failure it prevents |
| --- | --- |
| Oracle-checked answers (SS01-SS20) | An engine returns fast and wrong, or two engines disagree and nobody knows which is right |
| Recorded physical layout | A "shredded" run that was not shredded, or a native import that did not keep the shredding |
| Fixed-mix score, complete runs only | A total that hides skipped or failed queries |
| External versus native import | Reading only the scan cost, or only the post-ingest cost, with no payback point |
| Three readers on the same files | Engine comparisons on different bytes |
| Write suite | Reading cost reported without the cost of getting data into the layout |
| Paired queries (SS09/SS10, SS08/SS17, SS19/SS20) | A layout effect confused with an optimizer effect |

- Mention the synthetic event generator and that the envelope keys mirror the Bluesky events she measured.
- Mention document-platform SQL generated through the SQLGlot fork's native document rewrite (fork PR #246), reserved for the limits section as generated only.

### 3. How it works in two commands (about 450 words)

- One CLI command (README, verbatim): DuckDB, `semi_structured`, scale 0.01, `layout=envelope`, external table mode, seed 42.
- Where the result goes: the `benchmark.semi_structured` block (files, writer, physical paths, storage mode, threads, validation, setup costs).
- Layout comparison: baseline `envelope`, candidate `unshredded`, same seed, `--force datagen`; then `build_comparison_report` (site walkthrough snippet, verbatim). What `changed_axis`, `per_query` and `fixed_mix` mean; a ratio above 1 means the candidate took less time; the report refuses runs that differ in more than one axis.
- Mention `--table-mode native` and the `native_ingest_break_even` field; `read_external("spark")` and `read_external("datafusion")` in one short paragraph, no code beyond a one-line reference.
- Name what to measure (no numbers): SS09 against SS10 for shredding, SS08 against SS17 for projection versus reconstruction, native payback.

### 4. Where it stops (about 300 words)

- Experimental: queries, options and result fields can change between releases.
- Synthetic events only; Bluesky data is postponed.
- DataFusion cannot read the mixed layout (`ValueError` naming the gap); Spark validates all 20 queries on all four layouts; DataFusion validates all 20 on unshredded, envelope and deep.
- DuckDB 1.5 cannot write `unshredded` or `mixed` or run the write suite.
- Document-platform SQL for eight platforms is generated, not run on those platforms; four of the eight are document comparisons, not Parquet VARIANT readers.
- Smoke runs at scale 0.01 are not speed rankings.

### 5. What is next (about 150 words)

- Run at scale 1 and larger on real hardware, with the seed, threads, cache policy and repetitions fixed; publish through the Results Explorer once the benchmark ships.
- Bluesky (JSONBench) profile.
- Execute the document SQL on provisioned test connections.
- A DataFusion path for the mixed layout when the binding can combine VARIANT columns with different shredding.
- Invite issues and reproductions, and point readers to Truta's capsules for measured numbers.

## Front matter

`requires_release: 0.6.1`, `hold: "Publication withheld until v0.6.1 with SF 1+ measurements"`, `series: building-benchbox`, `post_number: 28`, `type: architecture-design`, `date: [TODO: set on publication]` (same convention as post 23).

## Release acceptance criteria before lifting the v0.6.1 hold

- Capture complete, validated SF 1+ runs on real hardware (recording hardware, engine versions, seed, threads, cache policy, layout evidence, and complete vs incomplete query coverage) on DuckDB 2.x and optional Spark 4 / DataFusion 56.0.0 `read_external()` readers.
- Rewrite the draft around those measured findings and limitations before removing `hold:` and promoting to `blog/`.
- Facts verified: 2026-12-19 against `BenchBox` v0.6.0 (`semi_structured` module), site guide `docs/benchmarks/semi-structured.md`, and Truta's post.
