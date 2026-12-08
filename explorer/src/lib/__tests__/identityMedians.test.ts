import { describe, expect, it, vi } from "vitest";
import { queryRows } from "@/db";
import { clearDuckdbQueryCachesForTests } from "@/lib/duckdbQueries";
import { compareVersions, groupIdentityMedians, loadIdentityMedians, withMedianStandings, type MedianMemberRow } from "@/lib/identityMedians";
import type { MetaLeaderboard } from "@/types";

vi.mock("@/db", () => ({ queryRows: vi.fn() }));

const COHORT = "tpch-sf1-power";

function memberRow(overrides: Partial<MedianMemberRow>): MedianMemberRow {
  return {
    cohort_key: "tpch/sf1/power",
    leaderboard_cohort_key: COHORT,
    benchmark: "tpch",
    scale_factor: 1,
    phase: "power",
    stream_count: null,
    primary_metric: "power_score",
    lane: "power_only",
    platform_id: "engine",
    variant_id: "engine",
    tuning_mode: "notuning",
    comparison_version: "1.1.0",
    version_is_release: true,
    run_count: 1,
    median_score: 100,
    spread: 0,
    is_leaderboard_version: true,
    rank: 1,
    total_in_cohort: 2,
    ranking_exclusion_reason: null,
    result_id: "run-1",
    short_id: "aaaa1111",
    run_date: "2026-11-01",
    platform: "Engine",
    variant_label: "Engine",
    is_ranking_eligible: true,
    run_exclusion_reason: null,
    run_score: 100,
    ...overrides,
  };
}

const SETTINGS = [
  { variant_id: "engine", variant_label: "Engine", score: { "1.0.0": 100, "1.1.0": 140 }, rank: 2 },
  { variant_id: "engine^streaming", variant_label: "Engine (streaming)", score: { "1.0.0": 90, "1.1.0": 160 }, rank: 1 },
  { variant_id: "engine^gpu", variant_label: "Engine (GPU)", score: { "1.0.0": 120, "1.1.0": 130 }, rank: 3 },
] as const;

function matrixRows(): MedianMemberRow[] {
  return SETTINGS.flatMap((setting) =>
    (["1.0.0", "1.1.0"] as const).flatMap((version) =>
      [1, 2].map((run) =>
        memberRow({
          variant_id: setting.variant_id,
          variant_label: setting.variant_label,
          comparison_version: version,
          is_leaderboard_version: version === "1.1.0",
          rank: version === "1.1.0" ? setting.rank : null,
          total_in_cohort: SETTINGS.length,
          ranking_exclusion_reason: version === "1.1.0" ? null : "not_leaderboard_version",
          run_count: 2,
          spread: 0.1,
          median_score: setting.score[version],
          result_id: `${setting.variant_id}-${version}-${run}`,
          run_date: "2026-11-01",
        }),
      ),
    ),
  );
}

function metaFor(variants: readonly { variant_id: string; variant_label: string }[]): MetaLeaderboard {
  return {
    generated_at: "",
    cohorts: [
      {
        key: COHORT,
        benchmark: "tpch",
        scale_factor: 1,
        phase: "power",
        stream_count: null,
        label: "TPC-H SF1",
        href: "/results/tpch/",
        platform_count: variants.length,
        cohort_ranked_count: variants.length * 4,
        cohort_ranking_exclusion_reason: null,
        primary_metric: "power_score",
        primary_order: "desc",
        platforms: [],
      },
    ],
    platforms: variants.map((variant) => ({
      platform_id: "engine",
      variant_id: variant.variant_id,
      variant_label: variant.variant_label,
      platform: "Engine",
      ranks: { [COHORT]: { rank: 1, total: 12, metric_value: 999 } },
      avg_rank: null,
      n_cohorts: 1,
    })),
  };
}

describe("groupIdentityMedians", () => {
  it("keeps one median row per engine setting and version with every run behind it", () => {
    const medians = groupIdentityMedians(matrixRows());

    expect(medians).toHaveLength(6);
    const newest = medians.find((median) => median.variant_id === "engine^streaming" && median.comparison_version === "1.1.0")!;
    expect(newest.run_count).toBe(2);
    expect(newest.spread).toBe(0.1);
    expect(newest.rank).toBe(1);
    expect(newest.total_in_cohort).toBe(3);
    expect(newest.runs.map((run) => run.result_id)).toEqual(["engine^streaming-1.1.0-1", "engine^streaming-1.1.0-2"]);
  });

  it("keeps a median row that has no member run", () => {
    const [median] = groupIdentityMedians([
      memberRow({ result_id: null, run_count: 0, median_score: null, rank: null, ranking_exclusion_reason: "no_median_score" }),
    ]);
    expect(median?.runs).toEqual([]);
    expect(median?.median_score).toBeNull();
    expect(median?.ranking_exclusion_reason).toBe("no_median_score");
  });

  it("keeps tuned and untuned member runs separate at the same version", () => {
    const medians = groupIdentityMedians([
      memberRow({ result_id: "plain", run_count: 1 }),
      memberRow({ result_id: "custom-a", tuning_mode: "custom", run_count: 2 }),
      memberRow({ result_id: "custom-b", tuning_mode: "custom", run_count: 2 }),
    ]);
    expect(medians.map(({ tuning_mode, runs }) => [tuning_mode, runs.map((run) => run.result_id)])).toEqual([
      ["notuning", ["plain"]],
      ["custom", ["custom-a", "custom-b"]],
    ]);
  });
});

describe("withMedianStandings", () => {
  it("gives each engine setting the rank and total the snapshot gives its newest released median", () => {
    const data = withMedianStandings(metaFor(SETTINGS), groupIdentityMedians(matrixRows()));
    const cells = data.platforms.map((platform) => ({
      variant: platform.variant_id,
      rank: platform.ranks[COHORT]?.rank,
      total: platform.ranks[COHORT]?.total,
      value: platform.ranks[COHORT]?.metric_value,
      version: platform.ranks[COHORT]?.median?.comparison_version,
      runs: platform.ranks[COHORT]?.median?.runs.length,
    }));

    expect(data.median_ranks).toBe(true);
    expect(cells).toEqual([
      { variant: "engine", rank: 2, total: 3, value: 140, version: "1.1.0", runs: 2 },
      { variant: "engine^streaming", rank: 1, total: 3, value: 160, version: "1.1.0", runs: 2 },
      { variant: "engine^gpu", rank: 3, total: 3, value: 130, version: "1.1.0", runs: 2 },
    ]);
  });

  it("prefers the ranked untuned median and falls back to a ranked tuned median", () => {
    const meta = metaFor([{ variant_id: "engine", variant_label: "Engine" }]);
    const tuned = memberRow({ tuning_mode: "tuned", result_id: "tuned", median_score: 200, rank: 1 });
    const untuned = memberRow({ result_id: "plain", median_score: 100, rank: 2 });
    const choose = (rows: MedianMemberRow[]) =>
      withMedianStandings(meta, groupIdentityMedians(rows)).platforms[0]?.ranks[COHORT]?.median?.runs[0]?.result_id;
    expect(choose([tuned, untuned])).toBe("plain");
    expect(choose([{ ...untuned, rank: null }, tuned])).toBe("tuned");
  });

  it("shows ranks exactly as given, including a shared rank", () => {
    const rows = [
      memberRow({ variant_id: "a", median_score: 300, rank: 1, total_in_cohort: 2, result_id: "a-1" }),
      memberRow({ variant_id: "b", median_score: 200, rank: 1, total_in_cohort: 2, result_id: "b-1" }),
    ];
    const data = withMedianStandings(
      metaFor([
        { variant_id: "a", variant_label: "A" },
        { variant_id: "b", variant_label: "B" },
      ]),
      groupIdentityMedians(rows),
    );

    expect(data.platforms.map((platform) => platform.ranks[COHORT]?.rank)).toEqual([1, 1]);
  });

  it("measures each ranked median against the median ranked first", () => {
    const data = withMedianStandings(metaFor(SETTINGS), groupIdentityMedians(matrixRows()));
    const speedups = data.platforms.map((platform) => platform.ranks[COHORT]?.speedup_vs_best);

    expect(speedups[1]).toBe(1);
    expect(speedups[0]).toBeCloseTo(140 / 160);
    expect(speedups[2]).toBeCloseTo(130 / 160);
  });

  it("keeps an unranked median with its reason and gives it no rank, not even a run's own rank", () => {
    const rows = [
      memberRow({ variant_id: "solo", rank: null, total_in_cohort: 1, ranking_exclusion_reason: "below_cohort_minimum" }),
    ];
    const data = withMedianStandings(metaFor([{ variant_id: "solo", variant_label: "Solo" }]), groupIdentityMedians(rows));
    const [platform] = data.platforms;

    expect(platform?.ranks).toEqual({});
    expect(platform?.medians?.[COHORT]).toMatchObject({ rank: null, total_in_cohort: 1, ranking_exclusion_reason: "below_cohort_minimum" });
  });

  it("drops the per-run rank of a setting that has no median", () => {
    const data = withMedianStandings(metaFor([{ variant_id: "other", variant_label: "Other" }]), groupIdentityMedians(matrixRows()));
    expect(data.platforms[0]?.ranks).toEqual({});
    expect(data.platforms[0]?.medians).toEqual({});
  });

  it("leaves out a median whose ranking is not on the leaderboard", () => {
    const rows = [memberRow({ leaderboard_cohort_key: null }), memberRow({ variant_id: "b", leaderboard_cohort_key: "ssb-sf1-power" })];
    const data = withMedianStandings(
      metaFor([
        { variant_id: "engine", variant_label: "Engine" },
        { variant_id: "b", variant_label: "B" },
      ]),
      groupIdentityMedians(rows),
    );

    expect(data.platforms.map((platform) => platform.medians)).toEqual([{}, {}]);
  });
});

describe("loadIdentityMedians", () => {
  it("loads the producer's historical and native median members independently", async () => {
    clearDuckdbQueryCachesForTests();
    const layout = `native-parquet-${"b".repeat(64)}`;
    const mocked = vi.mocked(queryRows);
    mocked.mockReset()
      .mockResolvedValueOnce([{ read_model_version: 24 }])
      .mockResolvedValueOnce([memberRow({ result_id: "historical" })])
      .mockResolvedValueOnce([memberRow({
        cohort_key: `tpch/sf1/power/${layout}`,
        leaderboard_cohort_key: `tpch-sf1-power-${layout}`,
        data_layout: layout,
        result_id: "native",
        rank: null,
        ranking_exclusion_reason: "below_cohort_minimum",
      })]);

    const historical = await loadIdentityMedians();
    const native = await loadIdentityMedians(layout);
    expect(historical?.map((median) => median.runs[0]?.result_id)).toEqual(["historical"]);
    expect(native).toMatchObject([{
      data_layout: layout,
      rank: null,
      ranking_exclusion_reason: "below_cohort_minimum",
      runs: [{ result_id: "native" }],
    }]);
    expect(mocked.mock.calls[1]![0]).toContain("WHERE br.data_layout IS NULL");
    expect(mocked.mock.calls[2]).toEqual([expect.stringContaining("WHERE br.data_layout = ?"), [layout]]);
  });
});

describe("compareVersions", () => {
  it("orders numeric parts as numbers and puts an unrecorded version last", () => {
    const versions = ["1.10.0", "version not recorded", "1.9.2", "1.6.0.dev365", "1.6.0", "54.0.0"];
    expect([...versions].sort(compareVersions)).toEqual([
      "1.6.0",
      "1.6.0.dev365",
      "1.9.2",
      "1.10.0",
      "54.0.0",
      "version not recorded",
    ]);
  });
});
