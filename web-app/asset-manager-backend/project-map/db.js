'use strict';

const path = require('path');
const knexLib = require('knex');
const knexfile = require('../knexfile');
const { envName, projectMapDatabaseName } = require('./config');

let knex = null;
let readyPromise = null;

function adminConnectionConfig() {
  const environment = envName();
  const base = knexfile[environment] || knexfile.development;
  return {
    ...base,
    connection: {
      ...(base.connection || {}),
      database: process.env.PROJECT_MAP_ADMIN_DB || 'postgres'
    }
  };
}

function projectMapKnexConfig() {
  const environment = envName();
  const base = knexfile[environment] || knexfile.development;
  return {
    ...base,
    connection: {
      ...(base.connection || {}),
      database: projectMapDatabaseName()
    },
    migrations: {
      directory: path.join(__dirname, 'migrations'),
      tableName: 'knex_migrations'
    },
    pool: {
      min: 0,
      max: 8
    }
  };
}

function quoteIdent(name) {
  if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(name)) {
    throw new Error(`Invalid database name: ${name}`);
  }
  return `"${name}"`;
}

async function ensureDatabase() {
  const dbName = projectMapDatabaseName();
  const admin = knexLib(adminConnectionConfig());
  try {
    const found = await admin.raw('SELECT 1 FROM pg_database WHERE datname = ?', [dbName]);
    if (!found.rows.length) {
      await admin.raw(`CREATE DATABASE ${quoteIdent(dbName)}`);
      console.log(`[ProjectMap] created database ${dbName}`);
    }
  } finally {
    await admin.destroy();
  }
}

function getKnex() {
  if (!knex) {
    knex = knexLib(projectMapKnexConfig());
  }
  return knex;
}

async function ready() {
  if (readyPromise) return readyPromise;
  readyPromise = (async () => {
    await ensureDatabase();
    const client = getKnex();
    await client.migrate.latest();
    console.log(`[ProjectMap] migrations applied on ${projectMapDatabaseName()}`);
    return client;
  })().catch((err) => {
    readyPromise = null;
    throw err;
  });
  return readyPromise;
}

async function isReady() {
  try {
    await ready();
    return true;
  } catch (_) {
    return false;
  }
}

module.exports = {
  getKnex,
  ready,
  isReady,
  projectMapKnexConfig
};
