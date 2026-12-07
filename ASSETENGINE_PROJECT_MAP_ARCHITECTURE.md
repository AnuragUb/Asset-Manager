# AssetEngine — Project Map architecture

**Status:** Implemented foundation (December 2026)  
**Module:** independent top-level workspace, not part of the Asset Register  
**Related ADR:** [`docs/Architecture_and_ADRs/01_adrs/PROJECT_MAP_DATABASE_BOUNDARY_ADR.md`](docs/Architecture_and_ADRs/01_adrs/PROJECT_MAP_DATABASE_BOUNDARY_ADR.md)

---

## Purpose

Project Map is a spatial management module. It stores projects, CAD revisions, rendered map images, and marker coordinates. AssetEngine remains the source of truth for asset records. Markers may later hold `asset_reference_id`; they must not duplicate asset master data.

Cineom Facility Project is the first seeded project. Application logic does not treat Cineom as a special case.

---

## Why this is not React

Live AssetEngine UI is a vanilla JS SPA (`ADR-FRONTEND-001`). React and `react-konva` are deferred. Project Map follows the existing stack:

- Header entry + hash route `#project-map-view`
- ES module loaded only when the nav item is clicked (`import()` via `loadViewExport`)
- Konva.js (vanilla) for pan/zoom/markers, not React

This keeps Project Map out of the initial application module graph.

---

## Responsibility split

| AssetEngine DB | Project Map DB |
|---|---|
| Assets, categories, serials, status, history | Projects, maps, revisions, jobs |
| Inventory | Marker coordinates, zones |
| Auth / RBAC catalog | CAD metadata and file paths |

Files (DWG/DXF/PNG) live on disk under `project-map-storage/`, never as PostgreSQL BYTEA.

---

## Database

**Decision:** dedicated PostgreSQL database on the same server.

- Dev/prod: `asset_engine_project_map` (`PROJECT_MAP_DB_NAME`)
- Test: `asset_engine_project_map_test`
- Created automatically if missing (connects to `postgres` maintenance DB)
- Own Knex migration ledger: `web-app/asset-manager-backend/project-map/migrations/`
- AssetEngine permissions for the module are a **named** migration on the operational DB: `20261203120000_project_map_permissions.js`

Asset references are logical (`map_markers.asset_reference_id` text, nullable). PostgreSQL cannot enforce FKs across databases. That is accepted; validation will go through AssetEngine APIs when assignment is implemented.

---

## Storage

```
project-map-storage/
  projects/{project_id}/
    drawings/source/
    drawings/revisions/revision_NNN/
    rendered/revision_NNN/map.png
    metadata/
```

Docker volume: `project_map_storage` → `/app/project-map-storage`.  
Env: `PROJECT_MAP_STORAGE_ROOT`.  
Upload cap: 50 MB (`PROJECT_MAP_MAX_UPLOAD_BYTES`). Paths are resolved inside the storage root (no traversal). Images are served only through authenticated `/api/project-map/maps/:id/image`.

---

## Conversion pipeline

1. Upload DWG/DXF (or PNG as a ready map).
2. Job queued in `conversion_jobs` (`queued` → `processing` → `completed` | `failed`).
3. In-process Node poller (2s) spawns Python `cad_convert.py`. **No new Redis.** Redis already exists for cache; it is not used as a conversion queue.
4. DXF: `ezdxf` + matplotlib backend.
5. DWG: `ezdxf.addons.odafc` if ODA File Converter is installed; otherwise a clear error (export DXF).
6. Layer list stored on the revision; user selects layers; render writes PNG.
7. Publish sets `maps.active_revision_id`.

Conversion is asynchronous and does not run on AssetEngine startup. CPU/memory: matplotlib rendering of large drawings can be heavy; the worker processes **one job at a time**.

**Conversion fidelity:** unverified against a representative Cineom DWG in this delivery. DXF/PNG paths are implemented; DWG depends on ODA.

---

## Coordinates

Markers store **normalized image coordinates** `x, y` in `[0, 1]`:

`x = imageX / imageWidth`, `y = imageY / imageHeight`.

They are independent of browser size, zoom, and pan. The viewer transforms screen → image → normalized. Markers belong to a **map** (survive revision swaps) and optionally record `map_revision_id` of last placement.

---

## APIs (called only after Project Map is opened)

| Method | Path | Permission |
|---|---|---|
| GET | `/api/project-map/projects` | `project_map.view` |
| POST | `/api/project-map/projects` | `project_map.manage` |
| GET | `/api/project-map/projects/:id` | `project_map.view` |
| GET/POST | `/api/project-map/projects/:id/maps` | view / edit |
| GET | `/api/project-map/maps/:id` | view |
| POST | `/api/project-map/maps/:id/drawings` | edit |
| POST | `/api/project-map/revisions/:id/extract-layers` | edit |
| POST | `/api/project-map/revisions/:id/render` | edit |
| POST | `/api/project-map/revisions/:id/publish` | edit |
| GET | `/api/project-map/jobs/:id` | view |
| GET | `/api/project-map/maps/:id/image` | view |
| GET/PUT/POST | `/api/project-map/maps/:id/markers` | view / edit |
| PATCH/DELETE | `/api/project-map/markers/:id` | edit |

NGINX: existing `/api` reverse proxy is sufficient. No new public static CAD directory.

---

## Frontend lazy loading

`main.js` does **not** import Project Map at boot. Clicking **Project Map** dynamically imports `projectMap.js`, which then loads Konva and fetches project **metadata only**. CAD files and map images load only after a map is opened. Leaving the view calls `destroyProjectMapView()` (Konva stage + object URLs).

---

## Auth

Uses existing JWT (`authenticateJWT` + `requirePermission`). Keys:

- `project_map.view` — landing + open maps
- `project_map.edit` — upload, render, markers
- `project_map.manage` — create projects

Distinct from legacy **Projects** (`nav-projects` / `project.view`), which remains a hidden procurement/kanban module.

---

## Docker / ops

Compose (dev/test file only): volume `project_map_storage`, env `PROJECT_MAP_DB_NAME`.  
Dockerfile installs Python CAD libraries when the image is rebuilt. Existing AssetEngine containers keep working if Project Map DB init fails (routes return 503; server still listens).

Production `docker-compose.prod.yml` was **not** changed in this delivery.

---

## Files added / touched (this foundation)

**New**

- `web-app/asset-manager-backend/project-map/*`
- `web-app/asset-manager-backend/migrations/20261203120000_project_map_permissions.js`
- `web-app/asset-manager-frontend/js/projectMap.js`
- `web-app/asset-manager-frontend/js/projectMapViewer.js`
- `web-app/asset-manager-frontend/static/project-map.css`
- `project-map-storage/`
- this document + ADR

**Modified (surgical)**

- `server.js` — mount router + start job runner
- `permissionCatalog.js` — new keys
- `docker-compose.yml`, `Dockerfile`, `.gitignore`
- `index.html`, `main.js`, `utils.js`, `rbac.js`

Not rewritten: Asset Register, inventory, lifecycle engines, React migration.

---

## Deferred (intentionally)

- Marker → asset assignment UI
- Zones geometry editor
- Multi-floor hierarchy UI (columns exist: `floor_label`, `map_zones`)
- S3/object storage adapter
- Autodesk Platform Services (cloud, cost, drawing leaves the network)
- Redis job queue
- Production compose / 118 host changes
