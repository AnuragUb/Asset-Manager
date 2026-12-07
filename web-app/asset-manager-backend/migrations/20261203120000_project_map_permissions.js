/**
 * Project Map RBAC keys on the AssetEngine operational database.
 * Spatial tables live in a separate database; this migration only grants access.
 *
 * Named migrate only. Does not touch Project Map tables.
 *
 * @param { import("knex").Knex } knex
 */

const PERMISSIONS = [
  { key: 'project_map.view', description: 'View Project Map workspace / projects', category: 'page' },
  { key: 'project_map.edit', description: 'Edit Project Map drawings, revisions, and markers', category: 'action' },
  { key: 'project_map.manage', description: 'Create and configure Project Map projects', category: 'action' }
];

const VIEW_ROLES = [
  'superuser', 'admin', 'director', 'manager', 'logistics', 'Logistics Executive',
  'procurement', 'sales', 'user', 'it', 'it_user'
];
const EDIT_ROLES = [
  'superuser', 'admin', 'director', 'manager', 'logistics', 'Logistics Executive', 'it'
];
const MANAGE_ROLES = ['superuser', 'admin', 'director'];

exports.up = async function up(knex) {
  if (!(await knex.schema.hasTable('permissions')) || !(await knex.schema.hasTable('role_permissions'))) {
    return;
  }
  for (const row of PERMISSIONS) {
    const existing = await knex('permissions').where({ key: row.key }).first();
    if (existing) {
      await knex('permissions').where({ key: row.key }).update({
        description: row.description,
        category: row.category
      });
    } else {
      await knex('permissions').insert(row);
    }
  }

  async function grant(roleName, permissionKey) {
    const role = await knex('roles').where({ name: roleName }).first();
    if (!role) return;
    await knex('role_permissions')
      .insert({ role_name: roleName, permission_key: permissionKey })
      .onConflict(['role_name', 'permission_key'])
      .ignore();
  }

  for (const role of VIEW_ROLES) await grant(role, 'project_map.view');
  for (const role of EDIT_ROLES) await grant(role, 'project_map.edit');
  for (const role of MANAGE_ROLES) await grant(role, 'project_map.manage');
};

exports.down = async function down(knex) {
  if (!(await knex.schema.hasTable('role_permissions'))) return;
  const keys = PERMISSIONS.map((p) => p.key);
  await knex('role_permissions').whereIn('permission_key', keys).del();
  await knex('permissions').whereIn('key', keys).del();
};
