'use strict';

const fs = require('fs');
const path = require('path');
const { storageRoot } = require('./config');

function ensureRoot() {
  const root = storageRoot();
  fs.mkdirSync(root, { recursive: true });
  return root;
}

function assertSafeSegment(value, label) {
  const text = String(value || '');
  if (!/^[a-zA-Z0-9._-]+$/.test(text)) {
    throw new Error(`Invalid ${label}`);
  }
  return text;
}

function projectDir(projectId) {
  const root = ensureRoot();
  const dir = path.join(root, 'projects', assertSafeSegment(projectId, 'project id'));
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function revisionDirs(projectId, revisionNumber) {
  const rev = String(parseInt(revisionNumber, 10));
  if (!/^\d+$/.test(rev)) throw new Error('Invalid revision number');
  const base = projectDir(projectId);
  const sourceDir = path.join(base, 'drawings', 'source');
  const revisionDir = path.join(base, 'drawings', 'revisions', `revision_${rev.padStart(3, '0')}`);
  const renderedDir = path.join(base, 'rendered', `revision_${rev.padStart(3, '0')}`);
  const metadataDir = path.join(base, 'metadata');
  fs.mkdirSync(sourceDir, { recursive: true });
  fs.mkdirSync(revisionDir, { recursive: true });
  fs.mkdirSync(renderedDir, { recursive: true });
  fs.mkdirSync(metadataDir, { recursive: true });
  return { sourceDir, revisionDir, renderedDir, metadataDir };
}

function relativeFromRoot(absPath) {
  const root = ensureRoot();
  const resolved = path.resolve(absPath);
  if (!resolved.startsWith(root)) {
    throw new Error('Path escapes Project Map storage root');
  }
  return path.relative(root, resolved).split(path.sep).join('/');
}

function absoluteFromStored(storedPath) {
  if (!storedPath) return null;
  const root = ensureRoot();
  const resolved = path.resolve(root, storedPath);
  if (!resolved.startsWith(root)) {
    throw new Error('Path escapes Project Map storage root');
  }
  return resolved;
}

function sanitizeFilename(name) {
  const base = path.basename(String(name || 'upload')).replace(/[^a-zA-Z0-9._-]/g, '_');
  return base || 'upload.bin';
}

function readPngSize(filePath) {
  const fd = fs.openSync(filePath, 'r');
  const buf = Buffer.alloc(24);
  try {
    fs.readSync(fd, buf, 0, 24, 0);
  } finally {
    fs.closeSync(fd);
  }
  if (buf.toString('ascii', 1, 4) !== 'PNG') return null;
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

module.exports = {
  ensureRoot,
  projectDir,
  revisionDirs,
  relativeFromRoot,
  absoluteFromStored,
  sanitizeFilename,
  readPngSize
};
