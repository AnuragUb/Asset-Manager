'use strict';

const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const db = require('./db');
const storage = require('./storage');

const PYTHON_CANDIDATES = [
  process.env.PROJECT_MAP_PYTHON,
  'python',
  'python3'
].filter(Boolean);

const SCRIPT_PATH = path.join(__dirname, 'cad_convert.py');
const DWG_TO_DXF = path.join(__dirname, 'dwgToDxf.mjs');
const POLL_MS = 2000;
let running = false;
let timer = null;

function resolvePython() {
  for (const cmd of PYTHON_CANDIDATES) {
    try {
      const { spawnSync } = require('child_process');
      const check = spawnSync(cmd, ['-c', 'import ezdxf'], { windowsHide: true, timeout: 15000 });
      if (check.status === 0) return cmd;
    } catch (_) { /* try next */ }
  }
  return PYTHON_CANDIDATES[0];
}

function isDwgPath(filePath) {
  const ext = path.extname(String(filePath || '')).toLowerCase();
  if (ext === '.dwg' || ext === '.dwh') return true;
  try {
    const fd = fs.openSync(filePath, 'r');
    const buf = Buffer.alloc(6);
    fs.readSync(fd, buf, 0, 6, 0);
    fs.closeSync(fd);
    return buf.slice(0, 4).toString('ascii') === 'AC10';
  } catch (_) {
    return false;
  }
}

function convertDwgToDxf(sourceAbs) {
  const dest = path.join(os.tmpdir(), `pm-${Date.now()}.dxf`);
  const { spawnSync } = require('child_process');
  const result = spawnSync(process.execPath, [DWG_TO_DXF, sourceAbs, dest], {
    windowsHide: true,
    encoding: 'utf8',
    timeout: 180000
  });
  if (result.status === 0 && fs.existsSync(dest) && fs.statSync(dest).size > 0) {
    return dest;
  }
  const detail = String(result.stderr || result.stdout || 'LibreDWG conversion failed').trim();
  throw new Error(detail.slice(0, 800));
}

function runPython(jobPayload) {
  return new Promise((resolve) => {
    const tmp = path.join(os.tmpdir(), `pm-job-${Date.now()}-${Math.random().toString(16).slice(2)}.json`);
    fs.writeFileSync(tmp, JSON.stringify(jobPayload));
    const args = [SCRIPT_PATH, '--job', tmp];
    const child = spawn(resolvePython(), args, {
      windowsHide: true,
      env: process.env
    });
    let stdout = '';
    let stderr = '';
    let settled = false;
    const finish = (payload) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try { fs.unlinkSync(tmp); } catch (_) {}
      resolve(payload);
    };
    const timer = setTimeout(() => {
      try { child.kill('SIGKILL'); } catch (_) {}
      const outPath = jobPayload && jobPayload.output_image;
      if (outPath && fs.existsSync(outPath) && fs.statSync(outPath).size > 0) {
        finish({ ok: true, rendered_image_path: outPath, error: 'Timed out after image was written' });
        return;
      }
      finish({ ok: false, error: 'CAD conversion timed out after 8 minutes' });
    }, 8 * 60 * 1000);
    child.stdout.on('data', (chunk) => { stdout += chunk.toString(); });
    child.stderr.on('data', (chunk) => { stderr += chunk.toString(); });
    child.on('error', (err) => {
      finish({ ok: false, error: `Python worker failed to start (${resolvePython()}): ${err.message}` });
    });
    child.on('close', (code) => {
      let parsed = null;
      try {
        const text = stdout.trim();
        const jsonStart = text.lastIndexOf('{');
        parsed = JSON.parse(jsonStart >= 0 ? text.slice(jsonStart) : '{}');
      } catch (_) {
        parsed = { ok: false, error: stdout.trim() || stderr.trim() || `Converter exited with code ${code}` };
      }
      if (!parsed.ok && stderr && !parsed.trace) parsed.trace = stderr.slice(-2000);
      if (!parsed.ok && jobPayload && jobPayload.output_image && fs.existsSync(jobPayload.output_image) && fs.statSync(jobPayload.output_image).size > 0) {
        parsed = { ok: true, rendered_image_path: jobPayload.output_image };
      }
      finish(parsed);
    });
  });
}

async function processJob(row) {
  const knex = db.getKnex();
  await knex('conversion_jobs').where({ id: row.id }).update({
    status: 'processing',
    started_at: knex.fn.now()
  });
  await knex('map_revisions').where({ id: row.map_revision_id }).update({
    processing_status: 'processing',
    error_message: null
  });

  const revision = await knex('map_revisions').where({ id: row.map_revision_id }).first();
  if (!revision) {
    throw new Error('Revision not found');
  }
  let sourceAbs = storage.absoluteFromStored(revision.source_file_path);
  if (isDwgPath(sourceAbs)) {
    try {
      sourceAbs = convertDwgToDxf(sourceAbs);
    } catch (err) {
      const message = err.message || String(err);
      await knex('conversion_jobs').where({ id: row.id }).update({
        status: 'failed',
        error_message: message,
        completed_at: knex.fn.now()
      });
      await knex('map_revisions').where({ id: row.map_revision_id }).update({
        processing_status: 'failed',
        error_message: message
      });
      return;
    }
  }
  const payload = row.payload || {};
  const action = row.job_type === 'render' ? 'render' : 'layers';
  const job = {
    action,
    source_path: sourceAbs,
    visible_layers: payload.visible_layers,
    background: payload.background || '#ffffff',
    dpi: payload.dpi || 150
  };
  if (action === 'render') {
    const map = await knex('maps').where({ id: revision.map_id }).first();
    const dirs = storage.revisionDirs(map.project_id, revision.revision_number);
    const outAbs = path.join(dirs.renderedDir, 'map.png');
    job.output_image = outAbs;
  }

  const result = await runPython(job);
  if (!result.ok) {
    const message = result.error || 'CAD conversion failed';
    await knex('conversion_jobs').where({ id: row.id }).update({
      status: 'failed',
      error_message: message,
      result: result,
      completed_at: knex.fn.now()
    });
    await knex('map_revisions').where({ id: row.map_revision_id }).update({
      processing_status: 'failed',
      error_message: message
    });
    return;
  }

  const patch = {
    processing_status: action === 'render' ? 'completed' : 'uploaded',
    error_message: null
  };
  if (Array.isArray(result.layers)) {
    patch.available_layers = result.layers;
  }
  if (action === 'render') {
    const map = await knex('maps').where({ id: revision.map_id }).first();
    const dirs = storage.revisionDirs(map.project_id, revision.revision_number);
    const outAbs = path.join(dirs.renderedDir, 'map.png');
    patch.rendered_image_path = storage.relativeFromRoot(outAbs);
    patch.image_width = result.image_width || null;
    patch.image_height = result.image_height || null;
    patch.conversion_configuration = JSON.stringify({
      visible_layers: payload.visible_layers || null,
      background: payload.background || '#ffffff',
      dpi: payload.dpi || 150
    });
  }
  if (Array.isArray(patch.available_layers)) {
    patch.available_layers = JSON.stringify(patch.available_layers);
  }

  await knex('map_revisions').where({ id: row.map_revision_id }).update(patch);
  if (action === 'render' && patch.rendered_image_path) {
    await knex('maps').where({ id: revision.map_id }).update({
      active_revision_id: revision.id,
      updated_at: knex.fn.now()
    });
  }
  await knex('conversion_jobs').where({ id: row.id }).update({
    status: 'completed',
    result,
    error_message: null,
    completed_at: knex.fn.now()
  });
}

async function tick() {
  if (running) return;
  running = true;
  try {
    await db.ready();
    const knex = db.getKnex();
    const next = await knex('conversion_jobs')
      .where({ status: 'queued' })
      .orderBy('created_at', 'asc')
      .first();
    if (next) await processJob(next);
  } catch (err) {
    console.warn('[ProjectMap] job runner:', err.message);
  } finally {
    running = false;
  }
}

function start() {
  if (timer) return;
  timer = setInterval(tick, POLL_MS);
  tick();
}

function stop() {
  if (timer) clearInterval(timer);
  timer = null;
}

async function enqueue({ projectId, revisionId, jobType, payload }) {
  const knex = db.getKnex();
  const [row] = await knex('conversion_jobs').insert({
    project_id: projectId,
    map_revision_id: revisionId,
    job_type: jobType,
    status: 'queued',
    payload: payload || {}
  }).returning('*');
  tick();
  return row;
}

module.exports = { start, stop, enqueue, tick };
