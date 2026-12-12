// Unit tests for the demo seeder, using a fake db that records its queries.
const { test, afterEach } = require('node:test');
const assert = require('node:assert');
const { maybeSeedDemo } = require('../src/seed');

function fakeDb(balanceCount) {
  const queries = [];
  return {
    queries,
    async query(sql) {
      queries.push(sql);
      return { rows: [{ n: balanceCount }] };
    },
  };
}

const originalDemo = process.env.DEMO_DATA;
afterEach(() => {
  if (originalDemo === undefined) delete process.env.DEMO_DATA;
  else process.env.DEMO_DATA = originalDemo;
});

test('does nothing unless DEMO_DATA=true', async () => {
  delete process.env.DEMO_DATA;
  const db = fakeDb(0);
  await maybeSeedDemo(db);
  assert.strictEqual(db.queries.length, 0);
});

test('does not seed a database that already has a balance', async () => {
  process.env.DEMO_DATA = 'true';
  const db = fakeDb(1);
  await maybeSeedDemo(db);
  assert.strictEqual(db.queries.length, 1);
});

test('seeds the demo dataset into an empty database', async (t) => {
  t.mock.method(console, 'log', () => {});
  process.env.DEMO_DATA = 'true';
  const db = fakeDb(0);
  await maybeSeedDemo(db);
  assert.strictEqual(db.queries.length, 2);
  assert.match(db.queries[1], /INSERT INTO/i);
});
