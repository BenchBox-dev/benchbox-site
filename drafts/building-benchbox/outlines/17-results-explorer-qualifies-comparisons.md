# Companion Outline: How the Results Explorer qualifies comparisons (Post #17)

**Maintained draft:** [`../drafts/17-results-explorer-qualifies-comparisons.md`](../drafts/17-results-explorer-qualifies-comparisons.md)
**Status:** Held pending Joe's review and publication date authorization.
**Screenshots:** `../images/compare_{mixed_mode_guardrails,mixed_mode_receipt,scale_mismatch}.png` (live 2x captures of `48148fd6,4f21aafa` and `ae5b321a,aab3af23`).

**Thesis and evidence boundary:**

- Separating admission, display, comparison, and ranking keeps imperfect and historical runs inspectable without distorting leaderboards.
- Keep Explorer rules synced with `explorer/src/lib/compareSummary.ts`, `compareCohort.ts`, and `displayEligibility.ts`: the Explorer picks a leader from rank-eligible runs only and suppresses winner claims when no run qualifies for ranking, when severe cohort mismatches occur, or when shared valid query evidence is insufficient (< 2 shared valid queries or any run below 50% of union query IDs); metadata absent from every run prints `Not recorded` without warning, while metadata missing from only some runs can warn; the picker locks more fields than a direct Compare URL's severe-mismatch check.
- Snapshot counts (654 admitted / 654 displayable / 652 comparable / 423 rankable) are dated December 25, 2026; re-verify or keep the date explicit on publication.
