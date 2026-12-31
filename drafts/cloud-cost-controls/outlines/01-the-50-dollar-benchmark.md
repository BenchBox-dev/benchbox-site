# Companion Outline: AWS cost controls for analytics benchmarks (Post #1)

**Maintained draft:** [`../drafts/01-aws-cost-controls-analytics-benchmarks.md`](../drafts/01-aws-cost-controls-analytics-benchmarks.md)
**Status:** Held pending live AWS pricing and usage-limit verification before 2027 publication.

**Scope and pre-publication gates:**

- Cover the three serverless AWS analytics billing units (Redshift Serverless RPU-hr, Athena $/TB scanned, EMR Serverless vCPU + GB-hr) and their native Layer 1 caps (`create-usage-limit`, `BytesScannedCutoffPerQuery` with `ResultConfigurationUpdates.OutputLocation`, `maximumCapacity`), plus AWS Budgets and scoped IAM deny Budget Actions.
- Keep BenchBox CLI aligned with `release-pin/doc-contracts.json`: pass `--platform-option compute_resource=benchmarks` (never removed `workgroup=`).
- Verify live AWS rates, SCP member-account root-user scope, and Budget Action execution role permissions (`iam:PassRole` + policy attach/detach) before lifting `hold:`.
