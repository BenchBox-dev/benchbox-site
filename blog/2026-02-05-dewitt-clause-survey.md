---
blogpost: true
date: February 5, 2026
author: Joe Harris
tags: benchmarking, methodology, licensing
meta_description: "Since 1983 many database vendors forbade independent benchmarks. That's started to change in 2021. Here's the current status of benchmark publication rights in 2026."
---

# Does your database allow benchmarks? A 2026 DeWitt clause survey

Since 1983 many database vendors forbade independent benchmarks. That's started to change in 2021. Here's the current status of benchmark publication rights in 2026.

> [!NOTE]
> **Originally published on Oxbow Research**
>
> I first published this article on Oxbow Research on February 5, 2026. I’ve [retired Oxbow Research](https://joeharris76.com/2026/12/retiring-oxbow-research.html) and moved my writing about benchmarking and analytics to the BenchBox blog. This article reflects what was known at the time. The survey covers terms I reviewed in January 2026. Check current agreements before publishing results.

<span id="§tldr"></span>

## TL;DR:

For 40 years, "DeWitt clauses" let vendors legally block benchmark publication. Since 2021, that's changed: open source databases have no restrictions, major cloud vendors (AWS, Azure, Google, Databricks, Snowflake) now allow benchmarks with methodology disclosure, and only legacy holdouts (Oracle, SQL Server) still require permission. The pattern is clear: vendors confident in their performance welcome scrutiny.

![A barrier blocks one branch of a path from database results to published charts.](./images/oxbow-dewitt-clause.png)

---

<span id="§what-is-the-dewitt-clause"></span>

## What is the "DeWitt clause"?

The DeWitt Clause is part of a software license agreement that prohibits users from publishing benchmark results without the vendor's approval. From Oracle's current license:

> *"You may not disclose results of any program benchmark tests without our prior consent."*<span id="footnote-anchor-1"></span><sup>[1](#footnote-1)</sup>

Microsoft SQL Server's license contains a similar restriction:

> *"You must obtain Microsoft's prior written approval to disclose to a third party the results of any benchmark test of the software."*<span id="footnote-anchor-2"></span><sup>[2](#footnote-2)</sup>

These clauses create a chilling effect on database evaluation. Researchers can't publish comparative studies. Consultants can't share findings with the broader community. Customers have to make purchasing decisions based on vendor marketing rather than independent verification. The only databases that can be rigorously critiqued in public are open source, which puts proprietary vendors at an unfair advantage when their performance is actually competitive, and shields them when it isn't.

The clauses also have a corrosive, self-reinforcing quality. Once one vendor adopts a DeWitt clause, competitors feel disadvantaged without one. After all, if Vendor A can't be publicly critiqued but Vendor B can, Vendor B faces asymmetric scrutiny regardless of actual performance<span id="footnote-anchor-3"></span><sup>[3](#footnote-3)</sup>.

<span id="§the-origin-of-the-clause"></span>

## The origin of the clause

The DeWitt clause story starts in 1983, when David DeWitt and his colleagues created the Wisconsin Benchmark to measure relational database performance<span id="footnote-anchor-4"></span><sup>[4](#footnote-4)</sup>. When they published their findings, Oracle's performance stood out as particularly poor. According to DeWitt, Oracle CEO Larry Ellison was furious. He called the department chair and demanded: "You have to fire this guy."<span id="footnote-anchor-5"></span><sup>[5](#footnote-5)</sup>

Oracle didn't succeed in getting DeWitt fired. Instead, they did something with longer-lasting consequences: they added a clause to their license agreement prohibiting customers from publishing benchmark results without Oracle's prior written consent<span id="footnote-anchor-6"></span><sup>[6](#footnote-6)</sup>.

This provision became known as the "DeWitt Clause", somewhat ironic given that DeWitt championed benchmarking. The clause spread throughout the database industry like a virus, adopted by nearly every major commercial vendor. For 40 years, DeWitt's name has been synonymous with preventing the very transparency he fought for<span id="footnote-anchor-7"></span><sup>[7](#footnote-7)</sup>.

But things are changing. Since 2021, there has been a shift in vendor attitudes toward benchmark publication. This post surveys the current landscape as of early 2026, documenting which vendors restrict benchmarks, which have opened up, and what it means for anyone trying to make informed database decisions.

---

<span id="§the-2021-turning-point"></span>

## The 2021 turning point

For nearly four decades, DeWitt clauses were just how the database industry worked. But cloud hyperscalers were the quiet exception. AWS and Microsoft Azure never adopted traditional DeWitt clauses. Instead, they used reciprocal terms from the start: you could publish benchmarks as long as you shared your methodology and granted them the same rights to benchmark your products. They didn't make a big deal about it and mostly used it as a shield when competing with each other.

Then Databricks turned benchmarking transparency into a competitive weapon. In November, 2021, Databricks announced that Databricks SQL had set a new world record on the 100TB TPC-DS benchmark, outperforming the previous record by 2.2x<span id="footnote-anchor-8"></span><sup>[8](#footnote-8)</sup>. This was significant not just for the result itself, but because it was the first official TPC-audited benchmark from a cloud data warehouse vendor. The results were verified by the Transaction Processing Performance Council in a 37-page disclosure report<span id="footnote-anchor-9"></span><sup>[9](#footnote-9)</sup>.

Six days later, Databricks announced they were eliminating the DeWitt Clause from their service terms entirely<span id="footnote-anchor-10"></span><sup>[10](#footnote-10)</sup>. But they went further, introducing what they called a "DeWitt Embrace Clause":

> *"If a competitor or vendor benchmarks Databricks or instructs a third party to do so, this new provision invalidates the vendor's own DeWitt Clause to allow reciprocal benchmarking."*

In other words: benchmark us, and we can benchmark you back, regardless of what your license says. The move signaled Databricks was confident in their performance and wanted to force competitors into the open. It worked. Within weeks, Snowflake responded with their own benchmarks and removed their DeWitt clause<span id="footnote-anchor-11"></span><sup>[11](#footnote-11)</sup>. What followed was a brief benchmark war between the two companies, with competing claims, counter-benchmarks, and accusations of unfair methodology.

The specifics of who "won" that battle matter less than the outcome: two major cloud data warehouse vendors had permanently abandoned benchmark restrictions. Others followed. By the end of 2023, SingleStore had eliminated their clause<span id="footnote-anchor-12"></span><sup>[12](#footnote-12)</sup>. AWS and Azure, which had long maintained reciprocal (rather than restrictive) benchmark terms, saw their approach validated.

The dam hasn't broken entirely. Oracle, Microsoft SQL Server, and several cloud-only services still maintain restrictions. But when I look at the industry now versus 2020, the shift is unmistakable.

---

<span id="§current-status-by-vendor-category"></span>

## Current status by vendor category

I surveyed over 25 database vendors and cloud services to document current benchmark publication policies as of January 2026. Here's what I found, and what the patterns tell us about vendor confidence.

<span id="§open-source-no-restrictions-of-course"></span>

### Open source: no restrictions, of course

| Database | License | Benchmark Status |
| --- | --- | --- |
| PostgreSQL | PostgreSQL License (BSD-like) | Unrestricted |
| DuckDB | MIT | Unrestricted |
| SQLite | Public Domain | Unrestricted |
| ClickHouse | Apache 2.0 | Unrestricted |
| Apache Spark | Apache 2.0 | Unrestricted |
| Trino | Apache 2.0 | Unrestricted |
| PrestoDB | Apache 2.0 | Unrestricted |
| Apache DataFusion | Apache 2.0 | Unrestricted |
| Polars | MIT | Unrestricted |
| NVIDIA RAPIDS cuDF | Apache 2.0 | Unrestricted |

Open source licenses cannot contain DeWitt clauses by definition. The Apache 2.0 license grants users the right to "use, reproduce, and distribute" the software for any purpose<span id="footnote-anchor-13"></span><sup>[13](#footnote-13)</sup>. The MIT license permits use "without restriction"<span id="footnote-anchor-14"></span><sup>[14](#footnote-14)</sup>. The PostgreSQL license explicitly allows use "for any purpose, without fee, and without a written agreement"<span id="footnote-anchor-15"></span><sup>[15](#footnote-15)</sup>.

This isn't a loophole, it's fundamental to what open source means. You can benchmark PostgreSQL, publish the results, and PostgreSQL Global Development Group has no legal recourse (nor would they want any).

DuckDB goes further, actively encouraging benchmarks. Their FAQ recommends using preview releases for fairness, references their academic paper "Fair Benchmarking Considered Difficult" on methodology pitfalls, and asks only that you report version numbers<span id="footnote-anchor-16"></span><sup>[16](#footnote-16)</sup>.

If you're benchmarking open source databases, you have nothing to worry about legally. Publish away.

<span id="§cloud-vendors-with-reciprocal-rights-dewitt-embrace"></span>

### Cloud vendors with reciprocal rights (DeWitt embrace)

| Vendor | Services | Policy Summary | When Adopted |
| --- | --- | --- | --- |
| AWS | Redshift, Athena, Aurora | May benchmark; must provide replication details; AWS may benchmark you | Pre-2021 |
| Microsoft Azure | Synapse Analytics | May benchmark; competitors must share methodology and waive own restrictions | Pre-2021 |
| Google Cloud | BigQuery, Spanner, AlloyDB | May benchmark; reciprocal rights; hyperscaler exclusion | Updated 2022-2024 |
| Databricks | Databricks SQL, Delta Lake | May benchmark; must share methodology; grants reciprocal rights | Nov 2021 |
| Snowflake | Snowflake | May benchmark; reciprocal rights apply | Nov 2021 |
| SingleStore | SingleStore | May benchmark; must be reproducible; reciprocal rights | Nov 2023 |
| Firebolt | Firebolt | May benchmark (no DeWitt clause per terms review) | Unknown |

These vendors permit benchmark publication with reciprocal rights provisions, what Databricks branded the "DeWitt Embrace" approach. Notably, AWS and Azure had these terms in place *before* Databricks coined the phrase; the hyperscalers never adopted traditional restrictive clauses. The key elements are consistent across vendors:

1. **You may benchmark and publish results**
2. **You must provide methodology sufficient for reproduction**
3. **By publishing, you grant the vendor reciprocal benchmarking rights**

The AWS Service Terms<span id="footnote-anchor-17"></span><sup>[17](#footnote-17)</sup> state that you may benchmark and disclose results, but you must include "all information necessary to replicate such Benchmark," and AWS gains the right to benchmark your products in return. Microsoft's Online Services Terms<span id="footnote-anchor-18"></span><sup>[18](#footnote-18)</sup> use nearly identical language.

The reciprocal element is clever: if you're a competitor and you publish benchmarks of their service, you've just waived your own benchmark restrictions. This creates mutual assured transparency, at least among those who choose to engage.

You can benchmark these services freely, provided you document your methodology thoroughly. For most evaluators (who aren't competing database vendors), the reciprocal obligation is irrelevant.

<span id="§google-cloud-a-recent-convert"></span>

### Google Cloud: a recent convert

**Google Cloud quietly removed their DeWitt clause.** Sometime between 2022 and 2024, they updated their benchmark terms, a change that hasn't been widely commented upon.

The *old* Google Cloud terms (circa 2022) required customers to "obtain Google's prior written consent" before publishing any benchmark results<span id="footnote-anchor-19"></span><sup>[19](#footnote-19)</sup>. This was a traditional restrictive DeWitt clause, similar to Oracle's.

The *current* terms use the same reciprocal approach as AWS and Azure:

> *"Customer may conduct benchmark tests of the Services (each a 'Test'). Customer may only publicly disclose the results of such Tests if (a) the public disclosure includes all necessary information to replicate the Tests, and (b) Customer allows Google to conduct benchmark tests of Customer's publicly available products or services and publicly disclose the results of such tests."*<span id="footnote-anchor-20"></span><sup>[20](#footnote-20)</sup>

No prior approval required, just reciprocity.

**The hyperscaler exclusion**: Google does maintain one unique restriction:

> *"Customer may not do either of the following on behalf of a hyperscale public cloud provider without Google's prior written consent: (i) conduct (directly or through a third party) any Test or (ii) disclose the results of any such Test."*<span id="footnote-anchor-21"></span><sup>[21](#footnote-21)</sup>

This means AWS, Azure, or other hyperscale competitors can't commission benchmarks of Google Cloud services without permission. Independent researchers, enterprises, and consultants are unaffected.

**Service-specific restrictions**: A few Google Cloud services still have full benchmark prohibitions:

- Cloud NGFW Enterprise (firewall)
- Cloud IDS (intrusion detection)

For these security services, customers "will not disclose, publish, or otherwise make publicly-available any benchmark, or performance or comparison tests."

**Note**: Some surveys (including Cube.dev's DeWitt Clause list) still categorize Google Cloud as having a restrictive DeWitt clause. This appears to be based on the older terms or the hyperscaler exclusion. For independent evaluators using current terms, Google Cloud is functionally equivalent to AWS and Azure.

You can benchmark BigQuery, Spanner, AlloyDB, and other Google Cloud database services freely, same rules as AWS and Azure. The hyperscaler exclusion only matters if you're literally acting as an agent for a competing cloud provider.

<span id="§still-restricted-the-holdouts"></span>

### Still restricted: the holdouts

| Vendor | Restriction |
| --- | --- |
| Oracle Database | Prior written consent required |
| Microsoft SQL Server (on-premises) | Prior written approval required |
| MariaDB SkySQL/Xpand | Restrictions in cloud terms |
| Elastic Cloud | DeWitt clause in DBaaS terms |
| InfluxDB Cloud | Publication restrictions |
| PlanetScale | Benchmark restrictions |
| Couchbase Capella | Restrictions in cloud offering |

Oracle maintains the original DeWitt clause that started it all. Microsoft SQL Server (the on-premises product, distinct from Azure SQL/Synapse) still requires written approval. Several cloud-only database services restrict benchmarks, particularly for their managed offerings even when the underlying technology is open source.

**Why do these vendors hold out?** I see a few patterns:

- **Legal inertia**: The clause has always been there; removing it requires someone to affirmatively decide to change it
- **Performance concerns**: If you're not confident in your performance, transparency is risky. The vendors who embrace open benchmarking tend to be the ones winning benchmarks.
- **Customer lock-in**: Existing customers can't easily compare alternatives when they can't see independent comparisons
- **Different market dynamics**: Enterprise sales happen behind closed doors; public benchmarks matter less when you're selling to procurement committees

The pattern is telling: vendors confident in their performance actively encourage benchmarks. Vendors who restrict them are telling you something about their confidence level.

---

<span id="§practical-guidance"></span>

## Practical guidance

<span id="§for-database-evaluators"></span>

### For database evaluators

Here's what I do before publishing any benchmark, and what I recommend you do too:

1. **Check the license first**. Before running any benchmark you plan to publish, read the terms of service. A few minutes of legal review can save significant headaches. I learned this the hard way.
2. **Open source is always safe**. PostgreSQL, DuckDB, ClickHouse, Spark: benchmark freely. This is one reason I favor open source for my work.
3. **DeWitt embrace vendors require methodology**. For AWS, Azure, Databricks, Snowflake, and similar services, document everything:

   - Hardware specifications (instance types, CPU, RAM, storage)
   - Software versions (database version, OS, drivers)
   - Configuration (all non-default settings)
   - Data generation process
   - Query execution methodology
   - Commands to reproduce

   **Note:** Using BenchBox makes it very simple to meet these requirements.
4. **Restricted vendors require permission**. For Oracle, SQL Server, and similar products, either get written approval, anonymize results ("Database A" vs "Database B"), or don't publish.
5. **When in doubt, ask**. Vendor legal teams can clarify what's permitted. Get it in writing.

<span id="§for-enterprises"></span>

### For enterprises

Questions to ask during vendor evaluation:

- "Can we publish benchmark results comparing your product to alternatives?"
- "What restrictions apply to sharing performance data with our industry peers?"
- "Will you provide a benchmarking waiver as part of our contract?"

A vendor's answer tells you something about their confidence in their product.

<span id="§for-content-creators"></span>

### For content creators

| Vendor Category | What You Can Publish |
| --- | --- |
| Open source | Anything |
| DeWitt Embrace | Anything, with full methodology |
| Conditional (BigQuery) | Anything, unless working for a hyperscaler |
| Restricted | Nothing without permission, or anonymize |

<span id="§the-vector-database-exception"></span>

## The vector database exception

The rise of AI and vector search has created a new category of databases, and a new set of benchmark restrictions.

A 2024 survey of vector databases found that several cloud offerings restrict benchmarks even when their open source cores don't:

| Database | Open Source Status | Cloud Benchmark Policy |
| --- | --- | --- |
| Milvus/Zilliz | Apache 2.0 | Unrestricted |
| Qdrant | Apache 2.0 | Unrestricted |
| Weaviate | BSD-3 | Unrestricted |
| Pinecone | Proprietary | Removed restrictions May 2024 |
| Elasticsearch | SSPL | Elastic Cloud restricted |
| Couchbase | Apache 2.0 (core) | Capella cloud restricted |

The pattern is notable: vendors restrict benchmarks specifically for their managed cloud offerings, even when the underlying database engine is open source. This suggests the restriction is about protecting cloud margins rather than the technology itself.

---

<span id="§what-should-change"></span>

## What should change

DeWitt clauses are anti-consumer and anti-competitive. Here's what I think needs to happen:

- **Academic exemptions should be universal**. Researchers should be able to publish benchmark results without fear of legal action. Some licenses technically permit academic use; this should be explicit and standard across the industry.
- **The market is moving toward transparency, and that's good**. The vendors with the best performance actively encourage benchmarks. The correlation isn't coincidental. Transparency favors the winners. The holdouts should take note.
- **TPC should continue expanding**. The Transaction Processing Performance Council's acceptance of cloud-native benchmarks (starting with Databricks' 2021 TPC-DS submission) has helped legitimize comparative performance testing. More standardized, audited benchmarks across more workloads would benefit everyone.
- **Enterprises should push back**. During your next vendor evaluation, ask: "Can we publish benchmark results comparing your product to alternatives?" A vendor's answer tells you something about their confidence. Consider adding benchmarking rights to your contract negotiations.

---

<span id="§conclusion"></span>

## Conclusion

The DeWitt Clause, born from Larry Ellison's fury at unflattering benchmark results in 1983, spread throughout the database industry for four decades. But the landscape has fundamentally shifted since 2021.

Today, the majority of databases can be benchmarked and published freely:

- **All major open source databases** have no restrictions
- **All major cloud warehouses** (AWS, Azure, Google Cloud, Databricks, Snowflake) permit benchmarks with methodology disclosure
- **Traditional enterprise vendors** (Oracle, SQL Server) maintain restrictions

For anyone evaluating databases in 2026, this is good news. You can conduct independent, reproducible performance testing of most modern data platforms and share your findings with the community.

Before your next database evaluation, check the vendor's benchmarking terms. If they restrict publication, ask yourself what they're hiding. And if you're negotiating an enterprise contract, push for benchmarking rights. The more customers demand transparency, the faster the holdouts will fold.

All of the benchmarking research from Oxbow Research is published with complete reproduction instructions via BenchBox.

The database industry's four-decade experiment with benchmark censorship is ending. Not with a legal ruling or regulatory mandate, but with competitive pressure from vendors confident enough in their performance to welcome scrutiny.

I hope David DeWitt approves.

---

<span id="§methodology"></span>

## Methodology

This survey was conducted in January 2026 by reviewing:

- Vendor terms of service and acceptable use policies
- License agreements and service-specific terms
- Historical vendor announcements and blog posts
- Third-party analyses from Cube.dev, benchANT, and others

Terms of service change frequently. I recommend verifying current terms before publishing any benchmark results. Links to primary sources are provided in the footnotes.

This post reflects my good-faith understanding of vendor policies and does not constitute legal advice.

---

<span id="§footnotes"></span>

## Footnotes

<span id="footnote-1"></span>**[1](#footnote-anchor-1).** Bitton, D., DeWitt, D. J., & Turbyfill, C. (1983). Benchmarking database systems: A systematic approach. *VLDB Conference Proceedings*

<span id="footnote-2"></span>**[2](#footnote-anchor-2).** [That time Oracle tried to have a professor fired for benchmarking their database](https://danluu.com/anon-benchmark/) - Dan Luu

<span id="footnote-3"></span>**[3](#footnote-anchor-3).** [The DeWitt Clause: Why You Rarely See Database Benchmarks](https://www.brentozar.com/archive/2018/05/the-dewitt-clause-why-you-rarely-see-database-benchmarks/) - Brent Ozar, May 2018

<span id="footnote-4"></span>**[4](#footnote-anchor-4).** [DeWitt clause, or Can you benchmark a database and get away with it](https://cube.dev/blog/dewitt-clause-or-can-you-benchmark-a-database) - Cube Blog

<span id="footnote-5"></span>**[5](#footnote-anchor-5).** [Oracle Technology Network License Agreement](https://www.oracle.com/downloads/licenses/standard-license.html) - Oracle

<span id="footnote-6"></span>**[6](#footnote-anchor-6).** [Microsoft SQL Server License Terms](https://www.microsoft.com/licensing/terms/) - Microsoft

<span id="footnote-7"></span>**[7](#footnote-anchor-7).** [The DeWitt clause's censorship should be illegal](https://dwheeler.com/essays/dewitt-clause.html) - David A. Wheeler

<span id="footnote-8"></span>**[8](#footnote-anchor-8).** [Databricks Sets Official Data Warehousing Performance Record](https://www.databricks.com/blog/2021/11/02/databricks-sets-official-data-warehousing-performance-record.html) - Databricks Blog, November 2021

<span id="footnote-9"></span>**[9](#footnote-anchor-9).** [TPC-DS Full Disclosure Report for Databricks](https://www.tpc.org/results/fdr/tpcds/databricks~tpcds~100000~databricks_sql_8.3~fdr~2021-11-02~v01.pdf) - TPC, November 2021

<span id="footnote-10"></span>**[10](#footnote-anchor-10).** [Eliminating the DeWitt Clause for Database Benchmarking](https://www.databricks.com/blog/2021/11/08/eliminating-the-dewitt-clause-for-database-benchmarking.html) - Databricks Blog, November 2021

<span id="footnote-11"></span>**[11](#footnote-anchor-11).** [Snowflake vs Databricks: TPC-DS Benchmark Wars](https://www.linkedin.com/pulse/snowflake-vs-databricks-tpcs-ds-benchmark-wars-who-cares-jacobs/) - LinkedIn, November 2021

<span id="footnote-12"></span>**[12](#footnote-anchor-12).** [Eliminating the DeWitt Clause for Greater Transparency in Benchmarking](https://www.singlestore.com/blog/eliminating-the-dewitt-clause-for-greater-transparency-in-benchmarking/) - SingleStore Blog, November 2023

<span id="footnote-13"></span>**[13](#footnote-anchor-13).** [Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0) - Apache Software Foundation

<span id="footnote-14"></span>**[14](#footnote-anchor-14).** [MIT License](https://opensource.org/licenses/MIT) - Open Source Initiative

<span id="footnote-15"></span>**[15](#footnote-anchor-15).** [PostgreSQL License](https://www.postgresql.org/about/licence/) - PostgreSQL Global Development Group

<span id="footnote-16"></span>**[16](#footnote-anchor-16).** [DuckDB FAQ](https://duckdb.org/faq) - DuckDB

<span id="footnote-17"></span>**[17](#footnote-anchor-17).** [AWS Service Terms](https://aws.amazon.com/service-terms/) - Amazon Web Services. Section on Benchmarking.

<span id="footnote-18"></span>**[18](#footnote-anchor-18).** [Microsoft Online Services Terms](https://www.microsoft.com/licensing/terms/product/ForOnlineServices/MCA) - Microsoft

<span id="footnote-19"></span>**[19](#footnote-anchor-19).** [Google Cloud Service Specific Terms](https://cloud.google.com/terms/service-terms) - Google Cloud. Section 7 (Benchmarking). Note: Terms were updated between 2022-2024 to remove prior written consent requirement.

<span id="footnote-20"></span>**[20](#footnote-anchor-20).** [To Benchmark Vector Databases or to Get Sued for breaching a DeWitt Clause?](https://benchant.com/blog/vectordb-de-witt) - benchANT, April 2024

<span id="footnote-21"></span>**[21](#footnote-anchor-21).** [DeWitt Clause discussion - Google Developer forums](https://discuss.google.dev/t/dewitt-clause/90532) - August 2022. Discusses older Google Cloud terms that required prior written consent.
