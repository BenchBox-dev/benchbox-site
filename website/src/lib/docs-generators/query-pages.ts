import type { BenchmarkRecord, QueriesData, QueryRecord } from "./docs-data.ts";

const LICENSE = "<!-- Copyright 2026 Joe Harris / BenchBox Project. Licensed under the MIT License. -->";
const TO_BENCHMARKS = "../../";
const TO_REPO = "../../../../";

const DATAFRAME_FAMILIES: Record<string, string> = {
  expression: "Expression family (Polars, PySpark, DataFusion)",
  pandas: "Pandas family",
};

function fence(code: string, lang: string): string {
  let ticks = "```";
  while (code.includes(ticks)) ticks += "`";
  return `${ticks}${lang}\n${code}\n${ticks}`;
}

const YAML_PLAIN = /^[a-z][a-z0-9_-]*$/;
const YAML_RESERVED = /^(true|false|null|yes|no|on|off|y|n)$/;

function frontMatter(...tags: string[]): string[] {
  const items = tags.map((tag) => (YAML_PLAIN.test(tag) && !YAML_RESERVED.test(tag) ? tag : JSON.stringify(tag)));
  return ["---", `tags: [${items.join(", ")}]`, "---", ""];
}

function normalize(body: string): string {
  const stripped = body
    .split("\n")
    .map((line) => line.replace(/\s+$/u, ""))
    .join("\n")
    .replace(/\s+$/u, "");
  return `${stripped}\n`;
}

function pythonString(value: string): string {
  if (value.includes("'") && !value.includes('"')) return `"${value}"`;
  return `'${value.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`;
}

function formatScale(value: number): string {
  return Number.isInteger(value) ? `${value}.0` : String(value);
}

function escapeCell(value: string): string {
  return value.replace(/\|/g, "\\|");
}

function catalogTable(queries: QueryRecord[]): string[] {
  const rows = ["| Query | Name |", "|---|---|"];
  for (const query of queries) {
    rows.push(`| [${query.label}](${query.slug}.md) | ${escapeCell(query.display_name ?? "")} |`);
  }
  return rows;
}

function sqlSection(query: QueryRecord, vectorSearch: boolean): string[] {
  if (query.sql === null) return ["_This query could not be rendered as standalone SQL._", ""];
  const label = query.reference_dialect_label ?? query.sql.dialect;
  let note =
    query.sql.dialect === "default"
      ? "Rendered in the benchmark's native SQL with default parameters (no dialect translation available)."
      : `Rendered for **${label}** with default parameters.`;
  if (vectorSearch && query.sql.dialect === "datafusion") {
    note += " This rendering is for reference only and is not executable on DataFusion. Use the DuckDB recipe below.";
  }
  if (query.sql.is_template) note += " Parameter placeholders are shown literally.";
  return [note, "", fence(query.sql.pretty_sql, "sql"), ""];
}

function dataframeSection(query: QueryRecord): string[] {
  if (query.dataframe === null) return ["_No DataFrame implementation is registered for this query._", ""];
  const family = DATAFRAME_FAMILIES[query.dataframe.family] ?? query.dataframe.family;
  return [`${family}, default parameters.`, "", fence(query.dataframe.source, "python"), ""];
}

function recipes(queries: QueriesData, benchmark: BenchmarkRecord, query: QueryRecord): string[] {
  const scale = formatScale(benchmark.default_scale);
  const lines: string[] = [];
  let recipe =
    `${benchmark.recipe.import_line}\n\n` +
    `bench = ${benchmark.recipe.class_name}(scale_factor=${scale})            # your scale factor\n`;
  if (benchmark.id === "vector_search") {
    recipe += `print(bench.get_query(${query.native_key_repr}))`;
  } else if (benchmark.supports_dialect_translation) {
    recipe +=
      `queries = bench.get_queries(dialect="${queries.reference_dialect}")   # your platform's dialect; drop dialect= for native SQL\n` +
      `print(queries[${query.native_key_repr}])`;
  } else {
    recipe += `print(bench.get_queries()[${query.native_key_repr}])`;
  }
  lines.push(fence(recipe, "python"), "");
  if (benchmark.seed_driven && /^[0-9]+$/.test(query.id)) {
    lines.push(
      "Parameter substitution for this benchmark is seed-driven; pass a `seed` for a specific stream's parameters:",
      "",
      fence(
        `print(bench.get_query(${query.id}, scale_factor=${scale}, seed=42, dialect="${queries.reference_dialect}"))`,
        "python",
      ),
      "",
    );
  }
  if (query.dataframe !== null) {
    lines.push(
      "For the DataFrame form:",
      "",
      fence(
        "from benchbox.core.query_catalog import get_dataframe_render\n\n" +
          `print(get_dataframe_render(${pythonString(benchmark.id)}, ${pythonString(query.id)}, family="expression").source)` +
          '  # or family="pandas"',
        "python",
      ),
      "",
    );
  }
  return lines;
}

function queryPage(queries: QueriesData, benchmark: BenchmarkRecord, query: QueryRecord): string {
  const lines = [
    ...frontMatter("reference", "query-template", benchmark.id),
    LICENSE,
    "",
    `# ${query.heading}`,
    "",
    `> [${benchmark.display_name}](${TO_BENCHMARKS}${benchmark.overview_slug}.md) benchmark · [all ${benchmark.display_name} queries](index.md)`,
    "",
  ];
  if (query.description) lines.push(query.description, "");
  if (query.answer_set_note) lines.push(query.answer_set_note, "");
  if (query.subscale_note) lines.push(query.subscale_note, "");
  const vectorSearch = benchmark.id === "vector_search";
  lines.push("## Representative SQL", "", ...sqlSection(query, vectorSearch));
  lines.push("## Representative DataFrame", "", ...dataframeSection(query));
  lines.push("## Get the exact query for your run", "");
  lines.push(
    vectorSearch
      ? "Get the native DuckDB SQL for this query:"
      : "The blocks above are representative. To get the precise statement a specific platform runs at a specific scale, substitute your own values:",
    "",
  );
  lines.push(...recipes(queries, benchmark, query));
  if (query.source_path) lines.push("## Source", "", `Query text: [\`${query.source_path}\`](${TO_REPO}${query.source_path})`, "");
  return normalize(lines.join("\n"));
}

function benchmarkIndex(queries: QueriesData, benchmark: BenchmarkRecord): string {
  const header = [
    ...frontMatter("reference", "query-template", benchmark.id),
    LICENSE,
    "",
    `# ${benchmark.display_name} Query Templates`,
    "",
    `> [${benchmark.display_name} overview](${TO_BENCHMARKS}${benchmark.overview_slug}.md)`,
    "",
    benchmark.id === "vector_search"
      ? `Representative SQL for each of the ${benchmark.query_count} ${benchmark.display_name} queries. The renderings are not evidence of platform support. Every page shows how to get the native DuckDB SQL.`
      : `Representative SQL and DataFrame renderings for each of the ${benchmark.query_count} ${benchmark.display_name} queries. Every page also shows how to extract the exact query for a given platform and scale.`,
    "",
  ];
  if (benchmark.tpc_derived) header.push(queries.tpc_notice, "");
  if (benchmark.groups === null) return normalize([...header, ...catalogTable(benchmark.queries)].join("\n"));
  const body = [...header, "## Query groups", ""];
  for (const group of benchmark.groups) {
    body.push(`- [${group.name}](group-${group.slug}.md) (${group.query_ids.length})`);
  }
  return normalize(body.join("\n"));
}

function groupPage(benchmark: BenchmarkRecord, name: string, slug: string, queries: QueryRecord[]): string {
  const body = [
    ...frontMatter("reference", "query-template", benchmark.id),
    LICENSE,
    "",
    `# ${benchmark.display_name} Query Templates — ${name}`,
    "",
    `> [All ${benchmark.display_name} query groups](index.md)`,
    "",
    ...catalogTable(queries),
  ];
  return normalize(body.join("\n"));
}

function topIndex(benchmarks: BenchmarkRecord[]): string {
  const lines = [
    ...frontMatter("reference", "query-template"),
    LICENSE,
    "",
    "# Query Templates",
    "",
    "One page per BenchBox query, with representative SQL or DataFrame renderings where available. Each page includes a recipe for extracting SQL; a reference rendering does not establish platform support.",
    "",
    "| Benchmark | Queries |",
    "|---|---|",
  ];
  for (const benchmark of benchmarks) {
    lines.push(`| [${benchmark.display_name}](${benchmark.id}/index.md) | ${benchmark.query_count} |`);
  }
  return normalize(lines.join("\n"));
}

export function renderQueryPages(data: { queries: QueriesData }): Map<string, string> {
  const files = new Map<string, string>();
  for (const benchmark of data.queries.benchmarks) {
    const byId = new Map(benchmark.queries.map((query) => [query.id, query]));
    for (const query of benchmark.queries) {
      files.set(`benchmarks/queries/${benchmark.id}/${query.slug}.md`, queryPage(data.queries, benchmark, query));
    }
    files.set(`benchmarks/queries/${benchmark.id}/index.md`, benchmarkIndex(data.queries, benchmark));
    if (benchmark.groups !== null) {
      for (const group of benchmark.groups) {
        const members = group.query_ids.map((id) => {
          const found = byId.get(id);
          if (!found) throw new Error(`query group ${group.name} lists unknown query ${id}`);
          return found;
        });
        files.set(`benchmarks/queries/${benchmark.id}/group-${group.slug}.md`, groupPage(benchmark, group.name, group.slug, members));
      }
    }
  }
  files.set("benchmarks/queries/index.md", topIndex(data.queries.benchmarks));
  return files;
}
