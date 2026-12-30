# Vendor publishing checklist

Result bundles are public downloads, so a cloud platform's terms apply to
publishing them. The terms were read for each platform and are recorded in the
[Terms check](development/adr/adr-client-link-locality-disclosure.md#terms-check)
of the client-link locality ADR. This page turns each condition in that table
into one of two things: an automated check, or a manual step you perform
before you publish a cloud result.

Work through the section for your platform before you open a results pull
request. The conditions are the ADR's; this page adds none. You hold the
account the benchmark ran on, so the vendor's conditions bind you, not the
project: publishing a result does not make the project a party to them.

## How the automated checks work

`benchbox submit` writes six vendor fields into the submission manifest. The
bundle validator reads the same fields when your pull request is validated
(see [Contributing Benchmark Results](contributing-results.md)), and
`benchbox submit` runs the same evaluation before it packages anything.

| Manifest field | `benchbox submit` option | What it records |
| --- | --- | --- |
| `plan_tier` | `--plan-tier paid\|free\|trial\|unspecified` | The plan tier the run used. A `funding` of `free-trial` counts as `trial`. |
| `preview_features` | `--preview-feature <name>` (repeatable) | Each Beta, Preview or early-access feature the run used. |
| `vendor_permission` | `--vendor-permission <reference>` | Your reference to the vendor's written permission. |
| `vendor_notice` | `--vendor-notice-date YYYY-MM-DD` and `--vendor-notice-ref <reference>` | The date and a reference (message id, ticket or link) for what you sent the vendor. |
| `self_run` | `--self-run` | An attestation that you ran the benchmark yourself. |
| `released_build` | `--released-build` | For a result made with BenchBox 0.6.0 or earlier: a declaration that you used a released version. See [Released versions only](#released-versions-only). |

These outcomes matter:

- **Not yet accepted.** Redshift, Athena, ClickHouse Cloud, MotherDuck and
  Starburst Galaxy have no published result. The project settles each
  vendor's terms when its first result is submitted, and until then every
  submission for these platforms is refused. Open an issue to ask for a
  platform to be settled. The sections below describe the conditions that
  apply once it is.
- **Refusal.** A `free` or `trial` `plan_tier`, or any entry in
  `preview_features`, with no `vendor_permission`, is an error: `benchbox
  submit` exits without writing a package and the validator rejects the
  bundle. On Databricks, any entry in `preview_features` is an error even
  with `vendor_permission` recorded. `self_run: false` on BigQuery is also an
  error, as is a malformed `vendor_notice` (it needs a `sent_on` date in
  `YYYY-MM-DD` form and a non-empty `reference`) or a `plan_tier` outside the
  four values above.
- **Required fields.** For BigQuery, Snowflake and Databricks, a submission
  dated on or after 2026-11-18 must record a `plan_tier` of `paid`, `free` or
  `trial`, and `self_run` set with `--self-run`. Snowflake also needs a
  `vendor_notice`; for BigQuery and Databricks a notice is optional. A
  submission without the required fields is refused. Results published before
  that date are labelled `pre_policy`: they are reported, not refused, and are
  not required to carry these fields.
- **Released versions.** A BigQuery, Snowflake or Databricks submission dated
  on or after 2026-11-18 is refused unless it comes from a released version of
  BenchBox. See [Released versions only](#released-versions-only).
- **Warning.** On the other platforms, a missing `vendor_notice` where one is
  needed and a missing `plan_tier` where tier or preview conditions apply are
  warnings. They do not block the package, but they mean the condition is not
  recorded, so treat each as a step you still owe.
- **Not checked.** The checks read only what you record. A run on a free
  tier that you declare as `paid`, or a Preview feature you leave out of
  `preview_features`, passes. The checks cannot see which plan or features a
  run used, so declare them honestly and review the plan and features by hand.

The checks match platform variants. For example, Databricks DataFrame and
Athena Spark follow the Databricks and Athena rows.

### Released versions only

Results record how BenchBox was installed, in `execution.benchbox_build`:
`release` for a copy installed from the package index, and `development` for
anything else, such as a source checkout, an editable install or a local wheel
file. A development build can carry the same version number as a release, so
the version alone does not tell others which code to install.

BenchBox 0.6.0 and earlier do not record this. If you ran one of those as a
released version, submit the result with `--released-build` to say so. The
option has no effect on results from later versions, which record it themselves.

The recorded value shows how BenchBox was installed. It does not prove which
code ran. The `--released-build` declaration cannot be checked, so make it only
if it is true.

### Replication information

A result bundle does not contain the query text. It records what someone needs
to generate the same queries again with the same BenchBox release: the version,
benchmark, scale factor, query IDs and run settings. The project treats this as
meeting each "disclosure includes what is needed to replicate" condition below.
If you changed the queries or loaded your own data, publish those as well.

Export, publish and submit with the same BenchBox version that ran the
benchmark. Exporting a result again records the version that exported it, not
the version that ran it.

## BigQuery

Terms: Google Cloud Service Specific Terms, General Service Terms section 7.

| Condition | Met by |
| --- | --- |
| Tests you run yourself. Not on behalf of a hyperscale cloud provider without consent. | Automated: `self_run`, set with `--self-run`. `self_run: false` refuses, and so does a missing value on a submission dated on or after 2026-11-18. |
| The disclosure includes what is needed to replicate the tests. | The BenchBox release and run settings recorded in the bundle. |
| Reciprocity: Google may benchmark the customer's public products in return. | Manual step: no check exists. By publishing under these terms you accept that Google may do the same to your public products. |
| Consent when running on behalf of a hyperscale cloud provider. | Manual step: obtain Google's consent before running. `--self-run` is true only when you ran the test yourself, so do not set it for a run done for a hyperscale provider without that consent. |

## Redshift and Athena

Terms: AWS Service Terms sections 1.8, 2.3 and 2.5. The same rows apply to
Athena Spark.

Not yet accepted: submissions are refused until the project settles these
terms.

| Condition | Met by |
| --- | --- |
| Replication information goes in the disclosure. | The BenchBox release and run settings recorded in the bundle. |
| Replication information goes to AWS. | Manual step: send it to AWS, then record `vendor_notice` with `--vendor-notice-date` and `--vendor-notice-ref`. A missing `vendor_notice` warns. |
| Reciprocity. | Manual step: no check exists. Publishing under these terms accepts that AWS may do the same. |
| Performance observations of Beta or Preview services are AWS Confidential Information. | Automated: list each such feature with `--preview-feature` and give `--vendor-permission`. Preview features without permission refuse. Manual step: obtain AWS's permission first, because the check only looks for a recorded reference. |

## Snowflake

Terms: Acceptable Use Policy section IV.

| Condition | Met by |
| --- | --- |
| Results are shared with Snowflake reasonably in advance of publishing. | Manual step: send the results to Snowflake before you open the pull request, then record `vendor_notice`. The check confirms that a dated reference is recorded; a missing one refuses a submission dated on or after 2026-11-18. It does not judge whether the notice came reasonably in advance, so check that the `sent_on` date leaves enough time. |
| The disclosure includes what is needed to replicate the test. | The BenchBox release and run settings recorded in the bundle. |
| Preview results need Snowflake's written approval. | Automated: `preview_features` with `vendor_permission`. Preview features without permission refuse. Manual step: obtain the written approval first. |

## Databricks

Terms: Acceptable Use Policy, the Master Cloud Services Agreement section 11.5
and the Free Edition Acceptable Use Policy.

| Condition | Met by |
| --- | --- |
| Replication information in the disclosure. | The BenchBox release and run settings recorded in the bundle. |
| Reciprocity. | Manual step: no check exists. Publishing under these terms accepts that Databricks may do the same. |
| Beta services are excluded. The Master Cloud Services Agreement defines a Beta Service as "any feature of the Databricks Services that is designated as "beta," "experimental," "preview," or similar", so Preview features are excluded too. | Automated: declare any Beta or Preview feature with `--preview-feature`; a Databricks result that lists one is refused even with `--vendor-permission`, because permission does not lift this exclusion. Manual step: do not run published Databricks benchmarks on Beta or Preview features. |
| Free Edition results need Databricks' express permission. | Automated: `plan_tier` of `free` with `vendor_permission`. A free tier without permission refuses. Manual step: obtain the express permission first. |

Accepted risk: AUP item 7(b) restricts bulk export of metadata that Databricks
generates. The project owner accepted this for the platform timings in public
bundles, as recorded in the ADR. It needs no publisher step.

## ClickHouse Cloud

Terms: Acceptable Use Policy section 2.

Not yet accepted: submissions are refused until the project settles these
terms.

| Condition | Met by |
| --- | --- |
| Replication information goes in the disclosure. | The BenchBox release and run settings recorded in the bundle. |
| Replication information goes to ClickHouse. | Manual step: send it to ClickHouse, then record `vendor_notice`. A missing `vendor_notice` warns. |
| Reciprocity. | Manual step: no check exists. Publishing under these terms accepts that ClickHouse may do the same. |
| Beta, preview and early-access results are confidential. | Automated: `preview_features` with `vendor_permission`. Preview features without permission refuse. Manual step: obtain ClickHouse's permission first. |

## MotherDuck

Terms: Master Subscription Agreement sections 1.5, 13.1 and 15.

Not yet accepted: submissions are refused until the project settles these
terms.

| Condition | Met by |
| --- | --- |
| All data, code and information needed to replicate goes in the disclosure. | The BenchBox release and run settings recorded in the bundle. Manual step: add anything the bundle does not carry, such as data you loaded yourself. |
| The same information goes to MotherDuck. | Manual step: send it to MotherDuck, then record `vendor_notice`. A missing `vendor_notice` warns. |
| Reciprocity. | Manual step: no check exists. Publishing under these terms accepts that MotherDuck may do the same. |
| Performance information from free, trial and beta use is confidential. | Automated: `plan_tier` of `free` or `trial` and `preview_features`, each with `vendor_permission`. Without permission they refuse. Manual step: obtain MotherDuck's permission first. |

Accepted risk: section 13.1 treats technical or performance information about
the services as MotherDuck's Confidential Information. The project owner
accepted this for public bundles, as recorded in the ADR. It needs no
publisher step.

## Starburst Galaxy

The Galaxy Terms of Service have no benchmark clause, and no telemetry clause
was found either. Starburst's other agreements are read when Galaxy is
settled. Not yet accepted: submissions are refused until the project settles
these terms.

## Before you publish

1. Find your platform above and complete each manual step.
2. Run `benchbox submit` with the options in the table at the top. Read every
   warning it prints: each one is a condition not yet recorded.
3. Keep the vendor's reply or permission reference. The manifest holds a
   reference to it, not the message itself.
4. Open the pull request as described in
   [Contributing Benchmark Results](contributing-results.md).
