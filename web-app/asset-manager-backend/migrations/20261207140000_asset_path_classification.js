/**
 * Persist classification parsed from folder_path on assets.
 *
 * parent_folder / type / category / sub_category / make come from the path.
 * assets.category is no longer the login module (IT / Service).
 *
 * Apply with named migrate only. Never migrate:latest.
 *
 *   npx knex migrate:up 20261207140000_asset_path_classification.js --env production
 *
 * @param { import("knex").Knex } knex
 */

const { classifyFolderPath } = require('../lib/folderPathClassify');

exports.up = async function up(knex) {
  if (await knex.schema.hasTable('assets') && !(await knex.schema.hasColumn('assets', 'sub_category'))) {
    await knex.schema.alterTable('assets', (table) => {
      table.string('sub_category', 255).nullable();
    });
  }

  if (!(await knex.schema.hasTable('assets'))) return;
  const hasFolders = await knex.schema.hasTable('asset_folders');
  const hasKinds = await knex.schema.hasTable('asset_kinds');
  if (!hasFolders || !hasKinds) return;

  const folders = await knex('asset_folders').select('id', 'name', 'parentid', 'module');
  const kinds = await knex('asset_kinds').select('id', 'name', 'parentname', 'kind_role', 'module');
  const assets = await knex('assets').select('id', 'folder_path', 'parent_folder', 'type', 'category', 'make', 'sub_category');

  for (const asset of assets) {
    const path = String(asset.folder_path || '').trim();
    if (!path) continue;
    const classified = classifyFolderPath(path, folders, kinds);
    const patch = {};
    if (classified.parent_folder) patch.parent_folder = classified.parent_folder;
    if (classified.type) patch.type = classified.type;
    if (classified.category) patch.category = classified.category;
    if (classified.sub_category) patch.sub_category = classified.sub_category;
    if (classified.make) patch.make = classified.make;
    if (!Object.keys(patch).length) continue;
    await knex('assets').where({ id: asset.id }).update(patch);
  }
};

exports.down = async function down(knex) {
  if (await knex.schema.hasColumn('assets', 'sub_category')) {
    await knex.schema.alterTable('assets', (table) => table.dropColumn('sub_category'));
  }
};
