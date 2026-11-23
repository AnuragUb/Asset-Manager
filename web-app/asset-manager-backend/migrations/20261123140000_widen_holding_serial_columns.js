/**
 * Holding serials are stored as one encrypted string.
 * Deterministic encryption of a 112-character serial is 260 characters,
 * and a 128-character serial is 292. assets.srno and assets.serialno were
 * varchar(255), so a cell of comma-separated serials failed the insert
 * even when every value was within 128 characters.
 *
 * Widen length-limited srno / serialno columns on the asset and inventory
 * holdings to text. Values already stored are unchanged.
 *
 * Apply with named migrate only. Never migrate:latest.
 *   npx knex migrate:up 20261123140000_widen_holding_serial_columns.js --env development
 *
 * @param { import("knex").Knex } knex
 */

const TABLES = ['assets', 'inventory_items'];
const COLUMNS = ['srno', 'serialno'];

function ident(name) {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) {
    throw new Error(`Unexpected identifier ${name}`);
  }
  return name;
}

async function serialColumns(knex, limitedOnly) {
  const found = await knex.raw(`
    SELECT n.nspname AS schema_name, c.relname AS table_name, a.attname AS column_name,
           t.typname AS type_name, a.atttypmod AS type_mod
    FROM pg_attribute a
    JOIN pg_class c ON c.oid = a.attrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    JOIN pg_type t ON t.oid = a.atttypid
    WHERE c.relkind = 'r'
      AND c.relname = ANY(?)
      AND a.attname = ANY(?)
      AND NOT a.attisdropped
      AND n.nspname NOT IN ('pg_catalog', 'information_schema')
      AND (
        (? = true AND t.typname = 'varchar' AND a.atttypmod > 0)
        OR (? = false AND t.typname = 'text')
      )
    ORDER BY n.nspname, c.relname, a.attname
  `, [TABLES, COLUMNS, limitedOnly, limitedOnly]);
  return found.rows;
}

async function viewsOnRelation(knex, schema, table, column) {
  const found = await knex.raw(`
    SELECT DISTINCT nv.nspname AS schema_name, v.relname AS view_name,
           pg_get_viewdef(v.oid, true) AS definition
    FROM pg_depend d
    JOIN pg_rewrite rw ON rw.oid = d.objid
    JOIN pg_class v ON v.oid = rw.ev_class
    JOIN pg_namespace nv ON nv.oid = v.relnamespace
    JOIN pg_attribute a ON a.attrelid = d.refobjid AND a.attnum = d.refobjsubid AND NOT a.attisdropped
    JOIN pg_class t ON t.oid = a.attrelid
    JOIN pg_namespace nt ON nt.oid = t.relnamespace
    WHERE nt.nspname = ?
      AND t.relname = ?
      AND v.relkind = 'v'
      AND v.oid <> t.oid
      AND (? = '' OR a.attname = ?)
  `, [schema, table, column, column]);
  return found.rows;
}

async function collectViews(knex, columns) {
  const views = new Map();
  const pending = columns.map((col) => ({
    schema_name: col.schema_name,
    table_name: col.table_name,
    column_name: col.column_name
  }));
  const seenRelations = new Set();
  while (pending.length) {
    const rel = pending.shift();
    const key = `${rel.schema_name}.${rel.table_name}.${rel.column_name || ''}`;
    if (seenRelations.has(key)) continue;
    seenRelations.add(key);
    const found = await viewsOnRelation(knex, rel.schema_name, rel.table_name, rel.column_name || '');
    for (const view of found) {
      const viewKey = `${view.schema_name}.${view.view_name}`;
      if (!views.has(viewKey)) {
        views.set(viewKey, view);
        pending.push({ schema_name: view.schema_name, table_name: view.view_name, column_name: '' });
      }
    }
  }
  return [...views.values()];
}

async function grantsFor(knex, schema, name) {
  const found = await knex.raw(`
    SELECT grantee, privilege_type
    FROM information_schema.role_table_grants
    WHERE table_schema = ? AND table_name = ?
  `, [schema, name]);
  return found.rows.filter((row) => /^(SELECT|INSERT|UPDATE|DELETE|TRUNCATE|REFERENCES|TRIGGER)$/.test(row.privilege_type));
}

async function withViewsAside(knex, columns, change) {
  const views = await collectViews(knex, columns);
  const saved = [];
  for (const view of views) {
    saved.push({
      ...view,
      grants: await grantsFor(knex, view.schema_name, view.view_name)
    });
  }
  for (const view of [...saved].reverse()) {
    await knex.raw(`DROP VIEW ${ident(view.schema_name)}.${ident(view.view_name)}`);
  }
  await change();
  for (const view of saved) {
    await knex.raw(`CREATE VIEW ${ident(view.schema_name)}.${ident(view.view_name)} AS ${view.definition}`);
    for (const grant of view.grants) {
      const grantee = grant.grantee === 'PUBLIC' ? 'PUBLIC' : ident(grant.grantee);
      await knex.raw(
        `GRANT ${grant.privilege_type} ON ${ident(view.schema_name)}.${ident(view.view_name)} TO ${grantee}`
      );
    }
  }
}

exports.up = async function up(knex) {
  const columns = await serialColumns(knex, true);
  if (!columns.length) return;
  await withViewsAside(knex, columns, async () => {
    for (const col of columns) {
      await knex.raw(
        `ALTER TABLE ${ident(col.schema_name)}.${ident(col.table_name)} ALTER COLUMN ${ident(col.column_name)} TYPE text`
      );
    }
  });
};

exports.down = async function down(knex) {
  const columns = await serialColumns(knex, false);
  if (!columns.length) return;
  for (const col of columns) {
    const tooLong = await knex.raw(
      `SELECT 1 FROM ${ident(col.schema_name)}.${ident(col.table_name)} WHERE length(${ident(col.column_name)}) > 255 LIMIT 1`
    );
    if (tooLong.rows.length) {
      throw new Error(`STOP: ${col.schema_name}.${col.table_name}.${col.column_name} has a value longer than 255 characters`);
    }
  }
  await withViewsAside(knex, columns, async () => {
    for (const col of columns) {
      await knex.raw(
        `ALTER TABLE ${ident(col.schema_name)}.${ident(col.table_name)} ALTER COLUMN ${ident(col.column_name)} TYPE varchar(255)`
      );
    }
  });
};
