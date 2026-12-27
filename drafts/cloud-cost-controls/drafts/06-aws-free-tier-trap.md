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

> When "free" is not free: AWS's post-July 2025 Free Plan, automatic upgrade to Paid on joining AWS Organizations, analytics services without free allowances, and idle resources that keep billing.

**TL;DR**: AWS accounts created on or after July 15, 2025 choose a Free Plan (up to $200 in credits over 6 months) or a Paid Plan, not the legacy 12-month Free Tier. Joining an AWS Organization upgrades a Free Plan account to Paid immediately, core AWS analytics services carry no always-free compute tier, and idle NAT Gateways, public IPv4 addresses, EBS volumes, and CloudWatch Logs bill continuously until deleted.

*For the three-layer model and cross-cloud matrix, see the [series introduction](00-series-intro.md). For Redshift Serverless, Athena, EMR Serverless, and AWS Budget CLI commands, see [Post 1](01-aws-cost-controls-analytics-benchmarks.md).*

---

## Check your AWS plan before joining an Organization

New AWS accounts created on or after **July 15, 2025** no longer get the legacy 12-month Free Tier. Instead, sign-up offers two plans[^1][^3]:

- **Free Plan**: Up to **$200 in Free Tier credits over 6 months** ($100 at sign-up plus up to $100 for completing qualifying activities). To block unexpected overages, Free Plan accounts close after 6 months or once credits run out unless you upgrade to Paid (check current AWS closure grace-period rules before relying on stored data)[^1][^3].
- **Paid Plan**: Pay-as-you-go billing from day one with full service access and no automatic spend cap.

| Account Scenario | Plan and Credit Status |
| --- | --- |
| New standalone Free Plan account | Up to $200 credits over 6 months; closes when credits or window end unless upgraded[^1][^3] |
| Free Plan account joining an AWS Organization | **Automatically upgraded to Paid Plan** upon joining[^3] |
| New member account created in an Organization | Starts on a **Paid Plan** billed to the management (payer) account |
| Pre-July 15, 2025 legacy account | Check **Billing > Free Tier** and **Credits** in the console for remaining allowances[^1] |

### Budget for Paid billing when joining an Organization

Inviting a standalone Free Plan account into an AWS Organization for consolidated billing upgrades it to a Paid Plan immediately[^3], removing the Free Plan spend cap. For legacy accounts inside an Organization, Free Tier allowances aggregate across the entire Organization rather than per member account[^1][^2]. An account that leaves an AWS Organization never regains a Free Plan or Free Tier window[^3].

### Move benchmarks out of the management account

Service Control Policies (SCPs) apply to member accounts only; they do **not** restrict users or roles in the Organization management account[^4]. Run benchmarks in a dedicated member account so IAM policies and SCPs work together and teardown is unambiguous.

---

## Expect analytics compute to bill from query one

Core AWS analytics compute services carry no standalone always-free tier:

| Service | Standalone Free Allowance | Illustrative Paid / Credit Rate |
| --- | --- | --- |
| Amazon Athena | **None** | $5/TB scanned, 10 MB minimum per query[^5] |
| Amazon EMR / EMR Serverless | **None** | EMR fee + EC2, or vCPU/GB per-second charges[^6] |
| AWS Glue ETL / Interactive Sessions | **None** | $0.44 per Data Processing Unit (DPU) hour[^7] |
| AWS Glue Data Catalog | First 1M objects/requests (Always Free) | Metadata only; query engines still bill |
| Amazon Redshift Serverless | Promotional trial when eligible (verify current terms) | RPU-hour billing (60s minimum) after trial |

Configure Layer 1 caps on Redshift Serverless, Athena, and EMR Serverless using the CLI commands in [Post 1](01-aws-cost-controls-analytics-benchmarks.md).

### Lower idle timeouts on Glue interactive sessions

Glue interactive sessions default to multiple Data Processing Units (DPUs) at $0.44/DPU-hour[^7]. A 5-DPU Spark session bills **$2.20/hour** while open: 8 hours costs $17.60, and a forgotten 24-hour session burns $52.80. Lower the idle timeout and terminate sessions explicitly when finished.

---

## Delete four AWS resources that bill while idle

Supporting infrastructure keeps billing long after queries stop (illustrative US list rates):

- **NAT Gateways (routes outbound traffic for private subnets)**: $0.045/hour even at zero traffic plus $0.045/GB processed (~**$33/month** per forgotten gateway)[^8]. Delete test NAT Gateways and use free VPC Gateway Endpoints (private S3 and DynamoDB routes that bypass NAT).
- **Public IPv4 and Elastic IPs (reserved public IPv4 addresses)**: Billed at $0.005/IP-hour since February 2024 whether attached or idle (**~$3.65/month** each, or ~$18/month for 5 forgotten EIPs)[^8]. Release Elastic IPs immediately when terminating instances.
- **EBS block-storage volumes and snapshots**: A stopped EC2 instance stops compute billing, while its EBS volumes (for example, 100 GB `gp3` SSD at ~$0.08/GB-month = ~$8/month) and independent snapshots keep billing[^9]. Enable `DeleteOnTermination` on ephemeral benchmark volumes and prune snapshots (likewise delete S3 staging datasets; ~230 GB of TPC-H SF 1000 Parquet costs ~$5.29/month at $0.023/GB-month[^11]).
- **CloudWatch Logs**: Log groups default to `Never expire` (~$0.03/GB-month stored after free allowance; 100 GB/month over 6 months reaches ~$18/month)[^10]. Set 7-to-30-day retention on benchmark log groups.

---

## Run this five-step AWS account pre-flight

1. **Run benchmarks in a dedicated member account** so SCPs apply and costs stay isolated.
2. **Create a $1 spend alert with email notifications**: run the `aws budgets create-budget` command from [Post 1](01-aws-cost-controls-analytics-benchmarks.md) with `"Amount": "1"` and `--notifications-with-subscribers` so any unexpected charge emails you immediately.
3. **Tag every benchmark resource**: apply `Environment=benchmark`, `Project=tpch-sf10`, `Owner=you@example.com`, and `AutoDelete=7d` to drive Cost Explorer filtering and cleanup scripts.
4. **Audit weekly for orphaned resources**:

```bash
# Unassociated Elastic IPs, unattached EBS volumes, infinite CloudWatch logs, active NAT Gateways
aws ec2 describe-addresses --query "Addresses[?AssociationId==null]"
aws ec2 describe-volumes --filters "Name=status,Values=available"
aws logs describe-log-groups --query "logGroups[?retentionInDays==null]"
aws ec2 describe-nat-gateways --filter "Name=state,Values=available"
```

5. **Wipe sandbox accounts with dry-run teardown tools**: tools like **cloud-nuke** (Gruntwork) and **aws-nuke** (ekristen fork) clear forgotten resources across dedicated test accounts. Always review dry-run output before deleting, and never run them on production accounts.

Before launching BenchBox against Redshift Serverless, Athena, or EMR Serverless, apply Post 1's usage limits, preview locally (`benchbox run --platform redshift --benchmark tpch --scale 1 --dry-run ./preview`), and pass `--acknowledge-billable-platform` intentionally.

---

## Verify your account plan and regional rates

- AWS Free Plan credit amounts, qualifying activities, and list rates change over time; verify your active plan in the AWS Billing console.
- Examples exclude private enterprise discounts or Savings Plans, and member-account SCP guidance assumes an AWS Organization.

*Return to the [series introduction](00-series-intro.md) for the cross-cloud comparison matrix, or jump to [Post 1](01-aws-cost-controls-analytics-benchmarks.md) for AWS analytics service caps.*

---

## References

[^1]: [AWS Free Tier](https://aws.amazon.com/free/) and [AWS Free Tier FAQs](https://aws.amazon.com/free/free-tier-faqs/), AWS. Post-July 15, 2025 Free Plan ($200 credits over 6 months) and legacy console lookup.
[^2]: [AWS Organizations User Guide](https://docs.aws.amazon.com/organizations/latest/userguide/orgs_introduction.html), AWS. Consolidated billing and organization account structure.
[^3]: [Choosing an AWS Free Tier plan](https://docs.aws.amazon.com/awsaccountbilling/latest/aboutv2/free-tier-plans.html), AWS. Free Plan closure rules and automatic upgrade to Paid Plan upon joining AWS Organizations.
[^4]: [Service control policies (SCPs)](https://docs.aws.amazon.com/organizations/latest/userguide/orgs_manage_policies_scps.html), AWS. SCPs do not apply to the management account.
[^5]: [Amazon Athena Pricing](https://aws.amazon.com/athena/pricing/), AWS. $5/TB scanned, 10 MB minimum per query.
[^6]: [Amazon EMR Pricing](https://aws.amazon.com/emr/pricing/), AWS. Per-second billing for EMR and EMR Serverless.
[^7]: [AWS Glue Pricing](https://aws.amazon.com/glue/pricing/), AWS. $0.44/DPU-hour for ETL and interactive sessions.
[^8]: [Amazon VPC Pricing](https://aws.amazon.com/vpc/pricing/), AWS. NAT Gateway hourly/data processing fees ($0.045/hr, $0.045/GB) and $0.005/IP-hour public IPv4 pricing since February 2024.
[^9]: [Amazon EBS Pricing](https://aws.amazon.com/ebs/pricing/), AWS. Provisioned storage (~$0.08/GB-month `gp3`) and snapshot billing independent of EC2 instance state.
[^10]: [Amazon CloudWatch Pricing](https://aws.amazon.com/cloudwatch/pricing/), AWS. Log storage (~$0.03/GB-month) and retention policies.
[^11]: [Amazon S3 Pricing](https://aws.amazon.com/s3/pricing/), AWS. S3 Standard storage (~$0.023/GB-month).

---

*Questions or feedback? [Open an issue](https://github.com/BenchBox-dev/BenchBox/issues) or join the discussion.*
