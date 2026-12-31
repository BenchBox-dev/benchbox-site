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

AWS replaced its 12-month Free Tier with a $200, 6-month Free Plan in July 2025, and joining an AWS Organization upgrades that account to Paid immediately.

**TL;DR**: New AWS accounts pick a Free Plan ($200 credits over 6 months, capped) or a Paid Plan. Joining an AWS Organization switches a Free Plan account to Paid, analytics compute carries no standalone always-free tier, and idle NAT Gateways, public IPv4 addresses, EBS volumes, and CloudWatch Logs bill continuously.

*For AWS analytics service caps, see [Post 1](01-aws-cost-controls-analytics-benchmarks.md); for the cross-cloud table, see the [series introduction](00-series-intro.md).*

---

## Check your AWS plan before joining an Organization

Accounts created on or after **July 15, 2025** pick either a Free Plan ($100 sign-up credit plus up to $100 from qualifying activities, capped at 6 months or credit exhaustion) or a pay-as-you-go Paid Plan[^1][^3]:

| Account Scenario | Plan and Credit Status |
| --- | --- |
| New standalone Free Plan account | Up to $200 credits over 6 months; closes when credits or window end unless upgraded (with a 90-day post-expiry recovery window to reopen by upgrading)[^1][^3] |
| Free Plan account joining an AWS Organization | **Automatically upgraded to Paid Plan** upon joining (accepting the Organization invite)[^3] |
| New member account created in an Organization | Starts on a **Paid Plan** billed to the management account |
| Pre-July 15, 2025 legacy account | Check **Billing > Free Tier** and **Credits** in the console; legacy org allowances aggregate across the Organization[^1][^2] |

An account that leaves an AWS Organization never regains a Free Plan or Free Tier window[^3]. Using a dedicated member account for benchmarks is therefore a **Paid-plan choice**: it lets Service Control Policies (SCPs) restrict even the member account's root user (whereas SCPs never apply to the management account)[^4], at the cost of removing the Free Plan spend cap.

---

## Expect analytics compute to bill from query one

Core AWS analytics services carry no standalone always-free compute allowance:

| Service | Standalone Free Allowance | Illustrative Paid / Credit Rate |
| --- | --- | --- |
| Amazon Athena | **None** | $5/TB scanned, 10 MB minimum per query[^5] |
| Amazon EMR / EMR Serverless | **None** | EMR fee + EC2, or vCPU/GB per-second charges[^6] |
| AWS Glue ETL / Interactive Sessions | **None** | $0.44 per Data Processing Unit (DPU) hour[^7] |
| AWS Glue Data Catalog | First 1M objects/requests (Always Free) | Metadata only; query engines still bill |
| Amazon Redshift Serverless | Promotional trial when eligible (verify current terms) | RPU-hour billing (60s minimum) after trial |

Configure Layer 1 caps on Redshift Serverless, Athena, and EMR Serverless using [Post 1](01-aws-cost-controls-analytics-benchmarks.md).

### Lower idle timeouts on Glue interactive sessions

Glue interactive sessions default to multiple Data Processing Units (DPUs) at $0.44/DPU-hour[^7]. A 5-DPU Spark session bills **$2.20/hour** while open: 8 hours costs $17.60, and a forgotten 24-hour session burns $52.80. Lower the idle timeout and terminate sessions explicitly when done.

---

## Delete four AWS resources that bill while idle

Supporting infrastructure keeps billing after queries stop (illustrative US list rates):

- **NAT Gateways** (outbound routing for private subnets): $0.045/hour even at zero traffic plus $0.045/GB processed (~**$33/month** per forgotten gateway)[^8]. Delete test NAT Gateways and use free VPC Gateway Endpoints for S3 and DynamoDB.
- **Public IPv4 and Elastic IPs**: $0.005/IP-hour since February 2024 whether attached or idle (**~$3.65/month** each)[^8]. Release Elastic IPs when terminating instances.
- **EBS volumes and snapshots**: Stopping an EC2 instance stops compute billing while its EBS volumes (for example, 100 GB `gp3` at ~$0.08/GB-month = ~$8/month) and independent snapshots keep billing[^9]. Enable `DeleteOnTermination` on benchmark volumes and delete S3 staging buckets after runs[^11].
- **CloudWatch Logs**: Ingestion bills separately (~$0.50/GB ingested after the free allowance), while stored compressed logs default to `Never expire` (~$0.03/GB-month)[^10]. Set 7-to-30-day retention on benchmark log groups.

---

## Run this five-step AWS account pre-flight

1. **Choose standalone Free Plan or Paid member account deliberately**: stay standalone if you want the Free Plan cap (up to $200 in credits); use a Paid member account if you need Organization SCPs.
2. **Create a dedicated low-threshold spend alert**: give it its own budget name (`FreeTierSpendAlert`). Set `"IncludeCredit": false` to track gross usage **before** promotional credits are deducted (leave credits included when you want the budget to reflect their offset). A $1 monthly budget with a 1% threshold alerts above **$0.01** of tracked spend, subject to AWS billing-data delay (budget emails are not instantaneous):

```bash
aws budgets create-budget \
    --account-id "$ACCOUNT_ID" \
    --budget '{
      "BudgetName": "FreeTierSpendAlert",
      "BudgetLimit": {"Amount": "1", "Unit": "USD"},
      "BudgetType": "COST",
      "TimeUnit": "MONTHLY",
      "CostTypes": {"IncludeCredit": false}
    }' \
    --notifications-with-subscribers '[{
      "Notification": {
        "NotificationType": "ACTUAL",
        "ComparisonOperator": "GREATER_THAN",
        "Threshold": 1,
        "ThresholdType": "PERCENTAGE"
      },
      "Subscribers": [{"SubscriptionType": "EMAIL", "Address": "you@example.com"}]
    }]'
```

3. **Tag every benchmark resource** (`Environment=benchmark`, `Project=tpch-sf10`, `Owner=you@example.com`). Remember that tags like `AutoDelete=7d` are metadata for your own cleanup scripts; AWS does not delete tagged resources automatically.
4. **Audit weekly for orphaned resources**:

```bash
aws ec2 describe-addresses --query "Addresses[?AssociationId==null]"
aws ec2 describe-volumes --filters "Name=status,Values=available"
aws logs describe-log-groups --query "logGroups[?retentionInDays==null]"
aws ec2 describe-nat-gateways --filter "Name=state,Values=available"
```

5. **Wipe dedicated sandbox accounts with dry-run teardown tools**: tools like **cloud-nuke** (Gruntwork) and **aws-nuke** (ekristen fork) clear forgotten resources in disposable test accounts. Always review dry-run output first, and never run them on production accounts.

Verify your active plan and regional rates in the AWS Billing console before applying [Post 1](01-aws-cost-controls-analytics-benchmarks.md)'s service caps and running BenchBox.

---

## References

[^1]: [AWS Free Tier](https://aws.amazon.com/free/) and [AWS Free Tier FAQs](https://aws.amazon.com/free/free-tier-faqs/), AWS. Post-July 15, 2025 Free Plan ($200 credits over 6 months), 90-day post-expiry recovery window, and legacy console lookup.
[^2]: [AWS Organizations User Guide](https://docs.aws.amazon.com/organizations/latest/userguide/orgs_introduction.html), AWS. Consolidated billing and organization account structure.
[^3]: [Choosing an AWS Free Tier plan](https://docs.aws.amazon.com/awsaccountbilling/latest/aboutv2/free-tier-plans.html), AWS. Free Plan closure rules and automatic upgrade to Paid Plan upon joining AWS Organizations.
[^4]: [Service control policies (SCPs)](https://docs.aws.amazon.com/organizations/latest/userguide/orgs_manage_policies_scps.html), AWS. SCPs apply to member accounts (including root users) and do not apply to the management account.
[^5]: [Amazon Athena Pricing](https://aws.amazon.com/athena/pricing/), AWS. $5/TB scanned, 10 MB minimum per query.
[^6]: [Amazon EMR Pricing](https://aws.amazon.com/emr/pricing/), AWS. Per-second billing for EMR and EMR Serverless.
[^7]: [AWS Glue Pricing](https://aws.amazon.com/glue/pricing/), AWS. $0.44/DPU-hour for ETL and interactive sessions.
[^8]: [Amazon VPC Pricing](https://aws.amazon.com/vpc/pricing/), AWS. NAT Gateway hourly/data fees ($0.045/hr, $0.045/GB) and $0.005/IP-hour public IPv4 pricing since February 2024.
[^9]: [Amazon EBS Pricing](https://aws.amazon.com/ebs/pricing/), AWS. Provisioned storage (~$0.08/GB-month `gp3`) and snapshot billing independent of EC2 state.
[^10]: [Amazon CloudWatch Pricing](https://aws.amazon.com/cloudwatch/pricing/), AWS. Ingestion (~$0.50/GB) vs compressed log storage (~$0.03/GB-month) and retention policies.
[^11]: [Amazon S3 Pricing](https://aws.amazon.com/s3/pricing/), AWS. S3 Standard storage (~$0.023/GB-month).
