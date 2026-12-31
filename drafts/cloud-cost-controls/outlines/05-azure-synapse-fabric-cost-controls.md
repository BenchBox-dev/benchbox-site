# Companion Outline: Azure Synapse and Fabric cost controls (Post #5)

**Maintained draft:** [`../drafts/05-azure-synapse-fabric-cost-controls.md`](../drafts/05-azure-synapse-fabric-cost-controls.md)
**Status:** Held pending live Azure Synapse/Fabric pricing and `az` CLI verification before 2027 publication.

**Scope and pre-publication gates:**

- Cover whole-hour high-water DWU billing on Synapse Dedicated SQL, `trap cleanup EXIT` resume-run-pause scripts, Synapse Serverless SQL `sp_set_data_processed_limit` (noting in-flight crossing queries finish), Synapse Spark `create` with required `--spark-version` and valid alphanumeric names, Microsoft Fabric `trap`-guarded suspend + throttling caveat + **destructive-load warning**, and Cost Management budgets scoped to the matching resource group.
- Verify live Azure list rates, CLI extension commands, and Bicep/Action Group links before lifting `hold:`.
