/**
 * Marker size, color-tag geometry, and parent grouping (logical ids, no FK).
 *
 * @param { import("knex").Knex } knex
 */

exports.up = async function up(knex) {
  await knex.schema.alterTable('map_markers', (table) => {
    table.double('size').notNullable().defaultTo(1);
    table.double('width').nullable();
    table.double('height').nullable();
    table.text('color').nullable();
    table.text('parent_id').nullable();
    table.index(['parent_id']);
  });
};

exports.down = async function down(knex) {
  await knex.schema.alterTable('map_markers', (table) => {
    table.dropIndex(['parent_id']);
    table.dropColumn('parent_id');
    table.dropColumn('color');
    table.dropColumn('height');
    table.dropColumn('width');
    table.dropColumn('size');
  });
};
