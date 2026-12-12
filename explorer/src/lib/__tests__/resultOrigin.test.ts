import { describe, expect, it } from "vitest";
import { ORIGIN_NOT_RECORDED, originLabel } from "@/lib/resultOrigin";

describe("originLabel", () => {
  it.each([
    [undefined, "maintainer-run", "Origin not recorded"],
    [null, "community-submission", "Origin not recorded"],
    ["not_recorded", "vendor-supplied", "Origin not recorded"],
    ["ci", "maintainer-run", "Produced by CI"],
    ["ci", "community-submission", "Produced by CI"],
    ["manual", "community-submission", "Community submission"],
    ["manual", "vendor-supplied", "Vendor submission"],
    ["manual", "maintainer-run", "Submitted by maintainer"],
  ])("maps producer %s with trust label %s to %s", (producer, trustLabel, expected) => {
    expect(originLabel(producer, trustLabel)).toBe(expected);
  });

  it("does not guess an origin for a manual result whose source is unrecognised", () => {
    expect(originLabel("manual", "something-else")).toBe(ORIGIN_NOT_RECORDED);
    expect(originLabel("manual", null)).toBe(ORIGIN_NOT_RECORDED);
  });

  it("treats an unrecognised producer as not recorded", () => {
    expect(originLabel("robot", "maintainer-run")).toBe(ORIGIN_NOT_RECORDED);
  });
});
