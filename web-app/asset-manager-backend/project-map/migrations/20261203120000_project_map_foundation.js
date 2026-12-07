/**
 * Project Map foundation schema. Lives only on the dedicated Project Map database.
 *
 * @param { import("knex").Knex } knex
 */

const CINEOM_PROJECT_ID = '00000000-0000-4000-8000-000000000001';
const CINEOM_MAP_ID = '00000000-0000-4000-8000-000000000002';

exports.up = async function up(knex) {
  await knex.raw('CREATE EXTENSION IF NOT EXISTS pgcrypto');

  await knex.schema.createTable('projects', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.text('name').notNullable();
    table.text('description');
    table.text('project_type').notNullable().defaultTo('facility');
    table.text('status').notNullable().defaultTo('active');
    table.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    table.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
  });

  await knex.schema.createTable('maps', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.uuid('project_id').notNullable().references('id').inTable('projects').onDelete('CASCADE');
    table.text('name').notNullable();
    table.text('description');
    table.text('floor_label');
    table.uuid('active_revision_id').nullable();
    table.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    table.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    table.index(['project_id']);
  });

  await knex.schema.createTable('map_revisions', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.uuid('map_id').notNullable().references('id').inTable('maps').onDelete('CASCADE');
    table.integer('revision_number').notNullable();
    table.text('source_original_name');
    table.text('source_file_path');
    table.text('rendered_image_path');
    table.integer('image_width');
    table.integer('image_height');
    table.text('drawing_units');
    table.jsonb('conversion_configuration').notNullable().defaultTo('{}');
    table.jsonb('available_layers').notNullable().defaultTo('[]');
    table.text('processing_status').notNullable().defaultTo('uploaded');
    table.text('error_message');
    table.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    table.unique(['map_id', 'revision_number']);
    table.index(['map_id']);
  });

  await knex.schema.alterTable('maps', (table) => {
    table.foreign('active_revision_id').references('id').inTable('map_revisions').onDelete('SET NULL');
  });

  await knex.schema.createTable('conversion_jobs', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.uuid('project_id').notNullable().references('id').inTable('projects').onDelete('CASCADE');
    table.uuid('map_revision_id').notNullable().references('id').inTable('map_revisions').onDelete('CASCADE');
    table.text('job_type').notNullable();
    table.text('status').notNullable().defaultTo('queued');
    table.jsonb('payload').notNullable().defaultTo('{}');
    table.jsonb('result').notNullable().defaultTo('{}');
    table.text('error_message');
    table.timestamp('started_at', { useTz: true });
    table.timestamp('completed_at', { useTz: true });
    table.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    table.index(['status', 'created_at']);
    table.index(['map_revision_id']);
  });

  await knex.schema.createTable('map_markers', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.uuid('map_id').notNullable().references('id').inTable('maps').onDelete('CASCADE');
    table.uuid('map_revision_id').nullable().references('id').inTable('map_revisions').onDelete('SET NULL');
    table.text('marker_type').notNullable().defaultTo('generic');
    table.double('x').notNullable();
    table.double('y').notNullable();
    table.text('label');
    table.text('asset_reference_id').nullable();
    table.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    table.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    table.index(['map_id']);
  });

  await knex.schema.createTable('map_zones', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.uuid('map_id').notNullable().references('id').inTable('maps').onDelete('CASCADE');
    table.text('name').notNullable();
    table.text('zone_type').notNullable().defaultTo('room');
    table.jsonb('geometry').notNullable().defaultTo('{}');
    table.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    table.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    table.index(['map_id']);
  });

  await knex('projects').insert({
    id: CINEOM_PROJECT_ID,
    name: 'Cineom Facility Project',
    description: 'Primary Cineom facility spatial map. First Project Map project; not a hardcoded special case in application logic.',
    project_type: 'facility',
    status: 'active'
  });

  await knex('maps').insert({
    id: CINEOM_MAP_ID,
    project_id: CINEOM_PROJECT_ID,
    name: 'Facility Map',
    description: 'Default map for the Cineom facility. Upload a DWG or DXF drawing to create the first revision.',
    floor_label: null
  });
};

exports.down = async function down(knex) {
  await knex.schema.alterTable('maps', (table) => {
    table.dropForeign(['active_revision_id']);
  });
  await knex.schema.dropTableIfExists('map_zones');
  await knex.schema.dropTableIfExists('map_markers');
  await knex.schema.dropTableIfExists('conversion_jobs');
  await knex.schema.dropTableIfExists('map_revisions');
  await knex.schema.dropTableIfExists('maps');
  await knex.schema.dropTableIfExists('projects');
};
