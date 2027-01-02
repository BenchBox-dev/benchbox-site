import { describe, expect, it } from "vitest";

import { openingDefinition } from "@/lib/openingDefinition";

function opens(...newestFirst: [string, number][]): string | undefined {
  return openingDefinition(
    newestFirst.map(([definition]) => definition),
    new Map(
      newestFirst.map(([definition, count]) => [
        definition,
        new Set(Array.from({ length: count }, (_, index) => `platform-${index}`)),
      ]),
    ),
  );
}

describe("openingDefinition", () => {
  it.each([
    ["one platform is never enough for a newer group", [["new", 1], ["old", 3]], "old"],
    ["half as many platforms as the largest group is enough", [["new", 3], ["old", 6]], "new"],
    ["fewer than half is not", [["new", 2], ["old", 5]], "old"],
    ["the largest group counts, not the one just before", [["new", 2], ["middle", 1], ["old", 14]], "old"],
    ["the newest group wins among groups of one platform", [["new", 1], ["old", 1]], "new"],
  ] as [string, [string, number][], string][])("%s", (_, groups, expected) => {
    expect(opens(...groups)).toBe(expected);
  });

  it("opens nothing when there are no groups", () => {
    expect(opens()).toBeUndefined();
  });
});
