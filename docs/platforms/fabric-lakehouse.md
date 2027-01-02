---
tags: [intermediate, guide, fabric-lakehouse, cloud-platform]
---

# Microsoft Fabric Lakehouse SQL

BenchBox supports Microsoft Fabric Lakehouse SQL for **read-only query benchmarking**.

## Key Constraint

Fabric Lakehouse SQL endpoint is read-only:

- DDL is rejected (`CREATE`, `ALTER`, `DROP`)
- DML is rejected (`INSERT`, `UPDATE`, `DELETE`, `MERGE`)
- Query execution (`SELECT`) is supported

Load the data with Fabric Spark, then run the query phases on `fabric-lakehouse`.

## Installation

```bash
uv add benchbox --extra fabric
```

## Typical Workflow

First load the data with the [Fabric Spark Python API](fabric-spark.md#python-api). The command line cannot set the workspace and lakehouse IDs that it needs. Then run the query phases through the Lakehouse SQL endpoint:

```bash
benchbox run --platform fabric-lakehouse --benchmark tpch --scale 1 --phases power,throughput --non-interactive
```

## Adapter Configuration

- `workspace`: Fabric workspace name or GUID
- `lakehouse`: Lakehouse database name
- `server`: Optional explicit SQL endpoint (`<workspace>.sql.azuresynapse.net`)
- `auth_method`: `default_credential`, `service_principal`, or `interactive`

## Notes

- Dialect: `tsql`
- Authentication: Entra ID only
- Data loading and schema creation must be done through Spark
