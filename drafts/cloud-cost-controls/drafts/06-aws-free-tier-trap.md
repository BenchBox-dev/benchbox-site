---
blogpost: true
date: [TODO: set on publication]
author: Joe Harris
series: cloud-cost-controls
post_number: 6
type: tutorial
tags:
  - aws
  - cloud-cost-controls
  - free-tier
  - organizations
  - benchmarking
meta_description: "How AWS's $200 / 6-month Free Plan works, why joining AWS Organizations upgrades accounts to Paid, and which analytics and idle resources bill from day one."
hold: "Time-sensitive AWS Free Plan credit terms, service pricing, and Organizations billing rules must be verified against live AWS documentation before 2027 publication."
---

# The AWS Free Tier trap

*Part 6 of the Cloud Cost Controls for Benchmarking series*

> When "free" is not free: AWS's $200 / 6-month Free Plan, automatic upgrade to Paid on joining AWS Organizations, analytics services without free allowances, and idle resources that keep billing.

**TL;DR**: AWS's new-account Free Plan offers up to $200 in credits over 6 months ($100 at sign-up plus up to $100 for completing qualifying activities), and closes after 6 months or when credits run out unless you upgrade. Joining an AWS Organization automatically upgrades a Free Plan account to a Paid Plan. Most analytics services (Athena, EMR, Glue ETL) carry no standalone free-forever compute tier, and forgotten NAT Gateways, public IPv4 addresses, EBS volumes, and CloudWatch Logs bill even when your benchmark sits idle.

*For series methodology, pricing scope, and cross-platform comparison, see the [series introduction](00-series-intro.md).*

---

## How the AWS Free Plan actually works

"I opened a fresh AWS account for benchmarking, so I am covered by a year of Free Tier, right?"

Not under AWS's current sign-up model.

New AWS customers now choose between a **Free Plan** and a **Paid Plan** at sign-up[^1][^3]:

- **Free Plan**: Grants **up to $200 in Free Tier credits over 6 months**, split into **$100 at sign-up** plus **up to $100 for completing qualifying AWS activities** (such as launching selected services or setting up budgets)[^1]. The Free Plan prevents unexpected credit-card overages by closing after 6 months or once your credits are exhausted, unless you upgrade to a Paid Plan[^3].
- **Paid Plan**: Standard pay-as-you-go billing from day one, with access to all AWS services and no automatic spend cap.

| Account Scenario | Free Plan / Credit Status |
| --- | --- |
| New standalone account on Free Plan | Up to $200 credits ($100 sign-up + up to $100 activities) for 6 months; closes when credits or 6 months end unless upgraded[^1][^3] |
| Free Plan account that joins an AWS Organization | **Automatically upgraded to Paid Plan** upon joining the Organization[^3] |
| New member account created inside an AWS Organization | Starts on a **Paid Plan** billed to the management (payer) account |
| Older account created before the Free Plan model | Check the **Credits** and **Free Tier** pages in the AWS Billing console for any remaining legacy allowances[^1] |

### Joining an Organization upgrades Free Plan to Paid

If you create a standalone Free Plan account and later invite it into your company or personal AWS Organization for consolidated billing, AWS **automatically upgrades that account to a Paid Plan**[^3]. The Free Plan's automatic spend cutoff disappears the moment the account joins the Organization.

For legacy accounts that still carry older Free Tier usage allowances inside an AWS Organization, AWS aggregates usage across all accounts under the payer (management) account rather than giving each member account an independent allowance[^1][^2]. Leaving an AWS Organization never resets or creates a new Free Tier window[^3].

### Management accounts cannot use SCPs

One structural AWS Organizations rule catches many solo benchmark runners: **Service Control Policies (SCPs) do not apply to users or roles in the management account**[^4]. They restrict member accounts only.

If you run benchmarks directly inside your management account, SCP guardrails cannot block expensive regions or instance families. Create a dedicated **member account** for benchmark workloads so you get clean cost attribution, easier teardown, and both IAM and SCP enforcement.

---

## Analytics services burn credits or bill from day one

Another common misconception: "My analytics benchmarks should fit inside AWS Free Tier."

Core AWS analytics compute services have **no standalone always-free compute allowance**:

| Service | Standalone Free Allowance | Illustrative Paid / Credit Rate |
| --- | --- | --- |
| Amazon Athena | **None** | $5/TB scanned, 10 MB minimum per query[^5] |
| Amazon EMR / EMR Serverless | **None** | EMR fee + EC2 or vCPU/memory per-second charges[^6] |
| AWS Glue ETL / Interactive Sessions | **None** | $0.44/DPU-hour[^7] |
| AWS Glue Data Catalog | First 1M objects stored/requests (Always Free) | Metadata only; query engines still bill |
| Amazon Redshift Serverless | Separate promotional trial credits when eligible | RPU-hour billing (60-second minimum) after trial |

On a Paid Plan (including any Organizations member account), every query bills real money immediately. Even on a standalone Free Plan, analytics runs burn through $100 of sign-up credits far faster than expected:

### Athena: no daily aggregate cap

Athena charges $5/TB scanned with no daily aggregate budget limit:

- One full scan of a 100 GB uncompressed table: `100 GB * $0.005/GB = $0.50`
- A 100-query debugging loop: **$50 gone** in minutes (half of your $100 sign-up credit, or $50 on your card in a Paid account)

**Mitigation**: Enforce `BytesScannedCutoffPerQuery` on a dedicated `benchmarks` workgroup and store datasets in partitioned Parquet format (see [Post 1](01-aws-cost-controls-analytics-benchmarks.md)).

### EMR: dual service and compute charges

EMR is not just EC2. Standard EMR charges both an EMR service fee and underlying EC2 instance fees, while EMR Serverless charges per vCPU-hour and GB-hour with a 1-minute minimum[^6]. Always set `--maximum-capacity` on EMR Serverless applications before running benchmarks.

### Glue interactive sessions

Glue interactive sessions default to multiple DPUs at $0.44/DPU-hour[^7]. A 5-DPU Spark session costs **$2.20/hour** while active; leaving sessions open across an 8-hour workday burns **$17.60**, and a full forgotten 24 hours burns **$52.80**. Lower the idle timeout and terminate sessions explicitly when done.

---

## Resources that keep billing when your benchmark is idle

Even after you stop running queries, supporting AWS infrastructure continues accruing charges until deleted.

### NAT Gateway: the most expensive idle resource

- Illustrative US rate: **$0.045/hour** even with zero traffic, plus **$0.045/GB** processed
- One forgotten idle NAT Gateway: **~$32.85/month**

**Mitigation**: Delete NAT Gateways when tearing down test VPCs, and use free Gateway VPC Endpoints for S3 and DynamoDB traffic instead of routing object-store reads through NAT.

### Public IPv4 and Elastic IPs (billed since February 2024)

Since February 2024, AWS bills **$0.005 per IP per hour** for **all public IPv4 addresses**, whether attached to a running EC2 instance or unassociated[^8]:

- 1 Elastic IP: **~$3.65/month**
- 5 forgotten Elastic IPs: **~$18.25/month**

**Mitigation**: Release Elastic IPs immediately when terminating benchmark instances, and prefer IPv6 or private subnets where feasible.

### EBS volumes and snapshots on stopped instances

Stopping an EC2 instance stops compute billing, **not** storage billing[^9]:

- EBS volumes (for example, 100 GB `gp3` at ~$0.08/GB-month = ~$8/month) continue billing until deleted.
- EBS snapshots continue billing independently even after their source volume is deleted.

**Mitigation**: Enable `DeleteOnTermination` on ephemeral benchmark root/data volumes and prune test snapshots after runs.

### CloudWatch Logs: infinite retention by default

Log groups default to **Never expire**. Even modest ingestion accumulates month after month at ~$0.03/GB-month stored (after any free ingestion allowance).

- 100 GB/month retained for 6 months: 600 GB stored = **~$18/month** in log storage alone.

**Mitigation**: Set explicit 7-day to 30-day retention policies on every benchmark log group.

---

## Concrete cost examples

| Forgotten Scenario | Quick Math (Illustrative US List Rates) | Monthly / Run Impact |
| --- | --- | --- |
| Idle NAT Gateway | `$0.045/hr * 730 hr` + 10 GB processed | **~$33/month** |
| Athena 100-query debug loop | `100 queries * 100 GB * $0.005/GB` | **$50 per loop** |
| RDS `db.t3.micro` with Multi-AZ checked | Multi-AZ standby doubles instance + storage cost | **~$25/month** |
| 5 unassociated Elastic IPs | `5 * $0.005/hr * 730 hr` | **~$18/month** |
| TPC-H SF1000 Parquet left in S3 | `~230 GB * $0.023/GB-month` | **~$5.29/month** |

---

## Five-step prevention checklist

### 1. Use a dedicated member account

Create a member account in your AWS Organization specifically for benchmarks so SCPs apply, costs stay isolated, and cleanup is unambiguous.

### 2. Create a $1 spend alert with email notifications immediately

Always pass `--notifications-with-subscribers`; calling `aws budgets create-budget` without it creates a silent budget that sends no email:

```bash
aws budgets create-budget \
  --account-id "$ACCOUNT_ID" \
  --budget '{
    "BudgetName": "ZeroSpendAlert",
    "BudgetLimit": {"Amount": "1", "Unit": "USD"},
    "BudgetType": "COST",
    "TimeUnit": "MONTHLY"
  }' \
  --notifications-with-subscribers '[
    {
      "Notification": {
        "NotificationType": "ACTUAL",
        "ComparisonOperator": "GREATER_THAN",
        "Threshold": 100,
        "ThresholdType": "PERCENTAGE"
      },
      "Subscribers": [
        {"SubscriptionType": "EMAIL", "Address": "you@example.com"}
      ]
    }
  ]'
```

### 3. Tag every benchmark resource

| Tag Key | Example Value | Purpose |
| --- | --- | --- |
| `Environment` | `benchmark` | Isolate benchmark spend in Cost Explorer |
| `Project` | `tpch-sf10` | Attribute spend to a specific suite |
| `Owner` | `you@example.com` | Clarify ownership before cleanup |
| `AutoDelete` | `7d` | Drive scheduled teardown scripts |

### 4. Audit weekly for orphaned resources

```bash
# Unassociated Elastic IPs
aws ec2 describe-addresses --query "Addresses[?AssociationId==null]"

# Unattached EBS volumes
aws ec2 describe-volumes --filters "Name=status,Values=available"

# CloudWatch log groups with infinite retention
aws logs describe-log-groups --query "logGroups[?retentionInDays==null]"

# Active NAT Gateways
aws ec2 describe-nat-gateways --filter "Name=state,Values=available"
```

### 5. Use teardown tooling in sandbox accounts

Tools like **cloud-nuke** (Gruntwork) and **aws-nuke** (ekristen fork) wipe forgotten resources across dedicated test accounts. Always inspect their dry-run output before executing deletions, and never point them at a production account.

---

## Analytics-specific next step

Assume every AWS analytics benchmark bills from query one. Before launching BenchBox against Redshift Serverless, Athena, or EMR Serverless, apply the Layer 1 usage limits from [Post 1 (AWS cost controls for analytics benchmarks)](01-aws-cost-controls-analytics-benchmarks.md), preview locally with `benchbox run --dry-run ./preview`, pass `--acknowledge-billable-platform` intentionally, and delete S3 staging datasets when finished.

---

## Limitations

- AWS Free Plan credit amounts, qualifying activities, and regional list prices change over time; verify your account's active plan on the AWS Billing console's Free Tier and Credits pages before relying on credits.
- List-price examples exclude Enterprise Discount Programs, Savings Plans, and private pricing agreements.
- Member-account and SCP recommendations assume access to an AWS Organization.

---

## Conclusions

**Key takeaways**:

1. **Know your actual AWS plan**: New accounts start on a $200 / 6-month Free Plan ($100 sign-up + up to $100 activities) or a Paid Plan, not an open-ended 12-month shield.
2. **Joining AWS Organizations upgrades Free Plan to Paid**: Budget for pay-as-you-go charges the moment an account enters an Organization.
3. **Management accounts bypass SCPs**: Run benchmarks in a dedicated member account.
4. **Analytics services lack always-free compute**: Athena, EMR, and Glue ETL burn credits or dollars from the first run.
5. **Hunt idle infrastructure**: Delete NAT Gateways, release Elastic IPs, remove orphaned EBS volumes, and set CloudWatch log retention.

---

## Series summary

This post wraps up our six-part Cloud Cost Controls for Benchmarking series:

1. **AWS**: Redshift Serverless usage limits, Athena per-query byte caps, EMR Serverless max capacity, and Budget Actions.
2. **GCP**: BigQuery `maximum_bytes_billed` via `bq`/Python `QueryJobConfig`, `QueryUsagePerDay` custom quotas, BigQuery Editions, and Pub/Sub automation.
3. **Snowflake**: 60-second auto-suspend, statement timeouts, daily/monthly warehouse and account resource monitors, and Snowflake Budgets.
4. **Databricks**: Enforced cluster policies, Jobs Compute, spot instance pools, and dual billing where budgets only alert.
5. **Azure**: Synapse Dedicated 1-hour billing minimum and pause/resume, Synapse Serverless TB limits, Fabric capacity suspension, and Action Group automation.
6. **AWS Free Tier**: The $200 / 6-month Free Plan, Organizations Paid upgrade, analytics billing reality, and idle-resource audits.

Across every cloud, the rule holds: put hard limits at the service layer first, add aggregate alerts second, and never rely on a free tier or an alert-only budget to protect an unattended benchmark run.

---

## References

[^1]: [AWS Free Tier](https://aws.amazon.com/free/) and [AWS Free Tier FAQs](https://aws.amazon.com/free/free-tier-faqs/), AWS. Free Plan up to $200 credits ($100 sign-up + up to $100 activities) over 6 months; legacy account lookup via Billing console Credits page.

[^2]: [AWS Organizations User Guide](https://docs.aws.amazon.com/organizations/latest/userguide/orgs_introduction.html), AWS. Consolidated billing and organization account structure.

[^3]: [Choosing an AWS Free Tier plan](https://docs.aws.amazon.com/awsaccountbilling/latest/aboutv2/free-tier-plans.html), AWS. Free Plan 6-month / credit closure rules and automatic upgrade to Paid Plan upon joining AWS Organizations.

[^4]: [Service control policies (SCPs)](https://docs.aws.amazon.com/organizations/latest/userguide/orgs_manage_policies_scps.html), AWS. SCPs do not apply to the management account.

[^5]: [Amazon Athena Pricing](https://aws.amazon.com/athena/pricing/), AWS. $5/TB scanned, 10 MB minimum per query.

[^6]: [Amazon EMR Pricing](https://aws.amazon.com/emr/pricing/), AWS. Per-second billing for EMR and EMR Serverless.

[^7]: [AWS Glue Pricing](https://aws.amazon.com/glue/pricing/), AWS. $0.44/DPU-hour for ETL and interactive sessions.

[^8]: [Amazon VPC Pricing](https://aws.amazon.com/vpc/pricing/), AWS. NAT Gateway hourly/data processing fees and $0.005/IP/hour public IPv4 pricing since February 2024.

[^9]: [Amazon EBS Pricing](https://aws.amazon.com/ebs/pricing/), AWS. Provisioned storage and snapshot billing independent of EC2 instance state.

---

*Questions or feedback? [Open an issue](https://github.com/BenchBox-dev/BenchBox/issues) or join the discussion.*
