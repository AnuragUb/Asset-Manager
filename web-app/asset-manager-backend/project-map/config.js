'use strict';

const path = require('path');

function envName() {
  return process.env.NODE_ENV || 'development';
}

function projectMapDatabaseName() {
  if (process.env.PROJECT_MAP_DB_NAME) return process.env.PROJECT_MAP_DB_NAME;
  return envName() === 'test' ? 'asset_engine_project_map_test' : 'asset_engine_project_map';
}

function storageRoot() {
  return path.resolve(
    process.env.PROJECT_MAP_STORAGE_ROOT
      || path.join(__dirname, '../../../project-map-storage')
  );
}

const MAX_UPLOAD_BYTES = Number(process.env.PROJECT_MAP_MAX_UPLOAD_BYTES || 50 * 1024 * 1024);

const ALLOWED_CAD_EXT = new Set(['.dwg', '.dwh', '.dxf']);
const ALLOWED_IMAGE_EXT = new Set(['.png']);

module.exports = {
  envName,
  projectMapDatabaseName,
  storageRoot,
  MAX_UPLOAD_BYTES,
  ALLOWED_CAD_EXT,
  ALLOWED_IMAGE_EXT
};
