'use strict';

const fs = require('fs');
const path = require('path');
const multer = require('multer');
const db = require('./db');
const storage = require('./storage');
const jobRunner = require('./jobRunner');
const { MAX_UPLOAD_BYTES, ALLOWED_CAD_EXT, ALLOWED_IMAGE_EXT } = require('./config');

function extOf(name) {
  return path.extname(String(name || '')).toLowerCase();
}

const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => {
      const tmp = path.join(storage.ensureRoot(), '_incoming');
      fs.mkdirSync(tmp, { recursive: true });
      cb(null, tmp);
    },
    filename: (req, file, cb) => {
      cb(null, `${Date.now()}-${storage.sanitizeFilename(file.originalname)}`);
    }
  }),
  limits: { fileSize: MAX_UPLOAD_BYTES },
  fileFilter: (req, file, cb) => {
    const ext = extOf(file.originalname);
    if (ALLOWED_CAD_EXT.has(ext) || ALLOWED_IMAGE_EXT.has(ext)) return cb(null, true);
    cb(new Error('Only DWG, DWH, DXF, or PNG files are accepted'));
  }
});

async function withDb(res, fn) {
  try {
    await db.ready();
    return await fn(db.getKnex());
  } catch (err) {
    console.error('[ProjectMap]', err);
    if (String(err.message || '').includes('Python') || String(err.message || '').includes('database')) {
      return res.status(503).json({ success: false, error: err.message });
    }
    return res.status(500).json({ success: false, error: err.message || 'Project Map error' });
  }
}

function clampCoord(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return Math.min(1, Math.max(0, n));
}

const MARKER_TYPES = new Set([
  'human', 'laptop', 'pc', 'printer', 'wifi',
  'keyboard', 'mouse', 'antivirus', 'microsoft', 'tally', 'autocad', 'adobe_pdf', 'mail',
  'color'
]);

function normalizeMarkerType(value) {
  const type = String(value || '').trim().toLowerCase();
  if (MARKER_TYPES.has(type)) return type;
  return 'laptop';
}

function clampSize(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 1;
  return Math.min(4, Math.max(0.2, n));
}

function clampSpan(value, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(1, Math.max(0.02, n));
}

function normalizeColor(value) {
  const text = String(value || '').trim();
  if (/^#[0-9a-fA-F]{6}$/.test(text)) return text;
  return '#2563EB';
}

function markerRowFromBody(marker, map) {
  const type = normalizeMarkerType(marker.marker_type);
  const isHuman = type === 'human';
  const isColor = type === 'color';
  return {
    map_id: map.id,
    map_revision_id: marker.map_revision_id || map.active_revision_id || null,
    marker_type: type,
    x: marker.x,
    y: marker.y,
    label: marker.label || null,
    asset_reference_id: isHuman || isColor ? null : (marker.asset_reference_id || null),
    employee_reference_id: isHuman ? (marker.employee_reference_id || null) : null,
    size: clampSize(marker.size),
    width: isColor ? clampSpan(marker.width, 0.12) : null,
    height: isColor ? clampSpan(marker.height, 0.1) : null,
    color: isColor ? normalizeColor(marker.color) : null,
    parent_id: null
  };
}

function presentMarker(row) {
  if (!row) return null;
  return {
    id: row.id,
    map_id: row.map_id,
    map_revision_id: row.map_revision_id,
    marker_type: normalizeMarkerType(row.marker_type),
    x: row.x,
    y: row.y,
    label: row.label,
    asset_reference_id: row.asset_reference_id,
    employee_reference_id: row.employee_reference_id,
    size: clampSize(row.size),
    width: row.width,
    height: row.height,
    color: row.color,
    parent_id: row.parent_id || null,
    created_at: row.created_at,
    updated_at: row.updated_at
  };
}

function presentProject(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    project_type: row.project_type,
    status: row.status,
    created_at: row.created_at,
    updated_at: row.updated_at
  };
}

function presentMap(row) {
  if (!row) return null;
  return {
    id: row.id,
    project_id: row.project_id,
    name: row.name,
    description: row.description,
    floor_label: row.floor_label,
    active_revision_id: row.active_revision_id,
    created_at: row.created_at,
    updated_at: row.updated_at
  };
}

function presentRevision(row) {
  if (!row) return null;
  return {
    id: row.id,
    map_id: row.map_id,
    revision_number: row.revision_number,
    source_original_name: row.source_original_name,
    has_source: Boolean(row.source_file_path),
    has_rendered_image: Boolean(row.rendered_image_path),
    image_width: row.image_width,
    image_height: row.image_height,
    drawing_units: row.drawing_units,
    conversion_configuration: row.conversion_configuration || {},
    available_layers: row.available_layers || [],
    processing_status: row.processing_status,
    error_message: row.error_message,
    created_at: row.created_at
  };
}

module.exports = function mountProjectMap({ app, authenticateJWT, requirePermission }) {
  const view = [authenticateJWT, requirePermission('project_map.view')];
  const edit = [authenticateJWT, requirePermission('project_map.edit')];
  const manage = [authenticateJWT, requirePermission('project_map.manage')];

  app.get('/api/project-map/health', authenticateJWT, async (req, res) => {
    const ok = await db.isReady();
    res.json({
      success: true,
      database: ok ? 'ready' : 'unavailable',
      storage: storage.ensureRoot()
    });
  });

  app.get('/api/project-map/projects', ...view, async (req, res) => {
    await withDb(res, async (knex) => {
      const rows = await knex('projects').orderBy('name', 'asc');
      res.json({ success: true, data: rows.map(presentProject) });
    });
  });

  app.post('/api/project-map/projects', ...manage, async (req, res) => {
    await withDb(res, async (knex) => {
      const name = String(req.body.name || '').trim();
      if (!name) return res.status(400).json({ success: false, error: 'name is required' });
      const [row] = await knex('projects').insert({
        name,
        description: req.body.description || null,
        project_type: req.body.project_type || 'facility',
        status: 'active'
      }).returning('*');
      const [map] = await knex('maps').insert({
        project_id: row.id,
        name: req.body.map_name || 'Primary Map'
      }).returning('*');
      res.status(201).json({ success: true, data: { ...presentProject(row), maps: [presentMap(map)] } });
    });
  });

  app.get('/api/project-map/projects/:projectId', ...view, async (req, res) => {
    await withDb(res, async (knex) => {
      const project = await knex('projects').where({ id: req.params.projectId }).first();
      if (!project) return res.status(404).json({ success: false, error: 'Project not found' });
      const maps = await knex('maps').where({ project_id: project.id }).orderBy('name', 'asc');
      res.json({ success: true, data: { ...presentProject(project), maps: maps.map(presentMap) } });
    });
  });

  app.get('/api/project-map/projects/:projectId/maps', ...view, async (req, res) => {
    await withDb(res, async (knex) => {
      const project = await knex('projects').where({ id: req.params.projectId }).first();
      if (!project) return res.status(404).json({ success: false, error: 'Project not found' });
      const maps = await knex('maps').where({ project_id: project.id }).orderBy('name', 'asc');
      res.json({ success: true, data: maps.map(presentMap) });
    });
  });

  app.post('/api/project-map/projects/:projectId/maps', ...edit, async (req, res) => {
    await withDb(res, async (knex) => {
      const project = await knex('projects').where({ id: req.params.projectId }).first();
      if (!project) return res.status(404).json({ success: false, error: 'Project not found' });
      const name = String(req.body.name || '').trim();
      if (!name) return res.status(400).json({ success: false, error: 'name is required' });
      const [map] = await knex('maps').insert({
        project_id: project.id,
        name,
        description: req.body.description || null,
        floor_label: req.body.floor_label || null
      }).returning('*');
      res.status(201).json({ success: true, data: presentMap(map) });
    });
  });

  app.get('/api/project-map/maps/:mapId', ...view, async (req, res) => {
    await withDb(res, async (knex) => {
      const map = await knex('maps').where({ id: req.params.mapId }).first();
      if (!map) return res.status(404).json({ success: false, error: 'Map not found' });
      const revisions = await knex('map_revisions').where({ map_id: map.id }).orderBy('revision_number', 'desc');
      const completed = revisions.find((r) => r.processing_status === 'completed' && r.rendered_image_path);
      const named = map.active_revision_id
        ? revisions.find((r) => String(r.id) === String(map.active_revision_id) && r.processing_status === 'completed' && r.rendered_image_path)
        : null;
      const active = named || completed || revisions[0] || null;
      res.json({
        success: true,
        data: {
          ...presentMap(map),
          active_revision: presentRevision(active),
          revisions: revisions.map(presentRevision)
        }
      });
    });
  });

  app.post('/api/project-map/maps/:mapId/drawings', ...edit, (req, res) => {
    upload.single('file')(req, res, async (err) => {
      if (err) return res.status(400).json({ success: false, error: err.message });
      if (!req.file) return res.status(400).json({ success: false, error: 'file is required' });
      await withDb(res, async (knex) => {
        const map = await knex('maps').where({ id: req.params.mapId }).first();
        if (!map) {
          fs.unlink(req.file.path, () => {});
          return res.status(404).json({ success: false, error: 'Map not found' });
        }
        const nextNum = Number((await knex('map_revisions').where({ map_id: map.id }).max('revision_number as n').first()).n || 0) + 1;
        const dirs = storage.revisionDirs(map.project_id, nextNum);
        let ext = extOf(req.file.originalname);
        if (ext === '.dwh') ext = '.dwg';
        const destName = `original${ext}`;
        const destAbs = path.join(ext === '.png' ? dirs.renderedDir : dirs.sourceDir, destName);
        fs.copyFileSync(req.file.path, destAbs);
        fs.unlink(req.file.path, () => {});

        let status = 'uploaded';
        let renderedRel = null;
        let width = null;
        let height = null;
        if (ext === '.png') {
          const size = storage.readPngSize(destAbs);
          width = size && size.width;
          height = size && size.height;
          renderedRel = storage.relativeFromRoot(destAbs);
          status = 'completed';
        }

        const [revision] = await knex('map_revisions').insert({
          map_id: map.id,
          revision_number: nextNum,
          source_original_name: req.file.originalname,
          source_file_path: ext === '.png' ? null : storage.relativeFromRoot(destAbs),
          rendered_image_path: renderedRel,
          image_width: width,
          image_height: height,
          processing_status: status,
          conversion_configuration: {}
        }).returning('*');

        let job = null;
        if (status === 'completed') {
          await knex('maps').where({ id: map.id }).update({
            active_revision_id: revision.id,
            updated_at: knex.fn.now()
          });
        } else {
          job = await jobRunner.enqueue({
            projectId: map.project_id,
            revisionId: revision.id,
            jobType: 'render',
            payload: { visible_layers: null, background: '#ffffff', dpi: 150 }
          });
        }

        res.status(201).json({
          success: true,
          data: presentRevision(revision),
          job_id: job && job.id
        });
      });
    });
  });

  app.post('/api/project-map/revisions/:revisionId/extract-layers', ...edit, async (req, res) => {
    await withDb(res, async (knex) => {
      const revision = await knex('map_revisions').where({ id: req.params.revisionId }).first();
      if (!revision) return res.status(404).json({ success: false, error: 'Revision not found' });
      const map = await knex('maps').where({ id: revision.map_id }).first();
      const job = await jobRunner.enqueue({
        projectId: map.project_id,
        revisionId: revision.id,
        jobType: 'layers',
        payload: {}
      });
      res.status(202).json({ success: true, data: { job_id: job.id, status: job.status } });
    });
  });

  app.post('/api/project-map/revisions/:revisionId/render', ...edit, async (req, res) => {
    await withDb(res, async (knex) => {
      const revision = await knex('map_revisions').where({ id: req.params.revisionId }).first();
      if (!revision) return res.status(404).json({ success: false, error: 'Revision not found' });
      if (!revision.source_file_path) {
        return res.status(400).json({ success: false, error: 'This revision has no CAD source to render' });
      }
      const map = await knex('maps').where({ id: revision.map_id }).first();
      const job = await jobRunner.enqueue({
        projectId: map.project_id,
        revisionId: revision.id,
        jobType: 'render',
        payload: {
            visible_layers: Object.prototype.hasOwnProperty.call(req.body || {}, 'visible_layers')
              ? req.body.visible_layers
              : null,
            background: req.body.background || '#ffffff',
            dpi: req.body.dpi || 150
          }
      });
      res.status(202).json({ success: true, data: { job_id: job.id, status: job.status } });
    });
  });

  app.post('/api/project-map/revisions/:revisionId/publish', ...edit, async (req, res) => {
    await withDb(res, async (knex) => {
      const revision = await knex('map_revisions').where({ id: req.params.revisionId }).first();
      if (!revision) return res.status(404).json({ success: false, error: 'Revision not found' });
      if (revision.processing_status !== 'completed' || !revision.rendered_image_path) {
        return res.status(400).json({ success: false, error: 'Revision has no completed rendered image' });
      }
      await knex('maps').where({ id: revision.map_id }).update({
        active_revision_id: revision.id,
        updated_at: knex.fn.now()
      });
      res.json({ success: true, data: presentRevision(revision) });
    });
  });

  app.get('/api/project-map/jobs/:jobId', ...view, async (req, res) => {
    await withDb(res, async (knex) => {
      const job = await knex('conversion_jobs').where({ id: req.params.jobId }).first();
      if (!job) return res.status(404).json({ success: false, error: 'Job not found' });
      const revision = await knex('map_revisions').where({ id: job.map_revision_id }).first();
      res.json({
        success: true,
        data: {
          id: job.id,
          status: job.status,
          job_type: job.job_type,
          error_message: job.error_message,
          started_at: job.started_at,
          completed_at: job.completed_at,
          revision: presentRevision(revision)
        }
      });
    });
  });

  app.get('/api/project-map/maps/:mapId/image', ...view, async (req, res) => {
    await withDb(res, async (knex) => {
      const map = await knex('maps').where({ id: req.params.mapId }).first();
      if (!map) return res.status(404).json({ success: false, error: 'Map not found' });
      let revision = null;
      if (req.query.revision_id) {
        revision = await knex('map_revisions').where({ id: req.query.revision_id, map_id: map.id }).first();
      } else if (map.active_revision_id) {
        revision = await knex('map_revisions').where({ id: map.active_revision_id }).first();
      }
      if (!revision || !revision.rendered_image_path) {
        return res.status(404).json({ success: false, error: 'No rendered image for this map' });
      }
      const abs = storage.absoluteFromStored(revision.rendered_image_path);
      if (!fs.existsSync(abs)) {
        return res.status(404).json({ success: false, error: 'Rendered image file is missing' });
      }
      res.setHeader('Cache-Control', 'private, no-store, must-revalidate');
      res.sendFile(abs);
    });
  });

  app.get('/api/project-map/maps/:mapId/markers', ...view, async (req, res) => {
    await withDb(res, async (knex) => {
      const map = await knex('maps').where({ id: req.params.mapId }).first();
      if (!map) return res.status(404).json({ success: false, error: 'Map not found' });
      const rows = await knex('map_markers').where({ map_id: map.id }).orderBy('created_at', 'asc');
      res.json({
        success: true,
        data: rows.map(presentMarker)
      });
    });
  });

  app.put('/api/project-map/maps/:mapId/markers', ...edit, async (req, res) => {
    await withDb(res, async (knex) => {
      const map = await knex('maps').where({ id: req.params.mapId }).first();
      if (!map) return res.status(404).json({ success: false, error: 'Map not found' });
      const incoming = Array.isArray(req.body.markers) ? req.body.markers : null;
      if (!incoming) return res.status(400).json({ success: false, error: 'markers array is required' });
      await knex.transaction(async (trx) => {
        await trx.raw('SELECT pg_advisory_xact_lock(hashtext(?))', [`project-map-markers:${map.id}`]);
        await trx('map_markers').where({ map_id: map.id }).del();
        const idMap = {};
        const usedIds = new Set();
        const inserted = [];
        for (const marker of incoming) {
          const x = clampCoord(marker.x);
          const y = clampCoord(marker.y);
          if (x == null || y == null) continue;
          const row = markerRowFromBody({ ...marker, x, y }, map);
          const clientId = String(marker.id || marker.client_id || '');
          const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(clientId);
          if (isUuid && !usedIds.has(clientId.toLowerCase())) {
            row.id = clientId;
            usedIds.add(clientId.toLowerCase());
          }
          const [saved] = await trx('map_markers').insert(row).returning('*');
          if (clientId) idMap[clientId] = saved.id;
          idMap[saved.id] = saved.id;
          inserted.push({ saved, parentClientId: marker.parent_id || null });
        }
        for (const item of inserted) {
          const parentId = item.parentClientId && idMap[String(item.parentClientId)];
          if (!parentId || parentId === item.saved.id) continue;
          await trx('map_markers').where({ id: item.saved.id }).update({ parent_id: parentId });
        }
      });
      const rows = await knex('map_markers').where({ map_id: map.id }).orderBy('created_at', 'asc');
      res.json({ success: true, data: rows.map(presentMarker) });
    });
  });

  app.post('/api/project-map/maps/:mapId/markers', ...edit, async (req, res) => {
    await withDb(res, async (knex) => {
      const map = await knex('maps').where({ id: req.params.mapId }).first();
      if (!map) return res.status(404).json({ success: false, error: 'Map not found' });
      const x = clampCoord(req.body.x);
      const y = clampCoord(req.body.y);
      if (x == null || y == null) return res.status(400).json({ success: false, error: 'x and y must be normalized 0–1 coordinates' });
      const [row] = await knex('map_markers').insert(markerRowFromBody({
        ...req.body,
        x,
        y
      }, map)).returning('*');
      res.status(201).json({ success: true, data: presentMarker(row) });
    });
  });

  app.patch('/api/project-map/markers/:markerId', ...edit, async (req, res) => {
    await withDb(res, async (knex) => {
      const existing = await knex('map_markers').where({ id: req.params.markerId }).first();
      if (!existing) return res.status(404).json({ success: false, error: 'Marker not found' });
      const patch = { updated_at: knex.fn.now() };
      if (req.body.x != null) {
        const x = clampCoord(req.body.x);
        if (x == null) return res.status(400).json({ success: false, error: 'invalid x' });
        patch.x = x;
      }
      if (req.body.y != null) {
        const y = clampCoord(req.body.y);
        if (y == null) return res.status(400).json({ success: false, error: 'invalid y' });
        patch.y = y;
      }
      if (req.body.label !== undefined) patch.label = req.body.label;
      if (req.body.marker_type) patch.marker_type = normalizeMarkerType(req.body.marker_type);
      const nextType = patch.marker_type || existing.marker_type;
      if (normalizeMarkerType(nextType) === 'human') {
        if (req.body.employee_reference_id !== undefined) patch.employee_reference_id = req.body.employee_reference_id || null;
        patch.asset_reference_id = null;
      } else {
        if (req.body.asset_reference_id !== undefined) patch.asset_reference_id = req.body.asset_reference_id || null;
        patch.employee_reference_id = null;
      }
      const [row] = await knex('map_markers').where({ id: existing.id }).update(patch).returning('*');
      res.json({ success: true, data: presentMarker(row) });
    });
  });

  app.delete('/api/project-map/markers/:markerId', ...edit, async (req, res) => {
    await withDb(res, async (knex) => {
      const deleted = await knex('map_markers').where({ id: req.params.markerId }).del();
      if (!deleted) return res.status(404).json({ success: false, error: 'Marker not found' });
      res.json({ success: true });
    });
  });
};
