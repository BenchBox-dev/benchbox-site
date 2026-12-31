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

At $0.375 per RPU-hour, a daily limit of 13 RPU-hours allows about $4.88 of Redshift compute. It does nothing to an Athena query loop. Set each service's limit before relying on a budget alert.

**TL;DR**: AWS analytics services do not share a single spending ceiling. Set each service's native cap first (Redshift Serverless `create-usage-limit`, Athena `BytesScannedCutoffPerQuery`, EMR Serverless `maximumCapacity`), then add an AWS Budget alert and a scoped IAM deny action.

*For the three-layer model and cross-cloud table, see the [series introduction](00-series-intro.md). Opening a new AWS account? Check [Post 6 (The AWS Free Tier trap)](06-aws-free-tier-trap.md) first.*

**Permissions split**:
- **Solo developer (Layer 1)**: Needs `redshift-serverless:CreateUsageLimit`, `redshift-serverless:GetWorkgroup`, `athena:UpdateWorkGroup`, and `emr-serverless:UpdateApplication`.
- **Account admin (Layers 2-3)**: Needs `budgets:ModifyBudget`, `budgets:CreateBudgetAction`, `iam:CreatePolicy`, `iam:PassRole`, and a Budgets execution role allowed to attach and detach IAM policies.

---

## Match your guardrails to each AWS billing unit

AWS analytics services bill by three separate units, and none of them has an EC2 instance you can stop at night:

| Service | Pricing model | Illustrative US East list unit | Example cost |
| --- | --- | --- | --- |
| Redshift Serverless | Per-second (60s minimum) | ~$0.375/RPU-hour (Redshift Processing Unit)[^1] | 8 RPU active for 1 hour = ~$3.00 |
| Athena | Per-query scan (10 MB minimum) | $5/TB scanned[^2] | `SELECT *` on 100 GB = $0.50/query |
| EMR Serverless | Per-worker-second (1-min min) | $0.052624/vCPU-hour + $0.0057785/GB-hour[^3] | 100 workers x (4 vCPU + 16 GB) = ~$30.30/hour |

General AWS cost tools (such as EC2 schedulers) miss these usage-limit APIs. Apply each service's native cap first.

---

## Set hard caps on each AWS analytics service

### Cap daily RPU-hours on Redshift Serverless

Redshift Serverless pauses automatically when idle[^1]. Look up the workgroup's real ARN (which uses the workgroup ID, not its name) and attach a daily `deactivate` limit (`log` records only; `emit-metric` alerts only)[^4]:

```bash
WG_ARN=$(aws redshift-serverless get-workgroup \
    --workgroup-name benchmark-wg \
    --query 'workgroup.workgroupArn' \
    --output text)

aws redshift-serverless create-usage-limit \
    --resource-arn "$WG_ARN" \
    --usage-type serverless-compute \
    --amount 13 \
    --period daily \
    --breach-action deactivate
```

At ~$0.375/RPU-hour (confirm your regional rate[^1]), 13 RPU-hours/day caps daily Redshift compute near $4.88, which permits up to **$146.25 over 30 days** before Athena, EMR, storage, or networking. To enforce a lower monthly Redshift ceiling, add a `monthly` usage limit alongside the daily one. Once reached, the workgroup deactivates until the counter resets or you raise the limit.

### Set a per-query byte cutoff on an Athena workgroup

Athena charges $5/TB scanned with a 10 MB minimum per query (standard and federated)[^2] and has no native daily aggregate cap. Set both an explicit S3 result destination and a per-query scan ceiling (`53,687,091,200` bytes = **50 GiB**) before enforcing workgroup settings[^5]:

```bash
aws athena update-work-group \
    --work-group benchmarks \
    --configuration-updates '{
      "ResultConfigurationUpdates": {
        "OutputLocation": "s3://your-athena-results-bucket/benchmarks/"
      },
      "BytesScannedCutoffPerQuery": 53687091200,
      "EnforceWorkGroupConfiguration": true
    }'
```

`EnforceWorkGroupConfiguration: true` prevents clients from overriding the cutoff or output location. Queries that exceed 50 GiB cancel mid-flight and still bill for bytes scanned before cancellation[^5].

### Cap maximum vCPU and memory on EMR Serverless

EMR Serverless auto-scales by default[^3]. Set an explicit ceiling on the application:

```bash
aws emr-serverless update-application \
    --application-id "$APP_ID" \
    --maximum-capacity '{"cpu": "8 vCPU", "memory": "32 GB"}'
```

Jobs requesting more than 8 vCPU or 32 GB queue or fail instead of scaling out.

---

## Add an AWS Budget and IAM deny backstop

Service caps do not cover unrelated services like EC2, RDS, or Glue. Create a monthly AWS Budget with `--notifications-with-subscribers` (omitting it creates a silent budget; duplicate the notification entry for 50% and 80% thresholds):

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

Next, create an IAM deny policy (`BenchmarkDenyNewCompute`) to block new expensive provisioning while keeping read and cleanup access intact:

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

This example blocks only those five API calls for `BenchmarkRunnerRole`. It does not stop additional Athena queries or EMR Serverless jobs; add `athena:StartQueryExecution` or `emr-serverless:StartJobRun` if you want the budget action to halt new analytics runs too.

Attach the policy automatically at 80% actual spend with `create-budget-action`. The caller needs `budgets:CreateBudgetAction` and `iam:PassRole` on `BudgetsExecutionRole`, and `BudgetsExecutionRole` needs both a trust policy for `budgets.amazonaws.com` and permissions to attach and detach IAM policies on the target role[^6]:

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

An IAM deny policy blocks new calls only after billing data crosses the threshold; already-running Redshift or EMR jobs keep billing until they hit your Layer 1 cap. Outbound data transfer and S3 storage also have no usage-limit API, so expire benchmark staging buckets with S3 lifecycle rules.

---

## Run on the workgroup you capped

Preview locally at $0, then pass `--platform-option compute_resource=benchmarks` for Athena (or your capped Redshift workgroup) and verify the effective workgroup in the preview output. BenchBox runs one warm-up pass plus three measured iterations by default (up to 88 query executions for 22-query TPC-H):

```bash
# Preview locally at $0 cost
benchbox run --platform athena --benchmark tpch --scale 1 \
    --platform-option compute_resource=benchmarks --dry-run ./preview

# Execute live against the guarded Athena workgroup
benchbox run --platform athena --benchmark tpch --scale 1 \
    --platform-option compute_resource=benchmarks \
    --phases load,power --non-interactive --acknowledge-billable-platform

# Or run against your capped Redshift Serverless workgroup
benchbox run --platform redshift --benchmark tpch --scale 1 \
    --platform-option compute_resource=benchmark-wg \
    --phases load,power --non-interactive --acknowledge-billable-platform
```

---

## Account for AWS Organizations scope

AWS Service Control Policies (SCPs) restrict **all** principals in member accounts, including the member account's root user[^7]. SCPs do **not** apply to any principal in the Organization management account. Run benchmarks inside a dedicated member account so IAM policies and SCPs work together (see [Post 6](06-aws-free-tier-trap.md) for Free Plan vs Paid Plan rules when using Organizations).

**Next in series**: [GCP cost controls for BigQuery benchmarking](02-gcp-bigquery-cost-controls.md) covers per-job byte caps, daily Cloud Quotas, and BigQuery Editions.

---

## References

[^1]: [Amazon Redshift Pricing](https://aws.amazon.com/redshift/pricing/) and [Redshift Serverless capacity](https://docs.aws.amazon.com/redshift/latest/mgmt/serverless-capacity.html), AWS.
[^2]: [Amazon Athena Pricing](https://aws.amazon.com/athena/pricing/), AWS. $5/TB scanned, 10 MB minimum per query (standard and federated).
[^3]: [Amazon EMR Pricing](https://aws.amazon.com/emr/pricing/), AWS. EMR Serverless illustrative US East rates: $0.052624/vCPU-hour, $0.0057785/GB-hour, 1-minute minimum.
[^4]: [create-usage-limit, AWS CLI](https://docs.aws.amazon.com/cli/latest/reference/redshift-serverless/create-usage-limit.html), AWS. Breach action options: `log`, `emit-metric`, `deactivate`.
[^5]: [Configure data usage controls, Amazon Athena](https://docs.aws.amazon.com/athena/latest/ug/workgroups-setting-control-limits-cloudwatch.html), AWS. `BytesScannedCutoffPerQuery` per-query cutoff, 10 MB minimum.
[^6]: [Configuring AWS Budgets actions](https://docs.aws.amazon.com/cost-management/latest/userguide/budgets-action-role.html), AWS. Execution role trust policy and IAM policy attach/detach permissions.
[^7]: [Service control policies (SCPs)](https://docs.aws.amazon.com/organizations/latest/userguide/orgs_manage_policies_scps.html), AWS. SCPs apply to member-account root users and do not apply to the management account.
