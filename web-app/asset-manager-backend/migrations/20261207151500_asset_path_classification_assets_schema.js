/**
 * Apply folder_path classification on assets.assets.
 *
 * The previous named file recorded as applied against public (no live assets
 * table). This file targets the assets schema the app actually uses.
 *
 * Apply with named migrate only. Never migrate:latest.
 *
 *   npx knex migrate:up 20261207151500_asset_path_classification_assets_schema.js --env production
 *
 * @param { import("knex").Knex } knex
 */

const { classifyFolderPath, buildClassifyIndex } = require('../lib/folderPathClassify');

const SCHEMA = 'assets';

exports.up = async function up(knex) {
  const hasAssets = await knex.schema.withSchema(SCHEMA).hasTable('assets');
  if (!hasAssets) return;

  if (!(await knex.schema.withSchema(SCHEMA).hasColumn('assets', 'sub_category'))) {
    await knex.schema.withSchema(SCHEMA).alterTable('assets', (table) => {
      table.string('sub_category', 255).nullable();
    });
  }

  const hasFolders = await knex.schema.withSchema(SCHEMA).hasTable('asset_folders');
  const hasKinds = await knex.schema.withSchema(SCHEMA).hasTable('asset_kinds');
  const folders = hasFolders
    ? await knex('asset_folders').withSchema(SCHEMA).select('id', 'name', 'parentid', 'module')
    : [];
  const kinds = hasKinds
    ? await knex('asset_kinds').withSchema(SCHEMA).select('id', 'name', 'parentname', 'kind_role', 'module')
    : [];
  const index = buildClassifyIndex(folders, kinds);

  const rows = await knex('assets').withSchema(SCHEMA).select('id', 'folder_path');
  for (const asset of rows) {
    const path = String(asset.folder_path || '').trim();
    if (!path) continue;
    const classified = classifyFolderPath(path, folders, kinds, index);
    const patch = {};
    if (classified.parent_folder) patch.parent_folder = classified.parent_folder;
    if (classified.type) patch.type = classified.type;
    if (classified.category) patch.category = classified.category;
    if (classified.sub_category) patch.sub_category = classified.sub_category;
    if (classified.make) patch.make = classified.make;
    if (!Object.keys(patch).length) continue;
    await knex('assets').withSchema(SCHEMA).where({ id: asset.id }).update(patch);
  }
};

exports.down = async function down(knex) {
  if (await knex.schema.withSchema(SCHEMA).hasColumn('assets', 'sub_category')) {
    await knex.schema.withSchema(SCHEMA).alterTable('assets', (table) => table.dropColumn('sub_category'));
  }
};
