import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { fixtureSchemaVersions, resultSchemaVersionRange, resultSchemaVersionsFromContract, staleBundleMessage } from "../../../scripts/result-schema-versions.mjs";
import { SUPPORTED_RESULT_SCHEMA_VERSIONS } from "@/lib/localResult";
import { siteInputsPath } from "@/test/siteInputs";

describe("result schema versions derived from the core bundle", () => {
  it("lists every minor from 2.0 through the current one", () => {
    expect(resultSchemaVersionRange("2.0")).toEqual(["2.0"]);
    expect(resultSchemaVersionRange("2.4")).toEqual(["2.0", "2.1", "2.2", "2.3", "2.4"]);
    expect(resultSchemaVersionRange("2.10")).toHaveLength(11);
    expect(resultSchemaVersionRange("2.10").at(-1)).toBe("2.10");
  });

  it.each(["3.0", "2", "2.x", "2.01", "2.1.0", "", null, 2.1])("refuses the current version %j", (current) => {
    expect(() => resultSchemaVersionRange(current)).toThrow("is not a 2.x version");
  });

  it("accepts a result schema member that lists the same versions", () => {
    const schema = { properties: { result_schema_version: { enum: ["2.0", "2.1", "2.2"] } } };
    expect(resultSchemaVersionsFromContract({ result_schema_version: "2.2" }, schema)).toEqual(["2.0", "2.1", "2.2"]);
  });

  it("refuses a result schema member that disagrees with the declared current version", () => {
    const schema = { properties: { result_schema_version: { enum: ["2.0", "2.1"] } } };
    expect(() => resultSchemaVersionsFromContract({ result_schema_version: "2.2" }, schema)).toThrow(
      "declares result schema 2.2",
    );
  });

  it("is what local preview accepts for the fetched core bundle", () => {
    const docContracts = JSON.parse(readFileSync(siteInputsPath("doc-contracts.json"), "utf8"));
    const schemaPath = siteInputsPath("result-bundle.schema.json");
    const schema = existsSync(schemaPath) ? JSON.parse(readFileSync(schemaPath, "utf8")) : null;
    expect(resultSchemaVersionsFromContract(docContracts, schema)).toEqual([...SUPPORTED_RESULT_SCHEMA_VERSIONS]);
  });
});

describe("stale bundle detection for the preview fixtures", () => {
  it("picks result schema fixtures out of a directory listing", () => {
    expect(fixtureSchemaVersions(["result-schema-2.0.json", "result-schema-2.10.json", "notes.md", "result-schema-3.0.json"])).toEqual([
      "2.0",
      "2.10",
    ]);
  });

  it("names the core commit, the needed schema and the fix when the bundle lacks a fixture schema", () => {
    const message = staleBundleMessage(["2.0", "2.1", "2.2"], ["2.0", "2.2", "2.10", "2.4"], "abc123");
    expect(message).toContain("core commit abc123");
    expect(message).toContain("need 2.10");
    expect(message).toContain("npm run bundle:fetch");
  });

  it("accepts a bundle that lists every fixture schema", () => {
    expect(staleBundleMessage(["2.0", "2.1"], ["2.0", "2.1"], "abc123")).toBeNull();
  });
});
