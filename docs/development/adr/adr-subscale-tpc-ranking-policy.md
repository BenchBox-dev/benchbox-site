# ADR: Rank Subscale TPC-H and TPC-DS Results as Unofficial

- Status: Accepted; amended 2026-11-22 (decisions 1 and 5 superseded, 2 to 4, 6 and 7 extended; see the amendment below)
- Date: 2026-10-16
- Constrains: `benchbox/core/results/subscale_policy.py`,
  `benchbox/core/results/builder.py` and `schema.py` (TPC metrics for
  subscale runs), `results-data/validate_corpus.py`, the Explorer pipeline
  (`_project/scripts/explorer_pipeline/models.py` and `transformer.py`), and
  the Explorer labels for subscale results.

## Context

TPC-H and TPC-DS define a minimum scale factor of 1. BenchBox runs below
SF 1 are recorded with `compliance_class: unofficial_subscale`. Until this
decision, three rules treated those runs inconsistently:

- New subscale runs stored `summary.tpc_metrics: {"suppressed": true}` and
  no Power@Size.
- `validate_corpus.py` and the Explorer excluded every subscale bundle from
  ranking with `unofficial_compliance`.
- Bundles written before compliance classes existed carry no class. They
  kept their Power@Size and stayed ranked, so 18 legacy SQL bundles at
  SF 0.01 and SF 0.1 were ranked while newer runs of the same engines were
  not.

Small scales are where most local runs and the seed corpus live, so the
exclusion left sub-SF1 TPC cohorts thin or empty. TPC-DS SF 0.1 published no
ranking at all.

## Decision

1. Subscale TPC-H and TPC-DS results stay ranked by Power@Size. One policy,
   keyed on `unofficial_subscale`, covers both benchmarks.
   `RANKING_EXCLUDED_COMPLIANCE_CLASSES` is `{"unofficial_nonstandard"}`;
   non-standard runs at SF 1 and above remain unranked.
2. New subscale runs record `summary.tpc_metrics.power_at_size` (and
   `throughput_at_size` when present) with the usual formula, plus
   `"unofficial": true, "reason": "compliance_class=unofficial_subscale"`.
   Non-standard runs keep `{"suppressed": true}`.
3. QphH@Size stays unavailable for subscale runs. `metrics_refusal_reason`,
   `benchbox submit` and `benchbox publish` still refuse them, so no
   official TPC metric can be produced from a subscale bundle.
4. A TPC-H or TPC-DS bundle below SF 1 is read as `unofficial_subscale`
   whatever class it records and however its benchmark id is spelled
   (`tpch`, `TPC-H`, `tpc_ds`), so a missing or incorrect class cannot avoid
   the label. This keeps the 18 legacy bundles, which record no class,
   ranked and labelled. Stored bundle bytes are not changed.
5. Derived and recorded Power@Size share one cohort ranking. A recorded
   subscale value is used only when it agrees within 5% with the value
   recomputed from the bundle's own final-iteration timings; otherwise the
   bundle has no primary metric and is not ranked. A recorded value that
   cannot be checked, because the final iteration is incomplete or lacks a
   usable timing, is not used either. Bundles at SF 1 and above keep their
   recorded values unchecked, as before. On the 25 published subscale
   bundles that store a value, every value can be checked and the largest
   difference is 1.4%.
6. Eleven TPC-H and three TPC-DS subscale bundles were written with
   suppressed metrics and no Power@Size. The read path derives Power@Size
   from their final measurement iteration: `SF × 3600 ÷ geomean(seconds)`,
   the same formula the result builder uses. The final iteration must cover
   every query (22 for TPC-H, 99 for TPC-DS), each with a passing status and
   a positive timing.
   The read model marks these values
   `power_score_source = "derived_from_timings"`, and the Explorer
   shows them as derived. Exported timings are rounded, so a derived value
   can differ slightly from what the run would have stored: about 0.1% or
   less on the legacy bundles that store both, with one Polars bundle at
   1.4%.
7. Every surface that shows a subscale result labels it
   "Subscale · Unofficial". Cohort headers add: "SF<1 is below TPC-H's
   minimum scale. Power@Size uses the TPC formula for comparison within this
   cohort only; not a TPC result." (TPC-DS wording is the same.) Charts title
   the score "Power@Size (subscale, unofficial)", and exports carry
   `compliance_class` with a caption.

## Fair use

TPC policy treats unaudited results as not comparable with published TPC
results, especially when they use TPC metric names at scales below the
minimum. The persistent Unofficial labels, the cohort disclaimer, QphH being
off and the refused official submit path reduce the risk that a subscale
Power@Size is read as a TPC result. They do not remove it: a screenshot or a
quoted number can lose its label.

## Consequences

- Sub-SF1 TPC-H and TPC-DS cohorts gain the newer duckdb, DataFusion and
  cloud-warehouse runs. TPC-DS SF 0.1 publishes a ranking for the first time.
- The Explorer read model moves to version 17 for the new
  `power_score_source` column on `results`, `benchmark_rankings` and the
  `result_detail_metrics` and `platform_index_rows` views.
- `validate_corpus.py` loads `subscale_policy.py` directly, so the corpus
  gate and the Explorer apply the same class derivation, exclusion set and
  Power@Size derivation.
- Seed-corpus staging inherits the change through `exclusion_reason`: new
  subscale bundles are staged instead of skipped.

## Alternatives rejected

| Alternative | Why rejected |
| --- | --- |
| Keep excluding subscale runs and de-rank the 18 legacy bundles | Removes most small-scale comparison from the Explorer, which is where most runs are. |
| Rank subscale runs on geomean latency instead of Power@Size | Breaks comparability with the legacy rows and with SF 1 and above, and still needs a label. |
| Rewrite the 14 suppressed bundles with a stored Power@Size | Changes signed, published bundle bytes; read-time derivation gives the same number and marks it as derived. |
| Rank non-standard runs too | Not requested; a non-standard scale at SF 1 or above is a different methodology, not a smaller one. |

## Amendment (2026-11-22): the class is derived from the facts in the result

Status of the decisions above after this amendment: decisions 1 and 5 are
superseded; decisions 2, 3, 4, 6 and 7 are extended. The text above is kept as
it was written on 2026-10-16.

One rule now derives a result's class, its ranking lanes, its score and its
plain-language labels from the facts in the result file: the phases that ran,
the throughput stream results, the scale factor and the benchmark. The
stored `benchmark.compliance_class` is information only and nothing decides
from it. [Benchmark Methodology](../../concepts/benchmark-methodology.md#ranking-and-labels)
gives the class table.

| Decision | Effect | What now applies |
| --- | --- | --- |
| 1 (subscale stays ranked; exclusion set `{"unofficial_nonstandard"}`) | Superseded | Subscale is the class `subscale`, with its own cohort and a Power@Size computed from timings. Whether a result is ranked follows from its derived class and lane: `nonstandard_scale` has no lane. No set of stored classes excludes anything. |
| 2 (writer records `power_at_size` and `unofficial`) | Extended | The writer still records the existing vocabulary, as information only. No reader decides from it or from `suppressed`. |
| 3 (QphH unavailable for subscale; submit and publish refuse subscale) | Extended | Subscale TPC-H and TPC-DS stay refused on the public path. Power-only, throughput-only, partial, full specification and non-standard-scale results are accepted there, as on the maintainer path, with no official metric. |
| 4 (a bundle below SF 1 is read as subscale whatever class it records) | Extended | Every class is derived from the facts in the file, not only the subscale class, with the same benchmark-id normalization. |
| 5 (recorded value used only within 5% of the recomputed value) | Superseded | The score is recomputed from timings for every lane. A recorded Power@Size is not an input. |
| 6 (derive Power@Size from timings for suppressed bundles) | Extended | Derivation from timings applies to every lane, not only to suppressed subscale bundles. |
| 7 (labels) | Extended | Every ranked TPC row carries "Derived from TPC-H, not an official TPC result" (or TPC-DS) and the class in plain words, such as "Power test only", "Throughput test only" or "Scale below the TPC minimum". The subscale label and cohort header stay. |

Ranked results at a standard scale:

- Power-only and throughput-only TPC-H and TPC-DS results are ranked in a labelled lane. A partial result with power and throughput but no refresh enters both the power-only and the throughput cohorts. Power and refresh without throughput is power-only, scored from query timings only.
- A result with no per-query row-count evidence stays ranked and is labelled "Row counts not checked".
- A run with fewer than three measured iterations stays ranked and is labelled "single iteration".
- TPC-H Skew, TPC-Havoc, Data Vault and TPC-DS OBT carry the same derived label.
- "Open local result" in the Explorer shows what the file records, marked "as recorded by the BenchBox version that wrote it, not checked".

The fair-use section above covers Power@Size at scales below the TPC minimum. It does not cover ranking at a standard scale, and this amendment does not conclude that it is permitted.

## References

- `benchbox/core/results/subscale_policy.py` (class derivation, exclusion
  set, Power@Size derivation)
- `benchbox/core/results/metrics.py` (`metrics_refusal_reason`)
- `benchbox/validation/bundle.py` (`CLI_REFUSED_COMPLIANCE_CLASSES`; the opt-in
  `trust_internal_source` exempts bundles whose manifest sidecar declares
  `result_source: internal`, and the submission CI never sets it)
- [Corpus validation-status admission policy](adr-corpus-validation-admission-policy.md)
- [Benchmark Methodology](../../concepts/benchmark-methodology.md), which states this decision for readers running benchmarks
