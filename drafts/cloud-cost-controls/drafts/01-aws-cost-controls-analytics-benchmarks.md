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
meta_description: "Layered AWS cost controls for Redshift Serverless, Athena, and EMR Serverless using usage-limit APIs, Budget notifications, and IAM deny actions."
hold: "Time-sensitive AWS pricing and usage-limit terms must be verified against live AWS documentation before 2027 publication."
---

# AWS cost controls for analytics benchmarks

*Part 1 of the Cloud Cost Controls for Benchmarking series*

> Layered cost guardrails for Redshift Serverless, Athena, and EMR Serverless using service-specific APIs that general cost tools do not cover.

**TL;DR**: AWS analytics services expose usage-limit APIs that general cloud cost tools do not wrap. Combining Redshift Serverless usage limits, Athena workgroup byte caps, and EMR Serverless maximum capacity with AWS Budget notifications and Budget Actions creates layered protection for bursty benchmark workloads. We walk through the exact CLI commands and a companion automation script.

*For series methodology, pricing scope, and cross-platform comparison, see the [series introduction](00-series-intro.md).*

---

## Why analytics benchmarks need different cost controls

Running TPC-H against AWS analytics services means navigating three different pricing models at once:

| Service | Pricing model | Illustrative US list unit | Example cost |
| --- | --- | --- | --- |
| Redshift Serverless | Per-second billing (60s minimum) | RPU-hours | 8 RPU base accumulates charges whenever queries run[^1] |
| Athena | Per-query scan volume (10 MB minimum) | $5/TB scanned | `SELECT *` on 100 GB = $0.50 per query[^2] |
| EMR Serverless | Per-worker-second (1-minute minimum) | $0.052624/vCPU-hour | 100 workers at 4 vCPU = ~$21/hour[^3] |

Traditional cost advice ("turn off instances at night") does not apply here. These services are serverless: they charge per use, scale automatically, and have no EC2 instance to stop. A debug loop of 100 Athena queries can reach $50 before you notice. An active benchmark loop against Redshift Serverless accumulates RPU-hours continuously until queries stop.

Standard AWS budget alerts alone do not protect benchmark runs either. By the time a notification email arrives, the spend has already occurred. Budget alerts are reactive; benchmark workloads need preventive service caps.

We need controls that match how each service actually meters usage, applied before queries run.

**A note on AWS Organizations and Free Plan credits**: New AWS accounts choose a Free Plan (up to $200 in credits over 6 months: $100 at sign-up plus up to $100 for completing qualifying activities) or a Paid Plan, and joining an AWS Organization automatically upgrades a Free Plan account to a Paid Plan[^4]. We cover this in detail in [Post 6 (The AWS Free Tier trap)](06-aws-free-tier-trap.md).

---

## What we evaluated

We checked existing cost-control tools to see whether any wrapped AWS analytics usage limits:

| Tool | Source | What it covers | Gap for analytics benchmarks |
| --- | --- | --- | --- |
| Budget Controls for AWS[^5] | AWS Labs | EC2, RDS Aurora, SageMaker, OpenSearch | No Redshift Serverless, Athena, or EMR Serverless |
| Cloud Custodian[^6] | CNCF | 200+ resource types, off-hours policies | No service-specific usage limits (RPU-hours, bytes scanned) |
| cloud-nuke[^7] | Gruntwork | Bulk-delete resources in test accounts | All-or-nothing cleanup; no granular per-service caps |
| AWS Budgets (native) | AWS | Account-wide spend alerts and IAM actions | No hard caps on individual analytics services |

The gap is clear. Each AWS analytics service exposes its own usage-limit API: Redshift Serverless has `create-usage-limit`[^8], Athena has `BytesScannedCutoffPerQuery`[^9], and EMR Serverless has `maximumCapacity`. General cost tools skip these APIs, even though they provide the exact preventive caps that budget alerts lack.

IAM deny policies alone are not enough either. A deny policy blocks creation of *new* resources, but an existing Redshift workgroup or running EMR job continues accumulating charges until it finishes or hits a service-level limit. Service limits and IAM backstops must work together.

---

## Layered cost controls

Our setup uses three layers, each addressing a different failure mode:

![Three-layer cloud cost controls showing AWS usage-limit APIs, budget notifications, and Budget Actions](../images/layered_cost_controls.png)

- **Layer 1 (Service-specific hard caps)**: Bounds cost per service. Redshift deactivates its workgroup at the daily RPU-hour cap, Athena cancels queries exceeding its per-query byte cutoff, and EMR Serverless refuses to scale past its vCPU and memory ceiling.
- **Layer 2 (Budget notifications)**: Provides early warning via email at 50% and 80% of monthly spend, plus forecasted-spend alerts.
- **Layer 3 (Budget Actions backstop)**: Attaches an IAM deny policy when actual spend crosses a threshold, blocking new expensive resources outside your analytics services.

This three-layer pattern carries across the entire series. GCP, Snowflake, Databricks, and Azure each map onto these layers differently, as the remaining posts show.

---

## Service-specific limits

### Redshift Serverless

**Pricing model**: Per-second billing with a 60-second minimum[^1]. Base capacity starts at 8 RPU. Redshift Serverless pauses compute automatically when idle, so charges accrue while queries run and during the 60-second minimum window.

**Control**: The usage limits API offers three breach actions[^8]:

- `log`: Record the breach to `SYS_QUERY_HISTORY` (default, no enforcement).
- `emit-metric`: Send a CloudWatch metric for alerting.
- `deactivate`: Deactivate the workgroup so further queries cannot run.

```bash
aws redshift-serverless create-usage-limit \
    --resource-arn "arn:aws:redshift-serverless:us-east-1:123456789012:workgroup/benchmark-wg" \
    --usage-type serverless-compute \
    --amount 13 \
    --period daily \
    --breach-action deactivate
```

**Behavior**: When daily RPU-hour consumption reaches the limit, the workgroup deactivates. Subsequent queries fail until the next daily period resets the counter or you raise the limit manually.

**Trade-off for benchmarking**: A long benchmark run can be interrupted mid-execution if the cap is too tight. Size the limit above your expected workload. As a planning baseline, a single TPC-H SF10 power run on an 8-RPU workgroup typically consumes 2 to 4 RPU-hours. A 13 RPU-hour daily cap leaves headroom for multiple runs and debugging without leaving the workgroup uncapped.

### Athena

**Pricing model**: $5 per TB scanned, with a **10 MB minimum charge per query** for both standard S3 queries and federated queries[^2]. Athena has no native daily aggregate spending limit; workgroup data usage controls apply per query only.

**Control**: Workgroup configuration with `BytesScannedCutoffPerQuery`[^9]:

```bash
aws athena update-work-group \
    --work-group benchmarks \
    --configuration-updates '{
      "BytesScannedCutoffPerQuery": 53687091200,
      "EnforceWorkGroupConfiguration": true
    }'
```

This sets a 50 GB per-query scan limit (`53,687,091,200` bytes). Setting `EnforceWorkGroupConfiguration` to `true` prevents individual clients from overriding the workgroup cap.

**Behavior**: Queries that exceed 50 GB of scanned data are canceled mid-flight. Canceled queries are still billed for the bytes scanned *before* cancellation[^9]. The cutoff stops runaway scans, but hitting it is not free.

**Trade-off for benchmarking**: Large unpartitioned table scans will fail against a tight cutoff. Storing TPC-H data in columnar Parquet format with appropriate partition keys reduces scan volume sharply; AWS reports up to 75% cost reduction compared to CSV[^2]. Create a dedicated `benchmarks` workgroup rather than editing the default workgroup.

### EMR Serverless

**Pricing model**: Auto-scales by default. Illustrative US East rates are $0.052624 per vCPU-hour plus $0.0057785 per GB-hour for memory[^3], with a 1-minute minimum per worker. At full scale, 100 workers at 4 vCPU each cost roughly $21 per hour.

**Control**: Application maximum capacity:

```bash
aws emr-serverless update-application \
    --application-id "$APP_ID" \
    --maximum-capacity '{"cpu": "8 vCPU", "memory": "32 GB"}'
```

**Behavior**: The application will not provision workers beyond the cap. Jobs requesting more capacity queue until resources free up or fail if their single-task requirements exceed the ceiling.

**Trade-off for benchmarking**: Jobs that need wider parallelism will run slower or fail to schedule. Size the cap to the benchmark scale factor you are testing; for TPC-H at moderate scale factors, 8 vCPU is usually enough for sequential query runs.

### Lambda (supplementary)

If your benchmark orchestration invokes AWS Lambda functions:

```bash
aws lambda put-function-concurrency \
    --function-name benchmark-orchestrator \
    --reserved-concurrent-executions 10
```

This caps concurrent executions at 10 and returns 429 throttle errors above that limit. Per-invocation pricing is low ($0.0000166667/GB-second), but unbounded retry loops can still accumulate charges quickly.

---

## Budget actions as account-wide backstop

Service-specific limits cover Redshift Serverless, Athena, and EMR Serverless, but they do not cover:

- EC2 instances (no native spending limit API)
- Services without usage-limit APIs (DynamoDB on-demand, AWS Glue jobs, and others)
- Unexpected charges from services outside your benchmark scope

AWS Budgets with notifications and Budget Actions fill that gap by alerting early and attaching an IAM deny policy automatically when spend reaches a threshold.

**Creating the budget with notifications**:

```bash
aws budgets create-budget \
    --account-id "$ACCOUNT_ID" \
    --budget '{
      "BudgetName": "BenchmarkBudget",
      "BudgetLimit": {"Amount": "50", "Unit": "USD"},
      "BudgetType": "COST",
      "TimeUnit": "MONTHLY"
    }' \
    --notifications-with-subscribers '[
      {
        "Notification": {
          "NotificationType": "ACTUAL",
          "ComparisonOperator": "GREATER_THAN",
          "Threshold": 50,
          "ThresholdType": "PERCENTAGE"
        },
        "Subscribers": [
          {"SubscriptionType": "EMAIL", "Address": "you@example.com"}
        ]
      },
      {
        "Notification": {
          "NotificationType": "ACTUAL",
          "ComparisonOperator": "GREATER_THAN",
          "Threshold": 80,
          "ThresholdType": "PERCENTAGE"
        },
        "Subscribers": [
          {"SubscriptionType": "EMAIL", "Address": "you@example.com"}
        ]
      }
    ]'
```

Passing `--notifications-with-subscribers` is essential: calling `create-budget` without it creates a silent budget that never emails anyone.

**The deny policy** (attached automatically at threshold):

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

After creating the budget and IAM policy, wire them together with a budget action:

- Create the deny policy in IAM.
- Create a budget action (`aws budgets create-budget-action`) that attaches the policy to your benchmark IAM user or role when actual spend reaches 80% of the monthly budget.
- The policy blocks creation of new expensive resources while leaving read-only and cleanup permissions intact.

**Important limitation**: An IAM deny policy does not stop existing resources from billing. An already-active Redshift workgroup or running EMR job keeps charging even after the deny policy attaches. That is why Layer 1 (service-specific limits) is your primary control; Budget Actions act as the account-wide backstop for everything else.

---

## Putting it together

With all three layers configured, a complete $50/month benchmark setup looks like this:

```bash
# Layer 1: Service-specific limits
python scripts/aws_cost_limits.py --all --daily-spend 5

# Layer 2: Budget with email alerts at 50% and 80%
python scripts/aws_cost_limits.py --budget \
    --monthly-limit 50 \
    --email you@example.com

# Layer 3: IAM deny policy at 80% of budget
python scripts/aws_cost_limits.py --budget \
    --action deny-policy \
    --threshold 80
```

The companion script ([`scripts/aws_cost_limits.py`](https://github.com/BenchBox-dev/BenchBox/blob/v0.6.0/scripts/aws_cost_limits.py)) automates those AWS CLI calls for Redshift Serverless, Athena, EMR Serverless, and Lambda.

**Resulting protection**:

| Service | Limit | Enforcement |
| --- | --- | --- |
| Redshift Serverless | Daily RPU-hour cap | Workgroup deactivates |
| Athena | Per-query byte cap (50 GB) | Query canceled |
| EMR Serverless | Max vCPU and memory | Scaling blocked beyond cap |
| Lambda | Reserved concurrency cap | Throttled (429) |
| **Account-wide** | **$50/month** | **Email at 50%/80%, IAM deny at 80%** |

Apply these controls before running benchmarks. Preview the generated BenchBox run plan locally first, then execute with explicit billable-platform acknowledgment:

```bash
benchbox run --platform redshift --benchmark tpch --scale 1 --dry-run ./preview

benchbox run --platform redshift --benchmark tpch --scale 1 \
    --phases load,power --non-interactive --acknowledge-billable-platform
```

---

## Limitations

**What these controls do not cover**:

- **Data transfer**: Outbound transfer charges accumulate separately and have no usage-limit API.
- **S3 storage**: No per-bucket spending cap exists. Benchmark data stays billed until deleted or expired by lifecycle rules.
- **Services without limit APIs**: DynamoDB on-demand, AWS Glue jobs, and others lack configurable usage caps.
- **Root user actions**: The AWS account root user bypasses IAM policies and SCPs.

**AWS Organizations considerations**:

- Service Control Policies (SCPs) do not apply to the Organization *management* account. Only IAM policies on individual users or roles apply there.
- Use a dedicated *member* account for benchmark workloads so both IAM policies and SCPs provide defense in depth.

**When to use different approaches**:

| Scenario | Recommended approach |
| --- | --- |
| Individual benchmarking | Service-specific limits + Budget Actions (this post) |
| Team sandbox accounts | Budget Controls for AWS[^5] + SCPs |
| Production benchmark environments | Cloud Custodian[^6] + organizational governance |

---

## Conclusions

AWS analytics services charge per use (RPU-hours, terabytes scanned, vCPU-hours), not per idle VM instance. Standard cost advice and general-purpose tools skip their native usage-limit APIs.

**Key takeaways**:

1. Each AWS analytics service exposes its own usage-limit API. Because general cost tools do not wrap them, you need targeted CLI commands or lightweight automation.
2. Layered defense (service limits, budget alerts, Budget Actions) pairs per-service precision with an account-wide backstop.
3. Service-specific limits are the primary control because they halt operations proactively. Budget Actions are reactive and cannot stop already-running compute.
4. Always pass `--notifications-with-subscribers` when creating budgets via the AWS CLI so alerts are actually delivered.
5. The companion script [`scripts/aws_cost_limits.py`](https://github.com/BenchBox-dev/BenchBox/blob/v0.6.0/scripts/aws_cost_limits.py) automates setup for Redshift Serverless, Athena, EMR Serverless, and Lambda.

**Next steps**:

- Review current service limits with `python scripts/aws_cost_limits.py --list`.
- Configure limits sized to your scale factor before your next benchmark run.
- Share additional AWS services you want covered by [opening an issue](https://github.com/BenchBox-dev/BenchBox/issues).

**Next in series**: [GCP cost controls for BigQuery benchmarking](02-gcp-bigquery-cost-controls.md) covers `maximum_bytes_billed`, daily custom quotas, and BigQuery Editions for predictable benchmark costs.

---

## References

[^1]: [Amazon Redshift Pricing](https://aws.amazon.com/redshift/pricing/), AWS. RPU-hour pricing, per-second billing with 60-second minimum.

[^2]: [Amazon Athena Pricing](https://aws.amazon.com/athena/pricing/), AWS. $5/TB scanned, 10 MB minimum per query (standard and federated), Parquet scan savings up to 75%.

[^3]: [Amazon EMR Pricing](https://aws.amazon.com/emr/pricing/), AWS. EMR Serverless illustrative US East rates: $0.052624/vCPU-hour, $0.0057785/GB-hour, 1-minute minimum.

[^4]: [Choosing an AWS Free Tier plan](https://docs.aws.amazon.com/awsaccountbilling/latest/aboutv2/free-tier-plans.html), AWS. Free Plan ($200 credits over 6 months: $100 sign-up + up to $100 activities) automatically upgrades to Paid Plan on joining an AWS Organization.

[^5]: [Budget Controls for AWS](https://github.com/awslabs/budget-controls-for-aws), AWS Labs. Supports EC2, RDS Aurora, SageMaker, and OpenSearch.

[^6]: [Cloud Custodian](https://cloudcustodian.io/), CNCF. Policy engine for 200+ AWS resource types.

[^7]: [cloud-nuke](https://github.com/gruntwork-io/cloud-nuke), Gruntwork. CLI tool for bulk-deleting resources in test accounts.

[^8]: [create-usage-limit, AWS CLI](https://docs.aws.amazon.com/cli/latest/reference/redshift-serverless/create-usage-limit.html), AWS. Breach action options: `log`, `emit-metric`, `deactivate`.

[^9]: [Configure data usage controls, Amazon Athena](https://docs.aws.amazon.com/athena/latest/ug/workgroups-setting-control-limits-cloudwatch.html), AWS. `BytesScannedCutoffPerQuery` per-query cutoff, 10 MB minimum.

---

*Questions or feedback? [Open an issue](https://github.com/BenchBox-dev/BenchBox/issues) or join the discussion.*
