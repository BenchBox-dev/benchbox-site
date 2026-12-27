---
blogpost: true
date: [TODO: set on publication]
author: Joe Harris
series: cloud-cost-controls
post_number: 1
type: tutorial
tags:
  - aws
  - cloud-cost-controls
  - redshift
  - athena
  - emr
  - benchmarking
meta_description: "Cap AWS analytics benchmark costs across Redshift Serverless, Athena, and EMR Serverless using native usage-limit APIs, Budget alerts, and IAM deny actions."
hold: "Time-sensitive AWS pricing and usage-limit terms must be verified against live AWS documentation before 2027 publication."
---

# AWS cost controls for analytics benchmarks

*Part 1 of the Cloud Cost Controls for Benchmarking series*

> Layered cost guardrails for Redshift Serverless, Athena, and EMR Serverless using service-specific APIs that general cost tools do not cover.

**TL;DR**: Pair each AWS analytics service's native hard cap (Redshift Serverless RPU limits, Athena per-query byte cutoffs, EMR Serverless max capacity) with AWS Budget email alerts and an IAM permission deny action. Below are the exact AWS CLI commands and BenchBox flags to lock down a $50/month benchmark account.

*For the three-layer model and cross-cloud matrix, see the [series introduction](00-series-intro.md). Opening a new AWS account? Check [Post 6 (The AWS Free Tier trap)](06-aws-free-tier-trap.md) first for Free Plan and Organizations rules.*

**Permissions split**:
- **Solo developer (Layer 1)**: Needs service permissions (`redshift-serverless:CreateUsageLimit`, `athena:UpdateWorkGroup`, `emr-serverless:UpdateApplication`).
- **Account admin (Layers 2-3)**: Needs `budgets:ModifyBudget`, `iam:CreatePolicy`, and a Budgets IAM execution role for Budget Actions.

---

## Match your guardrails to each AWS billing unit

AWS analytics services bill by three different units, and none of them has an EC2 instance you can stop at night:

| Service | Pricing model | Illustrative US East list unit | Example cost |
| --- | --- | --- | --- |
| Redshift Serverless | Per-second (60s minimum) | ~$0.375/RPU-hour (Redshift Processing Unit)[^1] | 8 RPU active for 1 hour = ~$3.00 |
| Athena | Per-query scan (10 MB minimum) | $5/TB scanned[^2] | `SELECT *` on 100 GB = $0.50/query |
| EMR Serverless | Per-worker-second (1-min min) | $0.052624/vCPU-hour + $0.0057785/GB-hour[^3] | 100 workers x 4 vCPU = ~$21/hour |

A 100-query Athena debug loop hits $50 before a reactive budget email arrives. Set hard limits on each service before running BenchBox.

## Skip general cost tools for serverless caps

Existing cost-control tools miss AWS analytics usage limits:

| Tool | Source | Covers | Gap for analytics benchmarks |
| --- | --- | --- | --- |
| Budget Controls for AWS[^5] | AWS Labs | EC2, RDS Aurora, SageMaker, OpenSearch | No Redshift Serverless, Athena, or EMR Serverless |
| Cloud Custodian[^6] | CNCF | 200+ resource types, off-hours policies | No per-service RPU-hour or byte caps |
| cloud-nuke[^7] | Gruntwork | Bulk resource deletion in sandboxes | All-or-nothing teardown; no runtime caps |
| AWS Budgets (native) | AWS | Account-wide spend alerts and IAM actions | No hard caps on individual analytics services |

Each AWS analytics service exposes its own preventive usage-limit API (`create-usage-limit`[^8], `BytesScannedCutoffPerQuery`[^9], `maximumCapacity`). Apply those first (Layer 1), then layer AWS Budget alerts (Layer 2) and an IAM deny action (Layer 3) to block unrelated spend.

---

## Set hard caps on each AWS analytics service

### Cap daily RPU-hours on Redshift Serverless

Redshift Serverless starts at 8 Redshift Processing Units (RPUs) and pauses automatically when idle[^1]. Create a daily `deactivate` limit so runaway loops halt automatically (`log` records only; `emit-metric` alerts only)[^8]:

```bash
aws redshift-serverless create-usage-limit \
    --resource-arn "arn:aws:redshift-serverless:us-east-1:123456789012:workgroup/benchmark-wg" \
    --usage-type serverless-compute \
    --amount 13 \
    --period daily \
    --breach-action deactivate
```

At ~$0.375/RPU-hour (confirm your regional rate[^1]), 13 RPU-hours caps daily spend near $5. Once reached, the workgroup deactivates until the daily counter resets or you raise the limit. Size the cap above a single benchmark session (for example, leave headroom for multiple TPC-H SF 10 runs as a planning estimate) so a valid run is not cut off mid-flight.

### Set a per-query byte cutoff on an Athena workgroup

Athena charges $5/TB scanned with a 10 MB minimum per query for both S3 and federated queries (queries against external databases)[^2], and has no native daily aggregate limit. Cap per-query scan volume on a dedicated `benchmarks` workgroup (`53,687,091,200` bytes = **50 GiB**)[^9]:

```bash
aws athena update-work-group \
    --work-group benchmarks \
    --configuration-updates '{
      "BytesScannedCutoffPerQuery": 53687091200,
      "EnforceWorkGroupConfiguration": true
    }'
```

`EnforceWorkGroupConfiguration: true` blocks clients from overriding the cap. Queries that cross 50 GiB cancel mid-flight and still bill for bytes scanned before cancellation[^9]. Store datasets in partitioned Parquet rather than CSV (AWS reports up to 75% smaller scans[^2]).

### Cap maximum vCPU and memory on EMR Serverless

EMR Serverless auto-scales by default[^3]. Set an explicit ceiling on the application:

```bash
aws emr-serverless update-application \
    --application-id "$APP_ID" \
    --maximum-capacity '{"cpu": "8 vCPU", "memory": "32 GB"}'
```

Jobs requesting more than 8 vCPU / 32 GB queue or fail instead of scaling up to 100 workers.

### Reserve concurrency on benchmark Lambda functions

If an AWS Lambda orchestrator triggers benchmark jobs, cap concurrent executions so retry loops return HTTP 429 throttle errors (too many requests) rather than scaling unboundedly (Lambda bills ~$0.0000166667/GB-second[^10]):

```bash
aws lambda put-function-concurrency \
    --function-name benchmark-orchestrator \
    --reserved-concurrent-executions 10
```

---

## Add an AWS Budget and IAM deny backstop

Service caps do not cover EC2, DynamoDB on-demand, or Glue jobs. Create a monthly AWS Budget with email alerts (include `--notifications-with-subscribers`, otherwise `create-budget` creates a silent budget; duplicate the notification block for 50% and 80% thresholds):

```bash
aws budgets create-budget \
    --account-id "$ACCOUNT_ID" \
    --budget '{
      "BudgetName": "BenchmarkBudget",
      "BudgetLimit": {"Amount": "50", "Unit": "USD"},
      "BudgetType": "COST",
      "TimeUnit": "MONTHLY"
    }' \
    --notifications-with-subscribers '[{
      "Notification": {
        "NotificationType": "ACTUAL",
        "ComparisonOperator": "GREATER_THAN",
        "Threshold": 80,
        "ThresholdType": "PERCENTAGE"
      },
      "Subscribers": [{"SubscriptionType": "EMAIL", "Address": "you@example.com"}]
    }]'
```

Next, create an AWS Identity and Access Management (IAM) deny policy (`BenchmarkDenyNewCompute`) blocking new expensive resources while keeping read and cleanup access intact:

```json
{
  "Version": "2012-10-17",
  "Statement": [{
    "Effect": "Deny",
    "Action": [
      "ec2:RunInstances",
      "rds:CreateDBInstance",
      "redshift-serverless:CreateWorkgroup",
      "sagemaker:CreateNotebookInstance",
      "bedrock:InvokeModel"
    ],
    "Resource": "*"
  }]
}
```

Attach it automatically at 80% actual spend with `create-budget-action` (using an IAM execution role trusted by `budgets.amazonaws.com`):

```bash
aws budgets create-budget-action \
    --account-id "$ACCOUNT_ID" \
    --budget-name BenchmarkBudget \
    --notification-type ACTUAL \
    --action-type APPLY_IAM_POLICY \
    --action-threshold '{"ActionThresholdValue": 80, "ActionThresholdType": "PERCENTAGE"}' \
    --definition "{\"IamActionDefinition\": {\"PolicyArn\": \"arn:aws:iam::${ACCOUNT_ID}:policy/BenchmarkDenyNewCompute\", \"Roles\": [\"BenchmarkRunnerRole\"]}}" \
    --execution-role-arn "arn:aws:iam::${ACCOUNT_ID}:role/BudgetsExecutionRole" \
    --approval-model AUTOMATIC \
    --subscribers '[{"SubscriptionType": "EMAIL", "Address": "you@example.com"}]'
```

An IAM deny policy blocks *new* resources only; already-running Redshift or EMR compute keeps billing until it hits your Layer 1 cap.

---

## Automate all three layers and run BenchBox

Once your workgroup caps and budget actions are active, preview locally and point BenchBox at your guarded resources (for example, passing Athena's `benchmarks` workgroup explicitly):

```bash
# Preview locally at $0 cost
benchbox run --platform athena --benchmark tpch --scale 1 \
    --platform-option workgroup=benchmarks --dry-run ./preview

# Execute live against the guarded workgroup
benchbox run --platform athena --benchmark tpch --scale 1 \
    --platform-option workgroup=benchmarks \
    --phases load,power --non-interactive --acknowledge-billable-platform

# Or run against your capped Redshift Serverless workgroup
benchbox run --platform redshift --benchmark tpch --scale 1 \
    --phases load,power --non-interactive --acknowledge-billable-platform
```

---

## Account for unguarded charges and Org rules

- **Outbound data transfer and S3 storage** have no usage-limit API; delete benchmark datasets or set S3 lifecycle expiration rules.
- **Services without limit APIs** (Glue jobs, DynamoDB on-demand) rely on your Budget Action and manual cleanup.
- **Root user and AWS Organizations**: The root user bypasses IAM policies and Service Control Policies (SCPs), and SCPs do not apply to the Organization management account. Run benchmarks inside a dedicated member account (see [Post 6](06-aws-free-tier-trap.md) for Free Plan and Organizations rules).

---

## Run this pre-flight checklist before benchmarking

- Verify your Layer 1 cap is active (`create-usage-limit`, `BytesScannedCutoffPerQuery`, or `maximumCapacity`) and point BenchBox at that workgroup.
- Confirm your AWS Budget includes `--notifications-with-subscribers` and a `create-budget-action` IAM backstop.
- Preview with `--dry-run ./preview` before passing `--acknowledge-billable-platform`.

**Next in series**: [GCP cost controls for BigQuery benchmarking](02-gcp-bigquery-cost-controls.md) covers `maximum_bytes_billed`, daily Cloud Quotas, and BigQuery Editions.

---

## References

[^1]: [Amazon Redshift Pricing](https://aws.amazon.com/redshift/pricing/), AWS. RPU-hour pricing, per-second billing with 60-second minimum.
[^2]: [Amazon Athena Pricing](https://aws.amazon.com/athena/pricing/), AWS. $5/TB scanned, 10 MB minimum per query (standard and federated), Parquet scan savings up to 75%.
[^3]: [Amazon EMR Pricing](https://aws.amazon.com/emr/pricing/), AWS. EMR Serverless illustrative US East rates: $0.052624/vCPU-hour, $0.0057785/GB-hour, 1-minute minimum.
[^5]: [Budget Controls for AWS](https://github.com/awslabs/budget-controls-for-aws), AWS Labs. Supports EC2, RDS Aurora, SageMaker, and OpenSearch.
[^6]: [Cloud Custodian](https://cloudcustodian.io/), CNCF. Policy engine for 200+ AWS resource types.
[^7]: [cloud-nuke](https://github.com/gruntwork-io/cloud-nuke), Gruntwork. CLI tool for bulk-deleting resources in test accounts.
[^8]: [create-usage-limit, AWS CLI](https://docs.aws.amazon.com/cli/latest/reference/redshift-serverless/create-usage-limit.html), AWS. Breach action options: `log`, `emit-metric`, `deactivate`.
[^9]: [Configure data usage controls, Amazon Athena](https://docs.aws.amazon.com/athena/latest/ug/workgroups-setting-control-limits-cloudwatch.html), AWS. `BytesScannedCutoffPerQuery` per-query cutoff, 10 MB minimum.
[^10]: [AWS Lambda Pricing](https://aws.amazon.com/lambda/pricing/), AWS. Illustrative x86 compute rate ($0.0000166667/GB-second) and reserved concurrency.

---

*Questions or feedback? [Open an issue](https://github.com/BenchBox-dev/BenchBox/issues) or join the discussion.*
