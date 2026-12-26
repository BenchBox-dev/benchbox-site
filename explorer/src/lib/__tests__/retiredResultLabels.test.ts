import { describe, expect, it } from "vitest";

import { formatTimingExclusion } from "../displayEligibility";

describe("retired TPC-DI results", () => {
  it.each(["retired_table_publication", "retired_xml_reader"])("explains %s without showing the code", (reason) => {
    const label = formatTimingExclusion(reason);

    expect(label).toContain("not ranked against current results");
    expect(label.toLowerCase()).not.toContain("retired");
  });
});
