# Project Map database boundary — Architecture Decision Record

**Status:** ACCEPTED  
**Date:** 3 December 2026  
**ID:** `ADR-PROJECT-MAP-001`  
**Related:** [`ASSETENGINE_PROJECT_MAP_ARCHITECTURE.md`](../../../ASSETENGINE_PROJECT_MAP_ARCHITECTURE.md)

---

## Problem

Project Map will store project configuration, conversion jobs, marker collections, and paths to large CAD/image files. Those workloads must not share tables with the AssetEngine operational database in a way that:

1. Competes with warehouse/lifecycle queries
2. Couples spatial schema evolution to AssetEngine migrations (`migrate:latest` is already unsafe on the live ledger)
3. Encourages duplicating asset rows “for foreign keys”

Two viable PostgreSQL options were evaluated.

---

## Options

### A — Separate PostgreSQL database (same server initially)

A database such as `asset_engine_project_map` on the existing Postgres instance, second Knex connection, own migration directory.

**Pros:** independent backup/restore, independent schema evolution, query isolation at the database level, easier later extraction. Matches existing dual-DB pattern (`asset_manager` vs `asset_manager_service`).

**Cons:** no cross-database foreign keys; two connection configs; must `CREATE DATABASE` on first boot.

### B — Separate schema in `asset_manager`

A `project_map` schema with real FKs to `assets`.

**Pros:** simpler ops, true FKs.

**Cons:** same cluster backup and autovacuum/WAL mix; spatial migrations still sit next to the fragile operational ledger; FKs would pull AssetEngine tables into Project Map’s lifecycle (delete/restore rules). The product rule is **logical** asset references, not ownership of assets.

---

## Decision

**Option A.** Dedicated database `asset_engine_project_map` (test: `asset_engine_project_map_test`) on the current PostgreSQL server. Files stay on a dedicated volume. Asset IDs on markers are nullable logical references, validated later through AssetEngine APIs — not duplicated rows and not cross-DB FKs.

A dedicated schema was rejected because the required relationship to assets is **not** a database-enforced ownership FK.

Autodesk Platform Services was rejected for conversion: facility drawings would leave the network, licensing/cost is unclear, and the existing Docker host can run local `ezdxf` for DXF.

Redis was not added as a job bus: one in-process poller is enough for the first deployment. Existing Redis remains cache-only.

---

## Consequences

- Express holds two Knex clients for this module: operational `db` (auth/RBAC) and `project-map/db.js`.
- Project Map bootstrap may `CREATE DATABASE` then `migrate.latest` **only** on that isolated database.
- AssetEngine RBAC keys are a named migration on the operational DB and must not be applied via casual `migrate:latest` on production without ops approval.
- Operators back up `asset_engine_project_map` and `project-map-storage` together.
- Moving to another Postgres host or object storage later does not require rewriting asset tables.
