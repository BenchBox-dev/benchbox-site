---
blogpost: true
date: February 18, 2026
author: Joe Harris
tags: cloud, pricing, analytics
meta_description: "Free ingress, cheap storage, 18x egress markup. The asymmetry is intentional."
---

# The Egress Tax: how cloud providers engineer data gravity

Free ingress, cheap storage, 18x egress markup. The asymmetry is intentional.

> [!NOTE]
> **Originally published on Oxbow Research**
>
> I first published this article on Oxbow Research on February 18, 2026. I’ve [retired Oxbow Research](https://joeharris76.com/2026/12/retiring-oxbow-research.html) and moved my writing about benchmarking and analytics to the BenchBox blog. This article reflects what was known at the time. The prices and transfer policies below are historical, not current quotes.

**TL;DR**: Cloud egress is priced at 18-24x wholesale cost to create switching costs, not recover bandwidth expenses. But internet egress is only part of the story: the cross-AZ and cross-region charges baked into every HA deployment and pipeline run are continuous and often larger. The hyperscalers' offer to waive egress only applies if you fully close your account. Design for locality, negotiate egress into contracts, and budget for intra-cloud transfer as a line item.

![Data flows from a server through a toll gate.](./images/oxbow-egress-tax.png)

<span id="§the-economics-of-data-gravity"></span>

## The economics of data gravity

Move 1 TB of data into AWS: free. Move it out: $90. The actual cost of that bandwidth to the provider? Roughly $0.005/GB, based on wholesale transit pricing<span id="footnote-anchor-1"></span><sup>[1](#footnote-1)</sup>.

That's an 18x markup. Not 2x, not 5x. Eighteen times the actual cost.

| Direction | AWS | GCP | Azure | Wholesale |
| --- | --- | --- | --- | --- |
| Ingress (in) | Free | Free | Free | ∼$0.005/GB |
| Egress (out) | $0.09/GB | $0.12/GB | $0.087/GB | ∼$0.005/GB |
| Markup | ∼18x | ∼24x | ∼17x | n/a |

I don't think this is price gouging in the traditional sense. It's something more deliberate: egress fees are designed to create switching costs. The "roach motel" model of cloud economics: data checks in but doesn't check out.

---

<span id="§what-data-gravity-means"></span>

### What data gravity means

The concept of "data gravity" was coined by Dave McCrory in 2010<span id="footnote-anchor-2"></span><sup>[2](#footnote-2)</sup>. The basic insight: data attracts applications, services, and more data. The larger your dataset, the harder it becomes to move, not because of technical limitations but because of the ecosystem that forms around it.

In my mental model, teams hit a "gravity threshold" somewhere between 10 TB and 100 TB. Below that, migration is annoying but feasible. Above it, the conversation shifts from "should we move?" to "can we afford to move?"

<span id="§the-math-of-switching-costs"></span>

### The math of switching costs

**Example: 100 TB analytics workload**

| Action | AWS Cost | Transfer Time (1 Gbps) |
| --- | --- | --- |
| Move data in | $0 | ∼10 days |
| Move data out | $9,000 | ∼10 days |
| Monthly S3 storage | ∼$2,300 | n/a |

The egress cost equals roughly 4 months of storage. That's your "tax" for leaving. And that's just the transfer fee: add migration engineering, testing, and risk, and the real switching cost is multiples higher. Even at volume discount tiers ($0.05/GB at 150 TB+ on AWS<span id="footnote-anchor-3"></span><sup>[3](#footnote-3)</sup>), the markup over wholesale is still 10x.

---

<span id="§the-roach-motel-business-model"></span>

## The "roach motel" business model

<span id="§how-free-ingress-creates-lock-in"></span>

### How free ingress creates lock-in

The cloud acquisition model works like this:

**Stage 1: Land** (free ingress + cheap storage)

- "Try us out! Data transfer is free!"
- Storage is cheap: $0.023/GB/month for S3 Standard<span id="footnote-anchor-4"></span><sup>[4](#footnote-4)</sup>
- Low barrier to entry, easy first step

**Stage 2: Expand** (add compute, services, integrations)

- Now you're running queries, building pipelines
- Add Lambda, Athena, SageMaker
- Interconnections multiply

**Stage 3: Lock** (data gravity + egress costs)

- 50 TB and growing
- 15 services connected
- Egress would cost $4,500+
- Too expensive to leave

Free ingress is a marketing expense. Cheap storage is a retention mechanism. Expensive egress is a switching cost.

<span id="§example-a-migration-that-wont-happen"></span>

### Example: A migration that won't happen

**Scenario**: A mid-size company considers migrating 500 TB from Redshift on AWS to BigQuery on GCP.

**The first calculation**:

| Item | Monthly Cost |
| --- | --- |
| Redshift (current) | $85,000 |
| BigQuery (estimate) | $68,000 |
| Monthly savings | $17,000 |

"A 20% savings! Let's migrate!"

**The real calculation**:

| Item | One-Time Cost |
| --- | --- |
| AWS egress (500 TB × $0.09/GB) | $45,000 |
| GCS ingress | $0 |
| Staging/intermediate storage | $5,000 |
| Migration engineering (6 weeks) | $60,000 |
| Validation and testing | $15,000 |
| Total migration cost | $125,000 |

**Break-even**: $125,000 / $17,000 = 7.4 months, *if* nothing goes wrong during migration.

The customer stays. Data gravity wins. And "next year" never comes, because by then the dataset has grown and the math is even worse.

It's not just the hyperscalers. Analytics vendors inherit or create their own gravity. Snowflake's storage sits on the underlying cloud provider (S3, Azure Blob, GCS)<span id="footnote-anchor-5"></span><sup>[5](#footnote-5)</sup>, so leaving Snowflake still triggers cloud egress. Databricks avoids direct egress exposure by keeping data in the customer's account, but Unity Catalog creates its own form of gravity: governance metadata is harder to migrate than raw data. And as platforms like ClickHouse Cloud mature, they add transfer-based charges that look a lot like the hyperscaler playbook<span id="footnote-anchor-6"></span><sup>[6](#footnote-6)</sup>.

---

<span id="§multi-cloud-multiplies-egress"></span>

## Multi-cloud multiplies egress

<span id="§why-multi-cloud-costs-more-than-single-cloud"></span>

### Why multi-cloud costs more than single-cloud

The promise of multi-cloud: "Avoid lock-in by spreading across clouds."

The reality: multi-cloud multiplies egress costs.

**Example: Cross-cloud analytics pipeline**

```text
Data lands in AWS S3
     ↓ ($0.09/GB egress)
Processing in GCP BigQuery
     ↓ ($0.12/GB egress)
Visualization in Azure Power BI
```

Every stage of the pipeline triggers egress. For a workload processing 10 TB/day:

| Path | Daily Cost | Monthly Cost |
| --- | --- | --- |
| AWS → GCP | $900 | $27,000 |
| GCP → Azure | $1,200 | $36,000 |
| Total egress | $2,100 | $63,000 |

That's $63,000/month *on top of* compute and storage costs, purely from egress.

Multi-cloud can work if you minimize cross-cloud data movement: separate workloads by region or by function (transactional on Cloud A, analytics on Cloud B) and batch-sync once daily instead of streaming. Active-active replication across clouds is the expensive extreme, justified only for critical availability requirements.

---

<span id="§the-transfer-costs-inside-your-cloud"></span>

## The transfer costs inside your cloud

Most egress discussions focus on internet egress: data leaving the cloud entirely. But the transfer costs that actually surprise teams are the ones *inside* the cloud. Cross-AZ and cross-region transfers are billed quietly, buried in line items that most engineers never see until someone audits the bill.

<span id="§cross-az-the-invisible-tax-on-high-availability"></span>

### Cross-AZ: the invisible tax on high availability

Every cloud provider charges for data that crosses availability zone boundaries. Since multi-AZ deployments are the default for production workloads, this cost is effectively baked into any serious architecture.

| Provider | Cross-AZ Cost | Notes |
| --- | --- | --- |
| AWS | $0.01/GB each direction | $0.02/GB round-trip |
| GCP | $0.01/GB | Same within a region |
| Azure | Free within a region | But see caveat below |

Sources: <span id="footnote-anchor-7"></span><sup>[7](#footnote-7)</sup>, <span id="footnote-anchor-8"></span><sup>[8](#footnote-8)</sup>, <span id="footnote-anchor-9"></span><sup>[9](#footnote-9)</sup>

Azure's free cross-AZ transfer looks like a clear win, but there's a significant catch: as of early 2026, roughly a third of Azure's public regions still don't support availability zones at all<span id="footnote-anchor-10"></span><sup>[10](#footnote-10)</sup>. That includes GA regions like North Central US, Canada East, UK West, West US, and Australia Southeast. If your workload runs in one of these regions, "multi-AZ" isn't an option. Your HA strategy requires cross-region replication, which costs $0.02-0.08/GB<span id="footnote-anchor-11"></span><sup>[11](#footnote-11)</sup>, the same range as AWS and GCP. Azure's free cross-AZ advantage only applies if you're in a region that actually has AZs.

On AWS and GCP, that $0.01/GB sounds trivial until you calculate the volume. The catch is that AWS charges $0.01/GB in *each direction* for cross-AZ traffic between services like EC2, RDS, and Redshift<span id="footnote-anchor-12"></span><sup>[12](#footnote-12)</sup>, making the effective cost $0.02/GB round-trip. Notably, S3 transfers within the same region are free regardless of AZ, so services reading from S3 (including Redshift managed storage) don't incur this charge.

The services that *do* generate cross-AZ costs are the ones that communicate directly: RDS replication, EC2-to-RDS queries, load balancers distributing across AZs, and NAT gateways.

**Example: Analytics pipeline with cross-AZ overhead**

Consider a typical setup: an RDS instance in multi-AZ with an ETL process running on EC2 in a different AZ.

| Component | Calculation | Monthly Cost |
| --- | --- | --- |
| RDS multi-AZ replication (500 GB/day writes) | 15,000 GB/mo × $0.02/GB | $300 |
| ETL reads 5 TB/mo from RDS (cross-AZ) | 5,000 GB × $0.02/GB | $100 |
| ETL writes to S3 (same region) | Free | $0 |
| Redshift reads from S3 managed storage | Free | $0 |
| Monthly cross-AZ total |  | $400 |

RDS multi-AZ replication is the main cost driver: it synchronously replicates every write to the standby in another AZ, charged at $0.01/GB in each direction. The downstream S3 and Redshift steps are free because S3 is a regional service.

That's $4,800/year for a modest workload. Scale the database to 2 TB/day of writes and RDS replication alone hits $1,200/month, or $14,400/year in transfer costs that don't appear in any compute or storage line item.

<span id="§cross-region-the-compliance-and-dr-multiplier"></span>

### Cross-region: the compliance and DR multiplier

Cross-region transfer costs apply to disaster recovery, compliance-driven replication, and serving global users from regional data stores. On AWS, cross-region is double the cross-AZ rate. On GCP and Azure, the range is wider.

| Provider | Cross-Region Cost | Example Route |
| --- | --- | --- |
| AWS | $0.02/GB | us-east-1 → eu-west-1 |
| GCP | $0.01-0.08/GB | Varies by continent pair |
| Azure | $0.02-0.08/GB | Varies by region pair |

Sources: <span id="footnote-anchor-13"></span><sup>[13](#footnote-13)</sup>, <span id="footnote-anchor-14"></span><sup>[14](#footnote-14)</sup>, <span id="footnote-anchor-15"></span><sup>[15](#footnote-15)</sup>

If you're replicating a 100 TB data lake from US to EU for GDPR compliance, that's a one-time $2,000 transfer cost on AWS, plus ongoing replication costs for new data. A daily sync of 500 GB of changes costs $10/day, or $3,650/year, just for the transfer.

<span id="§why-this-matters-more-than-internet-egress"></span>

### Why this matters more than internet egress

Here's the thing most people miss: internet egress is a tax you pay *occasionally*, when migrating or serving external users. Cross-AZ and cross-region transfer costs are taxes you pay *continuously*, on every read, every replication, every pipeline run. They compound. For analytics workloads with multi-AZ HA and cross-region DR, intra-cloud transfer can easily exceed internet egress in aggregate.

---

<span id="§reducing-the-tax"></span>

## Reducing the tax

<span id="§strategy-1-minimize-data-movement-by-design"></span>

### Strategy 1: Minimize data movement by design

The cheapest data transfer is the one that doesn't happen. This applies to cross-AZ and cross-region transfers just as much as internet egress.

**Design principles**:

- Process data where it lives
- Aggregate before moving
- Cache at edges
- Batch instead of stream when possible

**Example transformation**:

| Approach | Daily Transfer | Monthly Egress |
| --- | --- | --- |
| Stream 1 TB raw data | 1,000 GB | $2,700 |
| Pre-aggregate to 10 GB | 10 GB | $27 |
| Savings | 99% | $2,673 |

If your analytics pipeline can work with pre-aggregated summaries, do the aggregation where the data lives.

<span id="§strategy-2-negotiate-egress-into-contracts"></span>

### Strategy 2: Negotiate egress into contracts

If you're spending $1M+ annually, negotiate egress relief into your enterprise agreement: committed egress credits, reduced rates tied to spend commitment, or free egress for specific use cases (backup, DR, compliance). GCP's more aggressive egress pricing is a useful leverage point against AWS and Azure.

<span id="§strategy-3-use-physical-transfer-for-bulk-migrations"></span>

### Strategy 3: Use physical transfer for bulk migrations

For migrations over 100 TB, physical transfer devices can beat network transfer on both cost and time. AWS Snowball Edge<span id="footnote-anchor-16"></span><sup>[16](#footnote-16)</sup>, GCP Transfer Appliance<span id="footnote-anchor-17"></span><sup>[17](#footnote-17)</sup>, and Azure Data Box<span id="footnote-anchor-18"></span><sup>[18](#footnote-18)</sup> all ship storage devices to your datacenter, letting you move data without touching egress pricing at all. Check each provider's current device specs; capacities and product lines change frequently.

<span id="§strategy-4-calculate-true-tco-including-transfer-costs"></span>

### Strategy 4: Calculate true TCO including transfer costs

Most platform comparisons only account for compute and storage. Your TCO model should also include internet egress, cross-AZ transfer (how many AZs does the architecture span?), cross-region transfer (do you replicate for DR or compliance?), and one-time switching costs. These are often invisible until the first bill arrives.

---

<span id="§the-pressure-on-egress-pricing"></span>

## The pressure on egress pricing

<span id="§regulatory-pressure"></span>

### Regulatory pressure

**EU Digital Markets Act**<span id="footnote-anchor-19"></span><sup>[19](#footnote-19)</sup>:

- Designates major cloud providers as "gatekeepers"
- Requires data portability and interoperability
- Could force egress price reductions in EU

**US regulatory interest**:

- FTC staff summarized its 2023 cloud computing inquiry, reporting public comments that egress fees discourage multi-cloud use and switching providers
- No enforcement action yet, but the issue is on the regulatory radar

<span id="§the-free-to-leave-offer-that-almost-nobody-can-use"></span>

### The "free to leave" offer that almost nobody can use

In March 2024, all three hyperscalers announced they would waive egress fees for customers migrating away. Headlines declared the end of egress lock-in.

The fine print: AWS issues retroactive credits (not a real-time waiver), requires support approval, and gives you 60 days to complete the migration. The offer targets customers who are switching away entirely. Partial repatriation, moving some workloads back on-prem while keeping your account active, doesn't qualify.

How many companies fully close their cloud accounts? Almost none. The typical enterprise has dozens of services, hundreds of integrations, and compliance dependencies that make a clean break practically impossible.

The most prominent company to actually do it is 37signals, makers of Basecamp and HEY. Their CTO, DHH, has documented the entire exit publicly: $3.2M/year in cloud spend reduced to well under $1M, with projected savings over $10M across five years. They migrated 6 petabytes of S3 data to on-prem Pure Storage, and AWS honored the waiver, crediting roughly $250,000 in egress fees. Even DHH noted that getting the credits approved "took a while."

But 37signals runs a handful of Rails applications with a simple architecture, a CTO who made cloud exit a personal crusade, and their own data center space. For a typical enterprise, full account closure isn't a realistic option, which is exactly the point. The waiver addresses the nuclear option of complete departure while leaving day-to-day egress pricing unchanged. The announcements were a response to the EU Data Act (which mandates zero switching fees by January 2027), not a genuine change in the economics of data gravity.

<span id="§competitive-pressure-from-new-entrants"></span>

### Competitive pressure from new entrants

**Cloudflare R2**:

- S3-compatible storage
- Zero egress fees
- Clear competitive attack on data gravity

**Oracle Cloud**:

- $0.0085/GB egress after a free 10 TB/month tier
- Targeting migrations from AWS

**Wasabi**:

- No egress fees
- Hot storage priced below the hyperscalers' cold tiers

The incumbents have responded with expanded free tiers and volume discounts, but core pricing remains high. Competition is pressuring the edges, not the center.

<span id="§open-formats-dont-solve-location-gravity"></span>

### Open formats don't solve location gravity

Open table formats (Parquet, Iceberg, Delta Lake) reduce format lock-in, but your Iceberg tables are still in S3. Moving them to GCS still triggers egress. Format portability is not location portability.

---

<span id="§what-id-tell-a-data-team-today"></span>

## What I'd tell a data team today

I don't think cloud providers are villains for charging egress. They're rational actors optimizing for retention in a market with high customer lifetime value. Understanding the game lets you play it strategically.

The key things I'd want any data team to internalize:

1. **Egress pricing is strategic, not cost-based.** An 18-24x markup over wholesale bandwidth tells you this isn't about cost recovery.
2. **Data gravity is engineered.** Free ingress, cheap storage, expensive egress. The asymmetry is intentional.
3. **Internet egress is only part of the transfer cost story.** Cross-AZ and cross-region charges are continuous and often larger in aggregate for analytics workloads.
4. **Multi-cloud multiplies all of these costs.** If you're going multi-cloud to avoid lock-in, model the transfer costs first.
5. **Design for locality.** Process data where it lives, aggregate before moving, co-locate compute and storage in the same AZ when possible.

If I were advising a data team making platform decisions today, I'd say: build transfer costs into your TCO model from day one, not as an afterthought. Negotiate egress relief into enterprise agreements. And budget for cross-AZ costs as a line item, because they will surprise you if you don't.

The egress tax is real. The intra-cloud transfer tax is real and less visible. Plan for both.

---

<span id="§footnotes"></span>

## Footnotes

---

<span id="footnote-1"></span>**[1](#footnote-anchor-1).** [Data Gravity: In the Clouds](https://datagravity.org/) - Dave McCrory, 2010. Original concept definition.

<span id="footnote-2"></span>**[2](#footnote-anchor-2).** [2024 Internet Transit Pricing](https://web.archive.org/web/20260507123847/http://drpeering.net/white-papers/Internet-Transit-Pricing-Historical-And-Projected.php) - DrPeering (archived copy). Wholesale bandwidth cost analysis.

<span id="footnote-3"></span>**[3](#footnote-anchor-3).** [ClickHouse Cloud Pricing Changes](https://clickhouse.com/pricing) - ClickHouse, 2024-2025. Evolution from zero egress to consumption-based egress.

<span id="footnote-4"></span>**[4](#footnote-anchor-4).** [Cloudflare R2 Pricing](https://www.cloudflare.com/products/r2/) - Cloudflare. Zero egress object storage.

<span id="footnote-5"></span>**[5](#footnote-anchor-5).** [AWS Data Transfer Pricing](https://aws.amazon.com/ec2/pricing/on-demand/#Data_Transfer) - AWS, December 2024.

<span id="footnote-6"></span>**[6](#footnote-anchor-6).** [Google Cloud Network Pricing](https://cloud.google.com/vpc/network-pricing) - Google Cloud, December 2024.

<span id="footnote-7"></span>**[7](#footnote-anchor-7).** [Azure Bandwidth Pricing](https://azure.microsoft.com/en-us/pricing/details/bandwidth/) - Microsoft Azure, December 2024.

<span id="footnote-8"></span>**[8](#footnote-anchor-8).** [List of Azure regions](https://learn.microsoft.com/en-us/azure/reliability/regions-list) - Microsoft Learn, February 2026. Of ~57 public regions, roughly 38 support availability zones; the remainder, including several non-restricted GA regions, do not.

<span id="footnote-9"></span>**[9](#footnote-anchor-9).** [Amazon S3 Pricing](https://aws.amazon.com/s3/pricing/) - AWS. $0.023/GB/month for S3 Standard, first 50 TB, US East.

<span id="footnote-10"></span>**[10](#footnote-anchor-10).** [Snowflake Architecture Overview](https://docs.snowflake.com/en/user-guide/intro-key-concepts) - Snowflake Documentation. Storage layer uses cloud provider object storage (S3, Azure Blob, GCS).

<span id="footnote-11"></span>**[11](#footnote-anchor-11).** [AWS Snowball Edge](https://aws.amazon.com/snowball/) - AWS. Physical data transfer devices.

<span id="footnote-12"></span>**[12](#footnote-anchor-12).** [Transfer Appliance](https://cloud.google.com/transfer-appliance) - Google Cloud. Physical data transfer devices.

<span id="footnote-13"></span>**[13](#footnote-anchor-13).** [Azure Data Box](https://azure.microsoft.com/en-us/products/databox) - Microsoft Azure. Physical data transfer devices.

<span id="footnote-14"></span>**[14](#footnote-anchor-14).** [Digital Markets Act](https://commission.europa.eu/strategy-and-policy/priorities-2019-2024/europe-fit-digital-age/digital-markets-act-ensuring-fair-and-open-digital-markets_en) - European Commission. Regulation (EU) 2022/1925, effective May 2023.

<span id="footnote-15"></span>**[15](#footnote-anchor-15).** [Cloud Computing RFI: What we heard and learned](https://www.ftc.gov/policy/advocacy-research/tech-at-ftc/2023/11/cloud-computing-rfi-what-we-heard-learned) - FTC Office of Technology, November 2023. Summarizes public comments, including concerns that egress fees discourage multi-cloud use and switching providers.

<span id="footnote-16"></span>**[16](#footnote-anchor-16).** [Oracle Cloud Networking Pricing](https://www.oracle.com/cloud/networking/pricing/) - Oracle. $0.0085/GB egress after 10 TB/month free.

<span id="footnote-17"></span>**[17](#footnote-anchor-17).** [Wasabi Pricing](https://wasabi.com/pricing) - Wasabi. No egress fees on hot storage.

<span id="footnote-18"></span>**[18](#footnote-anchor-18).** [Free Data Transfer Out to Internet When Moving Out of AWS](https://aws.amazon.com/blogs/aws/free-data-transfer-out-to-internet-when-moving-out-of-aws/) - AWS Blog, March 2024. Google Cloud and Azure made similar announcements the same quarter.

<span id="footnote-19"></span>**[19](#footnote-anchor-19).** [Our Cloud-Exit Savings Will Now Top Ten Million Over Five Years](https://world.hey.com/dhh/our-cloud-exit-savings-will-now-top-ten-million-over-five-years-c7d9b5bd) - DHH, 2024. See also [It's Five Grand a Day to Miss Our S3 Exit](https://world.hey.com/dhh/it-s-five-grand-a-day-to-miss-our-s3-exit-b8293563), March 2025.
