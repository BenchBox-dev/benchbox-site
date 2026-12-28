# Companion Outline: Three memory checks that measured the wrong thing (Post #23)

**Maintained draft:** [`../drafts/23-memory-checks-that-measured-the-wrong-thing.md`](../drafts/23-memory-checks-that-measured-the-wrong-thing.md)
**Verification notes:** [`../../platform-deep-dives/research/polars-2-version-matrix-reverification-2026-11-12.md`](../../platform-deep-dives/research/polars-2-version-matrix-reverification-2026-11-12.md)
**Publication dependency:** Publish after the held Polars 2.x upgrade study (PR #340) so cross-links resolve.

**Thesis and evidence boundary:**

- Three resource checks in our 16 GiB Mac six-release Polars matrix runner (`1.31.0`, `1.35.2`, `1.40.1`, `1.44.2`, `2.0.0`, `2.1.0`; run 1 predated `2.1.0`; 432 total executions across 3 full matrix runs; examples focus on `1.44.2`, `2.0.0`, and `2.1.0`) returned plausible numbers that measured the wrong thing: macOS RSS excluded swapped pages, `vm_stat` counted whole-host swap (requiring a 74-minute quiet-host rerun to isolate default/streaming 2.1.0), and the spill monitor watched `POLARS_TEMP_DIR` instead of `{TMPDIR}/polars-{USER}/spill` (macOS path in `crates/polars-config/src/spill_path.rs`).
- Describe the 20 ms live polling spill check accurately (12M rows, 2 int + 1 str cols, 2 sort keys, 4 threads, `POLARS_OOC_MEMORY_BUDGET_MB=200`); never substitute a post-exit `du` command since spill files vanish when the query exits.
- Keep `PR #4204` (spill path) and `PR #4668` (`tree_footprint_bytes` 11 GiB abort cap) accurately separated from open gaps (per-process macOS swap attribution, slower host swap/pressure cadence, continuous host-quiet monitoring).
