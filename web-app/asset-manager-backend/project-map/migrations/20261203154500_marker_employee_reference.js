/**
 * Human markers store an employee id, not an asset id.
 * Asset kinds keep using asset_reference_id (logical id only; no FK).
 *
 * @param { import("knex").Knex } knex
 */

exports.up = async function up(knex) {
  await knex.schema.alterTable('map_markers', (table) => {
    table.text('employee_reference_id').nullable();
    table.index(['employee_reference_id']);
  });
};

exports.down = async function down(knex) {
  await knex.schema.alterTable('map_markers', (table) => {
    table.dropIndex(['employee_reference_id']);
    table.dropColumn('employee_reference_id');
  });
};
