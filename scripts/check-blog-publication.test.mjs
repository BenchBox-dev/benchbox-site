import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { checkPublication, compareVersions, documentedBlogImageExceptions, draftFilenameLinkFindings, draftFrontMatterFindings, draftLinkFindings, draftReleaseFindings, isoFromPostDate, linkFindings, loadDocContracts, mutableDevelopLinkFindings, orphanBlogImageFindings, pinnedVersion, planFindings, platformOptionFindings, postFindings, prereleaseFindings, releaseFindings, retiredOrgUrlFindings, seriesFindings } from "./check-blog-publication.mjs";

const NOW = Date.parse("2026-10-20");

function post(overrides = {}) {
  const front = { blogpost: "true", date: "October 7, 2026", author: "Joe Harris", tags: "benchbox, release", ...overrides };
  const lines = Object.entries(front).filter(([, value]) => value !== null).map(([key, value]) => `${key}: ${value}`);
  return `---\n${lines.join("\n")}\n---\n\n# Title\n`;
}

function draft(overrides = {}, body = "# Draft\n") {
  const front = {
    blogpost: "true",
    date: "[TODO: set on publication]",
    author: "Joe Harris",
    type: "tutorial",
    tags: "benchbox, methodology",
    meta_description: '"Draft summary for verification tests."',
    ...overrides,
  };
  const lines = Object.entries(front).filter(([, value]) => value !== null).map(([key, value]) => `${key}: ${value}`);
  return `---\n${lines.join("\n")}\n---\n\n${body}`;
}

function index() {
  return "# Blog\n";
}

test("post dates accept full and abbreviated month names and reject anything else", () => {
  assert.equal(isoFromPostDate("October 7, 2026"), "2026-10-07");
  assert.equal(isoFromPostDate("Jan 22, 2026"), "2026-01-22");
  assert.equal(isoFromPostDate("2026-10-07"), null);
  assert.equal(isoFromPostDate("Octember 7, 2026"), null);
});

test("a post whose date disagrees with its file name is refused", () => {
  const posts = [{ name: "2026-10-08-late.md", source: post() }];
  assert.deepEqual(postFindings(posts), ["blog/2026-10-08-late.md: date October 7, 2026 does not match the file name date"]);
});

test("required front matter fields and the file name shape are enforced", () => {
  const posts = [
    { name: "2026-10-07-ok.md", source: post() },
    { name: "2026-10-07-no-author.md", source: post({ author: null }) },
    { name: "2026-10-07-no-tags.md", source: post({ tags: "[]" }) },
    { name: "2026-10-07-not-a-post.md", source: post({ blogpost: "false" }) },
    { name: "notes.md", source: post() },
  ];
  const findings = postFindings(posts);
  assert.deepEqual(findings, [
    "blog/2026-10-07-no-author.md: front matter needs author",
    "blog/2026-10-07-no-tags.md: front matter needs tags",
    "blog/2026-10-07-not-a-post.md: front matter needs blogpost: true",
    "blog/notes.md: file name must be YYYY-MM-DD-slug.md",
  ]);
});

test("links that do not resolve are reported with file and line", () => {
  const source = "[ok](a/drafts/ok.md#frag)\n[gone](a/drafts/gone.md)\n[web](https://example.com/x.md)\n[anchor](#top)\n";
  assert.deepEqual(linkFindings("drafts/PUBLICATION_SCHEDULE.md", source, (file) => file === "drafts/a/drafts/ok.md"), [
    "drafts/PUBLICATION_SCHEDULE.md:2: link a/drafts/gone.md does not resolve",
  ]);
});

test("a series plan that states prices needs the time-sensitive note", () => {
  assert.equal(planFindings("drafts/s/outlines/series-plan.md", "Costs $5 per run\n").length, 1);
  assert.deepEqual(planFindings("drafts/s/outlines/series-plan.md", "> **Time-sensitive figures:** x\nCosts $5\n"), []);
  assert.deepEqual(planFindings("drafts/s/outlines/series-plan.md", "No prices here\n"), []);
});

function fixture(files) {
  const root = mkdtempSync(path.join(os.tmpdir(), "benchbox-blog-"));
  for (const [file, source] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    writeFileSync(path.join(root, file), source);
  }
  return root;
}

const HEADER = "| Article | Source | Priority | Owner | Next action | Facts verified | Blockers / notes |\n| --- | --- | --- | --- | --- | --- | --- |\n";

function schedule(...rows) {
  return `# Schedule\n\n## Upcoming queue\n\n${HEADER}${rows.join("\n")}\n\n---\n\n## Backlog\n`;
}

function row(name, verified, notes = "-") {
  return `| ${name} | [Draft](s/drafts/${name}.md) | High | Joe | Review | ${verified} | ${notes} |`;
}

test("queue and drafts must agree, and withheld rows need a hold field", () => {
  const root = fixture({
    "blog/index.md": index(),
    "drafts/PUBLICATION_SCHEDULE.md": schedule(row("queued", "-"), row("held", "-", "Publication withheld"), row("missing", "-")),
    "drafts/s/drafts/queued.md": draft(),
    "drafts/s/drafts/held.md": draft(),
    "drafts/s/drafts/orphan.md": draft({ hold: "later" }),
  });
  try {
    const { findings } = checkPublication(root, NOW);
    assert.deepEqual(findings.sort(), [
      "drafts/PUBLICATION_SCHEDULE.md:9: link s/drafts/missing.md does not resolve",
      "drafts/s/drafts/orphan.md: draft has no row in the Upcoming queue",
      'queue row "held": marked withheld but drafts/s/drafts/held.md has no hold field',
      'queue row "missing": drafts/s/drafts/missing.md does not exist',
    ]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("a hold field without a withheld row is refused", () => {
  const root = fixture({
    "blog/index.md": index(),
    "drafts/PUBLICATION_SCHEDULE.md": schedule(row("quiet", "-")),
    "drafts/s/drafts/quiet.md": draft({ hold: '"later"' }),
  });
  try {
    assert.deepEqual(checkPublication(root, NOW).findings, ["drafts/s/drafts/quiet.md: has a hold field but its queue row is not marked withheld"]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("time-sensitive rows need a verification mark and warn when stale or never verified", () => {
  const notes = "Time-sensitive: terms change";
  const root = fixture({
    "blog/index.md": index(),
    "drafts/PUBLICATION_SCHEDULE.md": schedule(row("bare", "-", notes), row("fresh", "2026-10-10", notes), row("old", "2026-08-01", notes), row("never", "never", notes), row("junk", "soon", notes)),
    ...Object.fromEntries(["bare", "fresh", "old", "never", "junk"].map((name) => [`drafts/s/drafts/${name}.md`, draft()])),
  });
  try {
    const { findings, warnings } = checkPublication(root, NOW);
    assert.deepEqual(findings.sort(), [
      'queue row "bare": time-sensitive rows need a Facts verified date or never',
      'queue row "junk": Facts verified must be -, never or YYYY-MM-DD',
    ]);
    assert.deepEqual(warnings, [
      'queue row "old": facts last verified 2026-08-01; re-verify before publishing',
      "1 time-sensitive queue rows have never had their facts verified",
    ]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("a consistent tree passes", () => {
  const root = fixture({
    "blog/index.md": index(),
    "blog/2026-10-07-a.md": post(),
    "drafts/PUBLICATION_SCHEDULE.md": schedule(row("queued", "-")),
    "drafts/s/drafts/queued.md": draft(),
    "drafts/s/outlines/series-plan.md": "[queued](../drafts/queued.md)\n",
  });
  try {
    assert.deepEqual(checkPublication(root, NOW), { findings: [], warnings: [] });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("a post requiring a release above the docs inputs fails and names the file and both versions", () => {
  const posts = [{ name: "2026-10-07-gated.md", source: post({ requires_release: "0.6.0" }) }];
  assert.deepEqual(releaseFindings(posts, "0.5.0"), [
    "blog/2026-10-07-gated.md: requires_release 0.6.0 is above the pinned release 0.5.0; merge this post to next, which reaches main with the release",
  ]);
});

test("a post requiring the available release or lower passes, as does a post without the key", () => {
  const posts = [
    { name: "2026-10-07-equal.md", source: post({ requires_release: "0.5.0" }) },
    { name: "2026-10-07-lower.md", source: post({ requires_release: "0.4.2" }) },
    { name: "2026-10-07-plain.md", source: post() },
  ];
  assert.deepEqual(releaseFindings(posts, "0.5.0"), []);
});

test("a malformed requires_release fails with the file named", () => {
  const posts = ["0.6", "soon", "v0.6.0", "0.6.0.1", "''"].map((value, index) => ({
    name: `2026-10-07-bad-${index}.md`,
    source: post({ requires_release: value }),
  }));
  assert.deepEqual(
    releaseFindings(posts, "9.9.9"),
    posts.map(({ name }) => `blog/${name}: requires_release must read X.Y.Z`),
  );
});

test("versions compare numerically per component", () => {
  assert.equal(compareVersions("0.10.0", "0.9.0"), 1);
  assert.equal(compareVersions("0.9.0", "0.10.0"), -1);
  assert.equal(compareVersions("1.0.0", "0.99.99"), 1);
  assert.equal(compareVersions("0.5.1", "0.5.1"), 0);
  const posts = [{ name: "2026-10-07-gated.md", source: post({ requires_release: "0.10.0" }) }];
  assert.equal(releaseFindings(posts, "0.9.0").length, 1);
  assert.deepEqual(releaseFindings([{ name: "2026-10-07-old.md", source: post({ requires_release: "0.9.0" }) }], "0.10.0"), []);
});

test("a non-empty DOCS_INPUTS skips the gate and an empty one gates against the pin", () => {
  const root = fixture({
    "release-pin/manifest.json": JSON.stringify({ package_version: "0.5.0" }),
    "bundle/manifest.json": JSON.stringify({ package_version: "0.5.0rc3" }),
  });
  try {
    const bundle = path.join(root, "bundle");
    assert.equal(pinnedVersion(root, {}), "0.5.0");
    assert.equal(pinnedVersion(root, { DOCS_INPUTS: "" }), "0.5.0");
    assert.equal(pinnedVersion(root, { DOCS_INPUTS: bundle }), null);
    assert.equal(pinnedVersion(root, { DOCS_INPUTS: path.join(root, "absent") }), null);
    const gated = [{ name: "2026-10-07-gated.md", source: post({ requires_release: "99.0.0" }) }];
    assert.deepEqual(releaseFindings(gated, pinnedVersion(root, { DOCS_INPUTS: bundle })), []);
    assert.equal(releaseFindings(gated, pinnedVersion(root, { DOCS_INPUTS: "" })).length, 1);
    const malformed = [{ name: "2026-10-07-bad.md", source: post({ requires_release: "soon" }) }];
    assert.deepEqual(releaseFindings(malformed, pinnedVersion(root, { DOCS_INPUTS: bundle })), ["blog/2026-10-07-bad.md: requires_release must read X.Y.Z"]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("checkPublication applies the release gate to published posts", () => {
  const root = fixture({
    "blog/index.md": index(),
    "blog/2026-10-07-gated.md": post({ requires_release: "0.6.0" }),
    "drafts/PUBLICATION_SCHEDULE.md": schedule(),
  });
  try {
    assert.equal(checkPublication(root, NOW, "0.5.0").findings.length, 1);
    assert.deepEqual(checkPublication(root, NOW, "0.6.0").findings, []);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("duplicate post_number, duplicate draft filename prefixes, and missing series-plan rows fail", () => {
  const plans = new Map([["s", { file: "drafts/s/outlines/series-plan.md", source: "[a](../drafts/08-first.md)\n" }]]);
  const findings = seriesFindings({
    posts: [{ name: "2026-10-07-pub.md", source: post({ series: "s", post_number: "7" }) }],
    drafts: [
      { file: "drafts/s/drafts/07-clash.md", source: "---\nseries: s\npost_number: 7\n---\n# A\n" },
      { file: "drafts/s/drafts/08-first.md", source: "---\nseries: s\npost_number: 8\n---\n# B\n" },
      { file: "drafts/s/drafts/08-second.md", source: "---\nseries: s\npost_number: 8\n---\n# C\n" },
    ],
    plans,
  });
  assert.deepEqual(findings.sort(), [
    "drafts/s/drafts/07-clash.md: draft is not linked from drafts/s/outlines/series-plan.md",
    "drafts/s/drafts/08-second.md: draft is not linked from drafts/s/outlines/series-plan.md",
    "drafts/s/drafts: filename prefix 8 is used by multiple drafts: 08-first.md, 08-second.md",
    "s post_number 7 is used by multiple posts: blog/2026-10-07-pub.md, drafts/s/drafts/07-clash.md",
    "s post_number 8 is used by multiple posts: drafts/s/drafts/08-first.md, drafts/s/drafts/08-second.md",
  ]);
});

test("draft requires_release format and schedule-note consistency are enforced", () => {
  assert.deepEqual(
    draftReleaseFindings([
      { file: "drafts/s/drafts/ok.md", source: "---\nrequires_release: 0.6.0\n---\n# Ok\n" },
      { file: "drafts/s/drafts/bad.md", source: "---\nrequires_release: v0.6\n---\n# Bad\n" },
    ]),
    ["drafts/s/drafts/bad.md: requires_release must read X.Y.Z"],
  );
  const root = fixture({
    "blog/index.md": index(),
    "drafts/PUBLICATION_SCHEDULE.md": schedule(
      row("missing-key", "-", "Requires BenchBox 0.6.0"),
      row("wrong-key", "-", "Carries `requires_release: 0.6.0`"),
      row("matched", "-", "Requires BenchBox 0.6.0"),
    ),
    "drafts/s/drafts/missing-key.md": draft(),
    "drafts/s/drafts/wrong-key.md": draft({ requires_release: "0.5.1" }),
    "drafts/s/drafts/matched.md": draft({ requires_release: "0.6.0" }),
  });
  try {
    assert.deepEqual(checkPublication(root, NOW, "0.5.1").findings.sort(), [
      'queue row "missing-key": notes require BenchBox 0.6.0 but drafts/s/drafts/missing-key.md front matter has requires_release unset',
      'queue row "wrong-key": notes require BenchBox 0.6.0 but drafts/s/drafts/wrong-key.md front matter has requires_release 0.5.1',
    ]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("relative links in drafts resolve against draft or published paths and skip fenced code blocks", () => {
  const source = [
    "---",
    "blogpost: true",
    "---",
    "",
    "[doc](../benchmarks/foo.md)",
    "[local](../research/notes.md)",
    "[site](/docs/guides/x/)",
    "[broken](../benchmarks/missing.md)",
    "`[inline](../benchmarks/ignored.md)`",
    "```markdown",
    "[fenced](../benchmarks/ignored-too.md)",
    "```",
  ].join("\n");
  const known = new Set(["docs/benchmarks/foo.md", "drafts/s/research/notes.md"]);
  assert.deepEqual(draftLinkFindings("drafts/s/drafts/01-a.md", source, (file) => known.has(file)), [
    "drafts/s/drafts/01-a.md:8: link ../benchmarks/missing.md does not resolve",
  ]);
});

test("mutable develop links fail in published posts and warn in drafts", () => {
  const url = "https://github.com/BenchBox-dev/BenchBox/blob/develop/examples/a.md";
  assert.deepEqual(mutableDevelopLinkFindings("blog/2026-10-07-a.md", `---\nblogpost: true\n---\n\nSee [ex](${url}).\n`), [
    `blog/2026-10-07-a.md:5: link ${url} targets mutable develop branch; pin a release tag, commit SHA, or site doc page`,
  ]);
  const root = fixture({
    "blog/index.md": index(),
    "blog/2026-10-07-live.md": `${post()}\nSee [live](${url}).\n`,
    "drafts/PUBLICATION_SCHEDULE.md": schedule(row("wip", "-")),
    "drafts/s/drafts/wip.md": draft({}, `# WIP\nSee [wip](${url}).\n`),
  });
  try {
    const result = checkPublication(root, NOW, "0.5.1");
    assert.deepEqual(result.findings, [
      `blog/2026-10-07-live.md:10: link ${url} targets mutable develop branch; pin a release tag, commit SHA, or site doc page`,
    ]);
    assert.deepEqual(result.warnings, [
      `drafts/s/drafts/wip.md:11: link ${url} targets mutable develop branch; pin a release tag, commit SHA, or site doc page`,
    ]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("published posts fail on unfinished placeholders and pre-release prose outside code fences", () => {
  const source = [
    "---",
    "blogpost: true",
    "date: October 7, 2026",
    "author: Joe Harris",
    "tags: benchbox",
    "---",
    "",
    "# Title",
    "",
    "[PLACEHOLDER: add screenshot]",
    "These steps use a development checkout on `develop`.",
    "The benchmark is planned for BenchBox 0.6.0 and is not shipped.",
    "Last seen in 0.6.0rc1.",
    "```text",
    "[PLACEHOLDER: ignored inside code fence]",
    "```",
  ].join("\n");
  assert.deepEqual(prereleaseFindings("blog/2026-10-07-a.md", source), [
    "blog/2026-10-07-a.md:10: published post contains unfinished placeholder marker ([PLACEHOLDER)",
    "blog/2026-10-07-a.md:11: published post contains pre-release develop branch reference (on `develop`)",
    "blog/2026-10-07-a.md:11: published post contains development checkout instruction (development checkout)",
    "blog/2026-10-07-a.md:12: published post contains pre-release planned-version wording (planned for BenchBox 0.6.0)",
    "blog/2026-10-07-a.md:12: published post contains pre-release unshipped wording (is not shipped)",
    "blog/2026-10-07-a.md:13: published post contains release-candidate version reference (0.6.0rc1)",
  ]);
});

test("hardened L2 checks catch malformed draft YAML, padded post_number clashes, backticked plan paths, missing series plans, and draft image fallbacks", () => {
  assert.deepEqual(
    draftReleaseFindings([
      { file: "drafts/s/drafts/broken.md", source: "---\ntags: [a, b\nrequires_release: 0.6.0\n---\n# Broken\n" },
    ]),
    ["drafts/s/drafts/broken.md: invalid front matter YAML"],
  );
  const planWithBacktickOnly = new Map([
    ["s", { file: "drafts/s/outlines/series-plan.md", source: "See `../drafts/01-a.md` and [B](../drafts/02-b.md)\n" }],
  ]);
  assert.deepEqual(
    seriesFindings({
      posts: [{ name: "2026-10-07-one.md", source: "---\nseries: s\npost_number: 1\n---\n# One\n" }],
      drafts: [
        { file: "drafts/s/drafts/01-a.md", source: "---\nseries: s\npost_number: \"01\"\n---\n# A\n" },
        { file: "drafts/s/drafts/02-b.md", source: "---\nseries: s\npost_number: 2\n---\n# B\n" },
        { file: "drafts/noplan/drafts/01-orphan.md", source: "---\nseries: noplan\npost_number: 1\n---\n# Orphan\n" },
      ],
      plans: planWithBacktickOnly,
    }).sort(),
    [
      "drafts/noplan/outlines/series-plan.md: missing series plan for numbered drafts in noplan",
      "drafts/s/drafts/01-a.md: draft is not linked from drafts/s/outlines/series-plan.md",
      "s post_number 1 is used by multiple posts: blog/2026-10-07-one.md, drafts/s/drafts/01-a.md",
    ],
  );
  const onlyInPublishedBlog = new Set(["blog/images/shared.png", "docs/benchmarks/real.md"]);
  assert.deepEqual(
    draftLinkFindings(
      "drafts/s/drafts/01-a.md",
      "---\nblogpost: true\n---\n\n![Missing draft copy](../images/shared.png)\n[Doc](../benchmarks/real.md)\n",
      (file) => onlyInPublishedBlog.has(file),
    ),
    ["drafts/s/drafts/01-a.md:5: link ../images/shared.png does not resolve"],
  );
});

test("L2 parser handles CRLF/unterminated front matter, strict Markdown links with titles, HTML comments, images, and normalized draft image paths", () => {
  assert.deepEqual(
    draftReleaseFindings([
      { file: "drafts/s/drafts/unterminated.md", source: "---\nrequires_release: 0.6.0\n# Missing closer\n" },
      { file: "drafts/s/drafts/crlf-bad.md", source: "---\r\ntags: [a, b\r\nrequires_release: 0.6.0\r\n---\r\n# Bad\r\n" },
      { file: "drafts/s/drafts/crlf-ok.md", source: "---\r\nrequires_release: 0.6.0\r\n---\r\n# Ok\r\n" },
    ]),
    [
      "drafts/s/drafts/unterminated.md: invalid front matter YAML",
      "drafts/s/drafts/crlf-bad.md: invalid front matter YAML",
    ],
  );
  const trickyPlan = new Map([
    [
      "s",
      {
        file: "drafts/s/outlines/series-plan.md",
        source: [
          "<!-- [Commented](../drafts/01-comment.md) -->",
          "![Not a link](../drafts/02-image.md)",
          "Bare suffix ](../drafts/03-bare.md)",
          '[With title](../drafts/04-titled.md "Draft 4")',
        ].join("\n"),
      },
    ],
  ]);
  assert.deepEqual(
    seriesFindings({
      posts: [],
      drafts: [
        { file: "drafts/s/drafts/01-comment.md", source: "---\nseries: s\npost_number: 1\n---\n# 1\n" },
        { file: "drafts/s/drafts/02-image.md", source: "---\nseries: s\npost_number: 2\n---\n# 2\n" },
        { file: "drafts/s/drafts/03-bare.md", source: "---\nseries: s\npost_number: 3\n---\n# 3\n" },
        { file: "drafts/s/drafts/04-titled.md", source: "---\nseries: s\npost_number: 4\n---\n# 4\n" },
      ],
      plans: trickyPlan,
    }).sort(),
    [
      "drafts/s/drafts/01-comment.md: draft is not linked from drafts/s/outlines/series-plan.md",
      "drafts/s/drafts/02-image.md: draft is not linked from drafts/s/outlines/series-plan.md",
      "drafts/s/drafts/03-bare.md: draft is not linked from drafts/s/outlines/series-plan.md",
    ],
  );
  const onlyInPublishedBlog = new Set(["blog/images/shared.png"]);
  assert.deepEqual(
    draftLinkFindings(
      "drafts/s/drafts/01-a.md",
      '---\nblogpost: true\n---\n\n![Sneaky path](.././images/shared.png)\n![Titled](.././images/shared.png "Title")\n[Missing](../drafts/gone.md "Title")\n',
      (file) => onlyInPublishedBlog.has(file),
    ),
    [
      "drafts/s/drafts/01-a.md:5: link .././images/shared.png does not resolve",
      "drafts/s/drafts/01-a.md:6: link .././images/shared.png does not resolve",
      "drafts/s/drafts/01-a.md:7: link ../drafts/gone.md does not resolve",
    ],
  );
  assert.deepEqual(
    linkFindings("drafts/s/outlines/series-plan.md", '[Missing](../drafts/gone.md "Title")\n', () => false),
    ["drafts/s/outlines/series-plan.md:1: link ../drafts/gone.md does not resolve"],
  );
  const codeAndEscapedPlan = new Map([
    [
      "s",
      {
        file: "drafts/s/outlines/series-plan.md",
        source: "[`A`](../drafts/01-code.md)\n\\[Escaped](../drafts/02-escaped.md)\n",
      },
    ],
  ]);
  assert.deepEqual(
    seriesFindings({
      posts: [],
      drafts: [
        { file: "drafts/s/drafts/01-code.md", source: "---\nseries: s\npost_number: 1\n---\n# 1\n" },
        { file: "drafts/s/drafts/02-escaped.md", source: "---\nseries: s\npost_number: 2\n---\n# 2\n" },
      ],
      plans: codeAndEscapedPlan,
    }),
    ["drafts/s/drafts/02-escaped.md: draft is not linked from drafts/s/outlines/series-plan.md"],
  );
  const existingImage = new Set(["drafts/s/images/exists.png"]);
  assert.deepEqual(
    draftLinkFindings(
      "drafts/s/drafts/01-a.md",
      [
        "---",
        "blogpost: true",
        "---",
        "",
        "![](../images/missing.png)",
        "[![View](../images/exists.png)](../drafts/gone.md)",
        "[![Missing inner](../images/missing.png)](../drafts/01-a.md)",
      ].join("\n"),
      (file) => existingImage.has(file) || file === "drafts/s/drafts/01-a.md",
    ),
    [
      "drafts/s/drafts/01-a.md:5: link ../images/missing.png does not resolve",
      "drafts/s/drafts/01-a.md:6: link ../drafts/gone.md does not resolve",
      "drafts/s/drafts/01-a.md:7: link ../images/missing.png does not resolve",
    ],
  );
  assert.deepEqual(
    linkFindings(
      "drafts/s/outlines/series-plan.md",
      "![](../images/missing.png)\n[![View](../images/exists.png)](../drafts/gone.md)\n",
      (file) => existingImage.has(file),
    ),
    [
      "drafts/s/outlines/series-plan.md:1: link ../images/missing.png does not resolve",
      "drafts/s/outlines/series-plan.md:2: link ../drafts/gone.md does not resolve",
    ],
  );
  const doubleBacktickPlan = new Map([
    [
      "s",
      {
        file: "drafts/s/outlines/series-plan.md",
        source: "Use ``[A](../drafts/01-double.md)`` and [![Read](../images/exists.png)](../drafts/02-linked-img.md)\n",
      },
    ],
  ]);
  assert.deepEqual(
    seriesFindings({
      posts: [],
      drafts: [
        { file: "drafts/s/drafts/01-double.md", source: "---\nseries: s\npost_number: 1\n---\n# 1\n" },
        { file: "drafts/s/drafts/02-linked-img.md", source: "---\nseries: s\npost_number: 2\n---\n# 2\n" },
      ],
      plans: doubleBacktickPlan,
    }),
    ["drafts/s/drafts/01-double.md: draft is not linked from drafts/s/outlines/series-plan.md"],
  );
});

test("active draft frontmatter is enforced, forbids title/status, handles CRLF, and skips archived paths", () => {
  const crlfValid = [
    "---",
    "blogpost: true",
    "date: [TODO: set on publication]",
    "author: Joe Harris",
    "type: tutorial",
    "tags: benchbox, testing",
    'meta_description: "CRLF frontmatter stays valid."',
    "---",
    "",
    "# Valid CRLF",
  ].join("\r\n");
  const findings = draftFrontMatterFindings([
    { file: "drafts/s/drafts/ok.md", source: draft() },
    { file: "drafts/s/drafts/crlf.md", source: crlfValid },
    { file: "drafts/s/drafts/archived/legacy.md", source: "# Archived without frontmatter\n" },
    { file: "drafts/s/archived/old.md", source: "# Also archived\n" },
    { file: "drafts/s/drafts/missing.md", source: "# Bare draft\n" },
    { file: "drafts/s/drafts/bad-yaml.md", source: "---\ntags: [a, b\n---\n# Broken\n" },
    {
      file: "drafts/s/drafts/incomplete.md",
      source: draft({ blogpost: "false", author: null, tags: "[]", meta_description: '""', status: "draft", title: '"Forbidden"' }),
    },
  ]);
  assert.deepEqual(findings, [
    "drafts/s/drafts/missing.md: missing front matter",
    "drafts/s/drafts/bad-yaml.md: invalid front matter YAML",
    "drafts/s/drafts/incomplete.md: front matter needs blogpost: true",
    "drafts/s/drafts/incomplete.md: front matter needs author",
    "drafts/s/drafts/incomplete.md: front matter needs tags",
    "drafts/s/drafts/incomplete.md: front matter needs non-empty meta_description",
    "drafts/s/drafts/incomplete.md: front matter must not include status",
    "drafts/s/drafts/incomplete.md: front matter must not include title",
  ]);
});

test("informal held queue notes fail parity while parenthetical mentions of another held PR pass", () => {
  const root = fixture({
    "blog/index.md": index(),
    "drafts/PUBLICATION_SCHEDULE.md": schedule(
      row("informal-no-hold", "-", "Held 2026-12-20 pending review"),
      row("informal-with-hold", "-", "Time-sensitive. Held 2026-12-20"),
      row("split-note", "-", "Split from another study (PR #340 held on core branch)"),
      row("proper-hold", "-", "Publication withheld pending sign-off"),
    ),
    "drafts/s/drafts/informal-no-hold.md": draft(),
    "drafts/s/drafts/informal-with-hold.md": draft({ hold: '"review"' }),
    "drafts/s/drafts/split-note.md": draft(),
    "drafts/s/drafts/proper-hold.md": draft({ hold: '"sign-off"' }),
  });
  try {
    assert.deepEqual(checkPublication(root, NOW).findings.sort(), [
      'queue row "informal-no-hold": notes mark row held without Publication withheld and drafts/s/drafts/informal-no-hold.md has no hold field',
      'queue row "informal-with-hold": drafts/s/drafts/informal-with-hold.md has a hold field; mark the queue row Publication withheld instead of informal held wording',
      'queue row "informal-with-hold": time-sensitive rows need a Facts verified date or never',
    ]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("retired GitHub org URLs fail outside code spans and fences while allowing pre-v0.4.0 personal repo links in old posts", () => {
  const source = [
    "---",
    "blogpost: true",
    "---",
    "",
    "See [old](https://github.com/oxbow-analytics/benchbox/issues).",
    "See [mid](https://github.com/benchbox/benchbox).",
    "See [personal](https://github.com/joeharris76/BenchBox/issues).",
    "Inline code `https://github.com/joeharris76/BenchBox.git` is ignored.",
    "```bash",
    "git clone https://github.com/oxbow-analytics/benchbox",
    "```",
  ].join("\n");
  assert.deepEqual(retiredOrgUrlFindings("drafts/s/drafts/01-a.md", source), [
    "drafts/s/drafts/01-a.md:5: link https://github.com/oxbow-analytics/benchbox uses retired GitHub org; use BenchBox-dev/BenchBox",
    "drafts/s/drafts/01-a.md:6: link https://github.com/benchbox/benchbox uses retired GitHub org; use BenchBox-dev/BenchBox",
    "drafts/s/drafts/01-a.md:7: link https://github.com/joeharris76/BenchBox uses retired GitHub org; use BenchBox-dev/BenchBox",
  ]);
  assert.deepEqual(retiredOrgUrlFindings("blog/2026-02-15-old.md", source, { allowHistoricalPersonalRepo: true }), [
    "blog/2026-02-15-old.md:5: link https://github.com/oxbow-analytics/benchbox uses retired GitHub org; use BenchBox-dev/BenchBox",
    "blog/2026-02-15-old.md:6: link https://github.com/benchbox/benchbox uses retired GitHub org; use BenchBox-dev/BenchBox",
  ]);
  assert.deepEqual(retiredOrgUrlFindings("drafts/s/archived/legacy.md", source), []);
});

test("draft-filename links fail in published posts, warn in drafts, allow dated post links, and ignore code blocks", () => {
  const body = [
    "[Valid dated post](2026-10-07-valid.md)",
    "[Valid dated relative](./2026-10-07-valid.md#sec)",
    "[Bad draft link](01-next-post.md)",
    "[Bad dotted draft](./02-another.md#top)",
    "`[Inline code](03-ignored.md)`",
    "```markdown",
    "[Fenced code](04-ignored.md)",
    "```",
  ].join("\n");
  assert.deepEqual(draftFilenameLinkFindings("blog/2026-10-08-live.md", `${post()}\n${body}\n`), [
    "blog/2026-10-08-live.md:12: link 01-next-post.md targets a draft filename that breaks on publication",
    "blog/2026-10-08-live.md:13: link ./02-another.md#top targets a draft filename that breaks on publication",
  ]);
  const root = fixture({
    "blog/index.md": index(),
    "blog/2026-10-07-valid.md": post(),
    "blog/2026-10-08-live.md": `${post({ date: "October 8, 2026" })}\n[Valid](2026-10-07-valid.md)\n[Broken](01-peer.md)\n`,
    "drafts/PUBLICATION_SCHEDULE.md": schedule(row("01-peer", "-"), row("02-other", "-")),
    "drafts/s/drafts/01-peer.md": draft({}, "# Peer\n\nSee [other](02-other.md).\n"),
    "drafts/s/drafts/02-other.md": draft({}, "# Other\n"),
    "drafts/s/outlines/series-plan.md": "[1](../drafts/01-peer.md)\n[2](../drafts/02-other.md)\n",
  });
  try {
    const result = checkPublication(root, NOW);
    assert.deepEqual(result.findings, [
      "blog/2026-10-08-live.md:11: link 01-peer.md targets a draft filename that breaks on publication",
    ]);
    assert.deepEqual(result.warnings, [
      "drafts/s/drafts/01-peer.md:12: link 02-other.md targets a draft filename that breaks on publication",
    ]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("orphaned blog/images files fail while referenced images and narrow ASSETS.md exceptions pass", () => {
  const assetsSource = [
    "| Path | Decision | Reason |",
    "|---|---|---|",
    "| `building-benchbox/images/comparison_template.png` | keep | Byte-identical to `blog/images/comparison_template.png`. No draft links to it, but the published copy is a public URL, so the pair stays together until the published one is retired. |",
    "| `building-benchbox/images/other.png` | keep | Byte-identical to `blog/images/other.png` used by post 1. |",
  ].join("\n");
  assert.deepEqual([...documentedBlogImageExceptions(assetsSource)], ["comparison_template.png"]);
  assert.deepEqual(
    orphanBlogImageFindings({
      blogImages: ["used.png", "comparison_template.png", "orphan.png", "other.png"],
      posts: [{ name: "2026-10-07-a.md", source: `${post()}\n![Chart](images/used.png)\n` }],
      assetsSource,
    }),
    [
      "blog/images/orphan.png: image is not referenced by any published post in blog/",
      "blog/images/other.png: image is not referenced by any published post in blog/",
    ],
  );
  const root = fixture({
    "blog/index.md": index(),
    "blog/2026-10-07-a.md": `${post()}\n![Chart](images/used.png)\n`,
    "blog/images/used.png": "png",
    "blog/images/comparison_template.png": "png",
    "blog/images/stray.png": "png",
    "drafts/ASSETS.md": assetsSource,
    "drafts/PUBLICATION_SCHEDULE.md": schedule(),
  });
  try {
    assert.deepEqual(checkPublication(root, NOW).findings, [
      "blog/images/stray.png: image is not referenced by any published post in blog/",
    ]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("unnumbered and reference-style draft filename links are detected", () => {
  const body = [
    post(),
    "See [SCD2](apply-changes-into-vs-standard-sql.md) and [Ref SCD2][scd].",
    "",
    "[scd]: apply-changes-into-vs-standard-sql.md",
  ].join("\n");
  assert.deepEqual(
    draftFilenameLinkFindings("blog/2026-12-27-post.md", body, {
      draftFiles: ["drafts/platform-deep-dives/drafts/apply-changes-into-vs-standard-sql.md"],
    }),
    [
      "blog/2026-12-27-post.md:10: link apply-changes-into-vs-standard-sql.md targets a draft filename that breaks on publication",
      "blog/2026-12-27-post.md:10: link apply-changes-into-vs-standard-sql.md targets a draft filename that breaks on publication",
    ],
  );
});

test("reference-style and multiline HTML images count as referenced in orphanBlogImageFindings", () => {
  const refAndHtmlPost = [
    post(),
    "![Ref chart][ref-img]",
    '<img src="images/html-img.png" alt="HTML chart">',
    "<img",
    '  alt="Multiline chart"',
    '  src="images/multi-img.png"',
    ">",
    "",
    "[ref-img]: images/ref-img.png",
  ].join("\n");
  assert.deepEqual(
    orphanBlogImageFindings({
      blogImages: ["ref-img.png", "html-img.png", "multi-img.png", "unused.png"],
      posts: [{ name: "2026-10-07-a.md", source: refAndHtmlPost }],
    }),
    ["blog/images/unused.png: image is not referenced by any published post in blog/"],
  );
});

test("negated public URL asset rows do not exempt orphaned blog images", () => {
  const negatedAssets = [
    "| Path | Decision | Reason |",
    "|---|---|---|",
    "| `s/images/x.png` | keep | Not a public URL; copy `blog/images/x.png` should not be exempted. |",
  ].join("\n");
  assert.deepEqual([...documentedBlogImageExceptions(negatedAssets)], []);
});

test("retired GitHub org URLs with query parameters are rejected", () => {
  assert.deepEqual(
    retiredOrgUrlFindings("drafts/s/drafts/01-a.md", "See https://github.com/oxbow-analytics/benchbox?tab=readme\n"),
    ["drafts/s/drafts/01-a.md:1: link https://github.com/oxbow-analytics/benchbox uses retired GitHub org; use BenchBox-dev/BenchBox"],
  );
});

test("active draft frontmatter requires date, type, and an H1 heading", () => {
  assert.deepEqual(
    draftFrontMatterFindings([
      { file: "drafts/s/drafts/no-h1.md", source: draft({}, "Just body text without a heading.\n") },
      { file: "drafts/s/drafts/no-date-type.md", source: draft({ date: null, type: null }) },
    ]),
    [
      "drafts/s/drafts/no-h1.md: draft must include an H1 (# Title) heading",
      "drafts/s/drafts/no-date-type.md: front matter needs date",
      "drafts/s/drafts/no-date-type.md: front matter needs type",
    ],
  );
});

test("queue validation rejects invalid dates and tomorrow UTC while avoiding false hold matches", () => {
  const root = fixture({
    "blog/index.md": index(),
    "drafts/PUBLICATION_SCHEDULE.md": schedule(
      row("open-not-withheld", "2026-10-20", "Not withheld; ready for review"),
      row("open-not-on-hold", "2026-10-20", "Not on hold; Evidence withheld for later appendix"),
      row("bad-cal", "2026-02-30", "Time-sensitive"),
      row("impossible", "2026-99-99", "Time-sensitive"),
      row("tomorrow", "2026-10-21", "Time-sensitive"),
    ),
    "drafts/s/drafts/open-not-withheld.md": draft(),
    "drafts/s/drafts/open-not-on-hold.md": draft(),
    "drafts/s/drafts/bad-cal.md": draft(),
    "drafts/s/drafts/impossible.md": draft(),
    "drafts/s/drafts/tomorrow.md": draft(),
  });
  try {
    assert.deepEqual(checkPublication(root, NOW).findings.sort(), [
      'queue row "bad-cal": Facts verified date 2026-02-30 is not a valid calendar date',
      'queue row "impossible": Facts verified date 2026-99-99 is not a valid calendar date',
      'queue row "tomorrow": Facts verified date 2026-10-21 is in the future',
    ]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("platformOptionFindings validates literal option keys even with placeholder or variable values", () => {
  const contracts = {
    platform_manifest: { aliases: {} },
    execution: {
      deployment_selector_platforms: ["firebolt"],
      removed_options: [{ platform: "athena", key: "workgroup", replacement: "'compute_resource'" }],
    },
    platform_options: {
      alias_index: { athena: {}, bigquery: {}, databricks: {} },
      platforms: {
        athena: {
          compute_resource: { value_kind: "string", choices: null, default: null },
          s3_staging_dir: { value_kind: "string", choices: null, default: null },
        },
        bigquery: {
          storage_bucket: { value_kind: "string", choices: null, default: null },
        },
        databricks: {
          compute_resource: { value_kind: "string", choices: null, default: null },
        },
      },
    },
  };
  const cliDraft = [
    draft(),
    "```bash",
    "benchbox run --platform athena --platform-option compute_resource=benchmarks",
    "benchbox run --platform databricks --platform-option compute_resource=<warehouse-id>",
    "benchbox run --platform athena --platform-option workgroup=benchmarks",
    "benchbox run --platform bigquery --platform-option maximum_bytes_billed=107374182400",
    "benchbox run --platform databricks --platform-option http_path=/sql/1.0/warehouses/<warehouse-id>",
    "benchbox run --platform databricks --platform-option http_path=${HTTP_PATH}",
    "```",
  ].join("\n");
  assert.deepEqual(platformOptionFindings("drafts/s/drafts/01-a.md", cliDraft, contracts), [
    "drafts/s/drafts/01-a.md:15: option 'workgroup' for platform 'athena' was removed or deprecated",
    "drafts/s/drafts/01-a.md:16: unknown --platform-option 'maximum_bytes_billed' for platform 'bigquery'",
    "drafts/s/drafts/01-a.md:17: unknown --platform-option 'http_path' for platform 'databricks'",
    "drafts/s/drafts/01-a.md:18: unknown --platform-option 'http_path' for platform 'databricks'",
  ]);
  assert.equal(loadDocContracts(os.tmpdir(), {}), null);
});
