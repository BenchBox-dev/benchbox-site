# Post outline: LIMIT is not sampling: what you save and what you lose

- **Series:** `benchbox-in-action`, post 11 (`drafts/benchbox-in-action/drafts/11-limit-is-not-sampling.md`)
- **Audience:** analysts and data engineers who write SQL against large tables. Assume they know `LIMIT`, not sampling theory.
- **Type:** `technical-challenge`
- **Target length:** about 1,000 words of prose. Reference material belongs in `docs/benchmarks/sampling.md`.
- **Release gate:** `requires_release: 0.6.1`. The post stays on `next` until a release contains core PRs #5152 and #5241 and Joe sets the publication date.
- **Publish-time link checklist:** Draft 11 and Draft 12 refer to each other by title without draft-filename links. When promoting both posts to `blog/YYYY-MM-DD-*.md`, replace the companion-post title reference with the published dated link to Post 12 (or omit the link if Post 11 publishes first).
- **Thesis:** Returning fewer rows, reading less data, paying less and getting typical rows are four different outcomes. `LIMIT` promises only the first.

## Section plan

1. **Opening:** lead with the finding that `LIMIT 100` missed half of a date-sorted table. The hero chart (`sampling_share_by_method`) plots every measured sample against the true value.
2. **What `LIMIT` does:** it returns whichever rows come first, and on BigQuery it may not lower the bill.
3. **Three ways to sample:** row sampling, block sampling and random ordering, each defined in plain words, with one table against the four outcomes.
4. **What we measured:** average-price error in three DuckDB runs. `LIMIT` looked fine by luck, and block samples varied in size.
5. **The same rows in a different order:** share of `N` rows before and after sorting by ship date.
6. **Which one to use:** match the goal to a method.
7. **Try it:** one command, then links to the guide.
8. **How we tested:** environment, sample counts and what we didn't test.

## Left to the guide

All nine queries, platform support, syntax differences, report fields, cache and timing rules, the sorted-table SQL and the BigQuery cost limits.

## Evidence sources

- `drafts/benchbox-in-action/research/sampling-methods-comparison-2026-12-21.md`
- `docs/benchmarks/sampling.md`
- `docs/benchmarks/read-primitives.md`
- `BenchBox-dev/BenchBox#5152` (`c4f185a9fd32237029ffdb6386dd9349d588acf9`)
