# Outline: How fast are Polars 2.0 and 2.1? Four benchmarks against 1.44

**Reader:** someone running Polars 1.x who wants to know what is different in
2.x and what the measurements show for their starting point. They are not a
benchmark author.

**Post type:** BenchBox in Action. State what changed (sourced) and what we
measured (with conditions), then say what the measurements show for each
starting point, each with a number or a named condition. The post gives no
advice on whether to upgrade: Polars 2.2.0 exists, was not measured, and a
follow-up post will cover it. Say plainly that 2.2.0 was not measured.

**Target length:** about 1,400 words of prose. Four tables at most.

**Not in this post:** how our runner's memory rules worked. That is
`building-benchbox/outlines/23-memory-checks-that-measured-the-wrong-thing.md`.

## Writing rules for this post

- **Reader first.** Lead each section with what the reader gets or must do.
  No narration of our process: how many times we ran, which run was on which
  day, why a result is or is not "qualified".
- **Short versions.** Write 1.44, 2.0 and 2.1. Give the full versions
  (1.44.2, 2.0.0, 2.1.0) once, in Test setup. Write "2.x" where both agree.
- **State each finding once in the body.** The TL;DR and Conclusions get one
  line each.
- **Short sentences.** One point per sentence. No semicolons joining clauses.
- **Plain words.** Not "matrix", "cell", "qualified", "rounds", "candidate
  mover", "pinned", "resident memory", "out-of-core", "SF10". Say "runs",
  "peak memory", "scale factor 10". "Spills to disk" is allowed once the
  disk section has introduced it. Define swap once.
- **No "lazy queries".** Explain eager code and `collect()` queries once, in
  the introduction, with an example of each. After that write "`collect()`
  queries". Explain "engine" in the same place. Keep these terms out of the
  title, pull quote and TL;DR, which come before the explanation.
- **Say why before what.** We tested because we wanted to know how 2.x
  performs and what the upgrade takes. Do not present the test as a side
  effect of something BenchBox does.
- **Do not understate BenchBox.** Write "the four benchmarks we used" and
  "the 181 queries we tested". BenchBox runs more benchmarks on Polars than
  these four.
- **One word per thing.** "Benchmark", not "suite". "Fails with an error",
  not "raises". "Stacks", not "unions". Label each table column with the
  engine it used.
- **Headings** name the section's point. None begins with "What". None is in
  the first person (`STYLE_GUIDE.md`, Headings).
- **No open questions that a search or a small test could answer.** Find the
  answer and cite it, or leave the topic out.
- **One bound per claim**, beside the number or in Limits, not both.
- No em-dashes or en-dashes. Say "took N% less time" and give the speedup
  factor once.

## Evidence sources

- `research/polars-2-1-query-4-2026-11-21.md` (R27-R31: the one query behind
  the 2.1 TPC-DS result, and the upstream Polars reports).
- `research/polars-2-version-matrix-runs-2026-12-06.md` (R32-R34: every timing
  and memory figure, from the published runs, with their result ids).
- `research/polars-2-upgrade-reader-2026-11-20.md` (R20-R23: migration guide,
  the BenchBox port, query counts).
- Earlier notes (R1-R19, R24-R26) for Polars sources and the superseded,
  unpublished runs.
- Core `_project/analysis/polars-version-matrix/` at commit `021d737b4a`
  (the December analysis; the post links this commit, not the November one).

## Title and frontmatter

- Title: "How fast are Polars 2.0 and 2.1? Four benchmarks against 1.44"
  (60 chars). No upgrade question. The range, 1.9x to 2.1x, must appear in
  the first section that gives results.
- Pull quote: with default settings, 2.0 and 2.1 took about half the time of
  1.44 on SSB and ClickBench, mostly from the new default engine.
- tags: polars, dataframe, versions, tpc-h, tpc-ds, ssb, clickbench,
  benchmarking.

## Sections

1. **Introduction.** Release dates; the "boring experience" quote; the engine
   default in three sentences; scope in one sentence.
2. **Findings by starting point.** Five bullets by starting point, each with
   a number or condition, and one line saying the results cover 1.44.2, 2.0.0
   and 2.1.0 only.
3. **Breaking changes in 2.0.** Streaming default; row order with the guide's
   warning and a `maintain_order` example; conversions that now fail;
   removed APIs; how to keep the in-memory engine.
4. **Memory is no longer a hard limit.** Its own section, because
   it is the change that matters most for scheduled pipelines. On by default
   at 80% of available memory, up to 64 GB of disk (2.0.0 release notes).
   Covers sorting in 2.0, `group_by` and window functions in 2.1; joins are
   released in 2.2.0, which we did not measure (Polars #30679). Our evidence: the 12-million-row
   sort under a 200 MB limit (R11) and TPC-DS on 2.1. Two cautions: the
   threshold is not a hard limit, and the disk files need room. Report what
   Polars states and what we measured; do not predict fewer failures.
5. **Benchmark updates required.** The three fixes; no query changed;
   every benchmark passed the DuckDB check.
6. **Speed by starting point.** One table of medians: 1.44 default, 1.44
   streaming, 2.0 default, 2.1 default. Then three short paragraphs: default
   settings (48% to 52% on SSB and ClickBench), already on streaming (12% to
   26%), staying in memory (no gain). Then the Results Explorer version charts
   for SSB, ClickBench and TPC-H. Each chart paragraph carries
   `<!-- recapture from deployed Explorer -->` until the charts are recaptured
   from the deployed Explorer. Say which charts use geometric mean query time
   (SSB, ClickBench) and which the power score (TPC-H), that the table uses
   totals, and which chart points are two-run medians (SSB 1.35.2 default,
   SSB 2.0.0 in-memory, TPC-H 1.44.2 default). TPC-DS has no chart.
7. **Memory on a 16 GiB machine.** Peak memory in one sentence with one
   example. A five-row TPC-DS table and the run counts (4 of 39 finished, 27
   past a resource limit, 4 failed, 4 stopped outside the runner). Subsection
   "Query 4 needs far more memory on 2.1": 2.1 against 2.0 on TPC-DS memory,
   query 4's shape, the run on its own, the rewritten group-by, the two
   upstream reports and the 2.2.0 changes we did not measure.
8. **Row order: our benchmarks do not show it.** Why benchmarks say little; a
   check the reader can run on their own code.
9. **Test setup.** Five lines and links to the findings, methodology and
   the three analysis JSON files at commit `021d737b4a`.
10. **Limits.** The memory limit, the scope, the two-run medians, 2.2.0 not
    measured, query 4 run once, and the Polars team's 5x expectation.
11. **Repeat a measurement.** One command.
12. **Conclusions.** Three short paragraphs by starting point. State that
    2.2.0 was not measured and a follow-up will cover it.

## Before publishing

1. Polars 2.2.0 (2026-11-24) exists and is not measured. Check for any later
   release and keep the "not measured" wording accurate until the follow-up
   post covers it.
2. Check the state of Polars issues #30608 and #30981.
3. Re-check the reproduce command against the pinned BenchBox release.
4. Recapture the three charts from the deployed Explorer, remove the
   recapture comments, and restore "published" in the research note with the
   result ids.
