// Unit tests for the migration runner's edge cases, using a fake pg client.
// The happy path against a real database is covered in api.test.js.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { migrate } = require('../src/migrate');

const MIGRATIONS = fs
  .readdirSync(path.join(__dirname, '..', 'migrations'))
  .filter((f) => f.endsWith('.sql'))
  .sort();

// A fake pool whose client records every query. `existingTransactionTable`
// controls the legacy-schema probe; `failOn` makes one migration's SQL throw.
function fakeDb({ existingTransactionTable = false, failOn } = {}) {
  const queries = [];
  const failSql = failOn
    ? fs.readFileSync(path.join(__dirname, '..', 'migrations', failOn), 'utf8')
    : null;
  const client = {
    released: false,
    async query(sql, params) {
      queries.push({ sql, params });
      if (sql === failSql) throw new Error('syntax error');
      if (sql.startsWith('SELECT name FROM schema_migrations')) return { rows: [] };
      if (sql.includes('to_regclass'))
        return { rows: [{ t: existingTransactionTable ? 'transaction' : null }] };
      return { rows: [] };
    },
    release() {
      this.released = true;
    },
  };
  return { queries, client, connect: async () => client };
}

const recorded = (queries) =>
  queries.filter((q) => q.sql.startsWith('INSERT INTO schema_migrations')).map((q) => q.params[0]);

test('a pre-migrations database is baselined at the first migration, not re-run', async (t) => {
  t.mock.method(console, 'log', () => {});
  const db = fakeDb({ existingTransactionTable: true });
  const initialSql = fs.readFileSync(
    path.join(__dirname, '..', 'migrations', MIGRATIONS[0]),
    'utf8'
  );

  await migrate(db);

  assert.deepStrictEqual(recorded(db.queries), MIGRATIONS);
  assert.ok(!db.queries.some((q) => q.sql === initialSql), 'initial schema must not be re-run');
  assert.ok(db.client.released);
});

test('a fresh database runs every migration', async (t) => {
  t.mock.method(console, 'log', () => {});
  const db = fakeDb();

  await migrate(db);

  assert.deepStrictEqual(recorded(db.queries), MIGRATIONS);
  assert.strictEqual(db.queries.filter((q) => q.sql === 'COMMIT').length, MIGRATIONS.length);
});

test('a failing migration rolls back, stops, and still releases the lock', async (t) => {
  t.mock.method(console, 'log', () => {});
  const failing = MIGRATIONS[1];
  const db = fakeDb({ failOn: failing });

  await assert.rejects(migrate(db), new RegExp(`Migration ${failing} failed: syntax error`));

  assert.deepStrictEqual(recorded(db.queries), [MIGRATIONS[0]]);
  assert.ok(db.queries.some((q) => q.sql === 'ROLLBACK'));
  assert.ok(db.queries.at(-1).sql.startsWith('SELECT pg_advisory_unlock'));
  assert.ok(db.client.released);
});
