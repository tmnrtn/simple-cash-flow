// Integration tests against a real PostgreSQL (via testcontainers). Auth is
// disabled here so we can exercise the data routes directly; auth itself is
// covered in auth.test.js. Env must be set before requiring db/app.
process.env.AUTH_DISABLED = 'true';

const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { PostgreSqlContainer } = require('@testcontainers/postgresql');

let container;
let db;
let server;
let baseURL;

before(async () => {
  container = await new PostgreSqlContainer('postgres:16-alpine').start();
  process.env.DB_HOST = container.getHost();
  process.env.DB_PORT = String(container.getPort());
  process.env.DB_NAME = container.getDatabase();
  process.env.DB_USER = container.getUsername();
  process.env.DB_PASSWORD = container.getPassword();

  db = require('../src/db');
  const { migrate } = require('../src/migrate');
  await migrate(db);

  const app = require('../src/index');
  await new Promise((resolve) => {
    server = app.listen(0, resolve);
  });
  baseURL = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  server?.close();
  await db?.end();
  await container?.stop();
});

const get = (p) => fetch(`${baseURL}${p}`).then((r) => r.json());

test('health endpoint responds', async () => {
  const res = await fetch(`${baseURL}/api/health`);
  assert.strictEqual(res.status, 200);
  assert.deepStrictEqual(await res.json(), { status: 'ok' });
});

test('migrations are recorded and re-running is a no-op', async () => {
  const { migrate } = require('../src/migrate');
  const first = await db.query('SELECT name FROM schema_migrations');
  assert.ok(first.rows.some((r) => r.name === '0001_initial_schema.sql'));

  await migrate(db); // idempotent — should apply nothing new and not throw
  const second = await db.query('SELECT COUNT(*)::int AS n FROM schema_migrations');
  assert.strictEqual(second.rows[0].n, first.rows.length);
});

test('categories: starter categories are seeded and new ones can be created', async () => {
  const before = await get('/api/categories');
  assert.strictEqual(before.length, 4);

  const res = await fetch(`${baseURL}/api/categories`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Marketing' }),
  });
  assert.strictEqual(res.status, 201);

  const after = await get('/api/categories');
  assert.strictEqual(after.length, 5);
  assert.ok(after.some((c) => c.name === 'Marketing'));
});

test('dashboard is empty when there is no balance', async () => {
  const data = await get('/api/dashboard');
  assert.deepStrictEqual(data, { start_date: null, balances: [], receipts: [], payments: [] });
});

test('dashboard projects the 13-week forecast with recurrence and paid rules', async () => {
  // Anchor the projection to a known start date.
  await db.query("INSERT INTO balance (balance_date, balance_amount) VALUES ('2026-01-05', 1000)");
  await db.query(`
    INSERT INTO transaction (is_income, counterparty, amount, due_date, category, paid, recurrence) VALUES
      (TRUE,  'UnpaidIncome', 500, '2026-01-07', NULL, FALSE, NULL),      -- counts (week 1)
      (TRUE,  'PaidIncome',   999, '2026-01-08', NULL, TRUE,  NULL),      -- excluded (paid, non-recurring)
      (FALSE, 'MonthlyRent',  100, '2026-01-05', NULL, FALSE, 'monthly')  -- recurs across the window
  `);

  const { start_date, balances, receipts, payments } = await get('/api/dashboard');

  // Anchored to the latest balance entry; 13 weeks projected.
  assert.strictEqual(start_date, '2026-01-05');
  assert.strictEqual(balances.length, 13);

  // Week 1: +500 income, -100 rent => net 400; running balance 1000 -> 1400.
  const wk1 = balances.find((b) => b.week_number === 1);
  assert.strictEqual(Number(wk1.start_balance), 1000);
  assert.strictEqual(Number(wk1.net_change), 400);
  assert.strictEqual(Number(wk1.end_balance), 1400);

  // Receipts exclude the paid, non-recurring income.
  const receiptTotal = receipts.reduce((s, r) => s + Number(r.amount), 0);
  assert.strictEqual(receiptTotal, 500);
  assert.ok(!receipts.some((r) => Number(r.amount) === 999));

  // The monthly rent is projected forward into several distinct weeks.
  const rentWeeks = new Set(payments.map((p) => p.week_number));
  assert.ok(rentWeeks.size >= 3, `expected recurring rent across >=3 weeks, got ${rentWeeks.size}`);
  assert.ok(payments.every((p) => Number(p.amount) === 100));
});

const postJson = (path, body) =>
  fetch(`${baseURL}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

test('validation: missing required field returns 400 with a message', async () => {
  const res = await postJson('/api/categories', {});
  assert.strictEqual(res.status, 400);
  assert.match((await res.json()).error, /name is required/i);
});

test('validation: non-numeric amount returns 400', async () => {
  const res = await postJson('/api/transactions', {
    is_income: true,
    amount: 'lots',
    due_date: '2026-02-01',
  });
  assert.strictEqual(res.status, 400);
  assert.match((await res.json()).error, /amount must be a number/i);
});

test('validation: invalid recurrence returns 400', async () => {
  const res = await postJson('/api/transactions', {
    is_income: false,
    amount: 10,
    due_date: '2026-02-01',
    recurrence: 'daily',
  });
  assert.strictEqual(res.status, 400);
  assert.match((await res.json()).error, /recurrence/i);
});

test('a missing foreign key maps to 400 (and does not hang the request)', async () => {
  const res = await postJson('/api/transactions', {
    is_income: false,
    amount: 10,
    due_date: '2026-02-01',
    category: 99999,
  });
  assert.strictEqual(res.status, 400);
  assert.match((await res.json()).error, /category/i);
});

test('a non-integer id returns 400', async () => {
  const res = await fetch(`${baseURL}/api/categories/abc`, { method: 'DELETE' });
  assert.strictEqual(res.status, 400);
});

test('unknown routes return a 404 JSON error', async () => {
  const res = await fetch(`${baseURL}/api/nope`);
  assert.strictEqual(res.status, 404);
  assert.deepStrictEqual(await res.json(), { error: 'Not found' });
});

test('weekly recurrence expands each week and stops at recurrence_end', async () => {
  // Self-contained: reset the projection data. Runs last so nothing depends on it.
  await db.query('TRUNCATE transaction, balance, recurrence_exception RESTART IDENTITY');
  await db.query("INSERT INTO balance (balance_date, balance_amount) VALUES ('2026-01-05', 0)");
  await db.query(`
    INSERT INTO transaction (is_income, counterparty, amount, due_date, paid, recurrence, recurrence_end)
    VALUES (TRUE, 'WeeklyGig', 100, '2026-01-05', FALSE, 'weekly', '2026-01-26')
  `);

  const { receipts } = await get('/api/dashboard');
  const weeks = new Set(receipts.map((r) => r.week_number));
  // Occurrences: Jan 5, 12, 19, 26 — four weeks, then it stops (end date reached).
  assert.strictEqual(weeks.size, 4);
  assert.ok(receipts.every((r) => Number(r.amount) === 100));
});

test('annual recurrence appears once within the 13-week window', async () => {
  await db.query('TRUNCATE transaction, balance, recurrence_exception RESTART IDENTITY');
  await db.query("INSERT INTO balance (balance_date, balance_amount) VALUES ('2026-01-05', 0)");
  await db.query(`
    INSERT INTO transaction (is_income, counterparty, amount, due_date, paid, recurrence)
    VALUES (FALSE, 'AnnualInsurance', 500, '2026-01-05', FALSE, 'annually')
  `);

  const { payments } = await get('/api/dashboard');
  // Next occurrence is a year out, far beyond the window — only Jan 5 shows.
  assert.strictEqual(payments.length, 1);
  assert.strictEqual(Number(payments[0].amount), 500);
});

test('transactions list reports next_due_date (next occurrence for recurring)', async () => {
  await db.query('TRUNCATE transaction, balance, recurrence_exception RESTART IDENTITY');
  // Monthly recurring anchored far in the past on the 15th.
  await db.query(`
    INSERT INTO transaction (is_income, counterparty, amount, due_date, paid, recurrence)
    VALUES (FALSE, 'MonthlyPast', 100, '2020-03-15', FALSE, 'monthly')
  `);
  // A one-off keeps its original date.
  await db.query(`
    INSERT INTO transaction (is_income, counterparty, amount, due_date, paid)
    VALUES (TRUE, 'OneOff', 50, '2020-01-01', FALSE)
  `);

  const rows = await get('/api/transactions');
  const today = new Date().toISOString().slice(0, 10);

  const recurring = rows.find((r) => r.counterparty === 'MonthlyPast');
  const next = recurring.next_due_date.slice(0, 10);
  assert.ok(next >= today, `next_due_date ${next} should be on/after today ${today}`);
  assert.strictEqual(next.slice(8, 10), '15'); // monthly preserves the day-of-month

  const oneoff = rows.find((r) => r.counterparty === 'OneOff');
  assert.strictEqual(oneoff.next_due_date.slice(0, 10), '2020-01-01');

  // Ordered by next_due_date: the past-dated one-off sorts before the recurring.
  assert.ok(
    rows.findIndex((r) => r.counterparty === 'OneOff') <
      rows.findIndex((r) => r.counterparty === 'MonthlyPast')
  );
});

test('marking an occurrence handled advances next_due_date and undo restores it', async () => {
  await db.query('TRUNCATE transaction, balance, recurrence_exception RESTART IDENTITY');
  await db.query(`
    INSERT INTO transaction (is_income, counterparty, amount, due_date, paid, recurrence)
    VALUES (FALSE, 'Rent', 100, '2020-01-01', FALSE, 'monthly')
  `);

  const [before] = await get('/api/transactions');
  const firstNext = before.next_due_date;
  assert.strictEqual(before.exception_count, 0);

  // Mark the next occurrence handled.
  const res = await postJson(`/api/transactions/${before.id}/exceptions`, {
    occurrence_date: firstNext,
  });
  assert.strictEqual(res.status, 201);

  const [after] = await get('/api/transactions');
  assert.ok(after.next_due_date > firstNext, 'next_due_date should advance past the exception');
  assert.strictEqual(after.exception_count, 1);
  assert.strictEqual(after.last_exception_date, firstNext);

  // Undo restores the original next occurrence.
  const del = await fetch(`${baseURL}/api/transactions/${before.id}/exceptions/${firstNext}`, {
    method: 'DELETE',
  });
  assert.strictEqual(del.status, 204);
  const [restored] = await get('/api/transactions');
  assert.strictEqual(restored.next_due_date, firstNext);
});

test('a handled occurrence is excluded from the dashboard projection', async () => {
  await db.query('TRUNCATE transaction, balance, recurrence_exception RESTART IDENTITY');
  await db.query("INSERT INTO balance (balance_date, balance_amount) VALUES ('2026-01-05', 0)");
  await db.query(`
    INSERT INTO transaction (id, is_income, counterparty, amount, due_date, paid, recurrence)
    VALUES (1, FALSE, 'MonthlyRent', 100, '2026-01-05', FALSE, 'monthly')
  `);

  const beforeTotal = (await get('/api/dashboard')).payments.reduce(
    (s, p) => s + Number(p.amount),
    0
  );

  await db.query(
    "INSERT INTO recurrence_exception (transaction_id, occurrence_date) VALUES (1, '2026-02-05')"
  );

  const { payments } = await get('/api/dashboard');
  const afterTotal = payments.reduce((s, p) => s + Number(p.amount), 0);
  assert.strictEqual(afterTotal, beforeTotal - 100, 'one occurrence should leave the projection');
});

test('exceptions are rejected for non-recurring or missing transactions', async () => {
  await db.query('TRUNCATE transaction, balance, recurrence_exception RESTART IDENTITY');
  await db.query(`
    INSERT INTO transaction (id, is_income, counterparty, amount, due_date, paid)
    VALUES (1, TRUE, 'OneOff', 50, '2026-01-01', FALSE)
  `);

  const nonRecurring = await postJson('/api/transactions/1/exceptions', {
    occurrence_date: '2026-01-01',
  });
  assert.strictEqual(nonRecurring.status, 400);

  const missing = await postJson('/api/transactions/999/exceptions', {
    occurrence_date: '2026-01-01',
  });
  assert.strictEqual(missing.status, 404);
});

const send = (method, path, body) =>
  fetch(`${baseURL}${path}`, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  });

test('public endpoints: config, and auth routes report auth disabled', async () => {
  assert.deepStrictEqual(await get('/api/config'), { currency: 'GBP', locale: null });
  assert.deepStrictEqual(await get('/api/auth/me'), {
    authenticated: true,
    authDisabled: true,
    username: null,
  });
  const login = await postJson('/api/auth/login', {});
  assert.deepStrictEqual(await login.json(), { authenticated: true, authDisabled: true });
});

test('responses do not advertise Express or allow cross-origin reads', async () => {
  const res = await fetch(`${baseURL}/api/health`, { headers: { Origin: 'https://evil.example' } });
  assert.strictEqual(res.headers.get('x-powered-by'), null);
  assert.strictEqual(res.headers.get('access-control-allow-origin'), null);
});

test('balance: create, list newest first, update, delete', async () => {
  await db.query('TRUNCATE balance RESTART IDENTITY');

  const created = await postJson('/api/balance', {
    balance_date: '2026-01-05',
    balance_amount: '1000.50',
  });
  assert.strictEqual(created.status, 201);
  const { id } = await created.json();
  await postJson('/api/balance', { balance_date: '2026-01-12', balance_amount: 2000 });

  const list = await get('/api/balance');
  assert.deepStrictEqual(
    list.map((b) => [b.balance_date.slice(0, 10), b.balance_amount]),
    [
      ['2026-01-12', '2000.00'],
      ['2026-01-05', '1000.50'],
    ]
  );

  const updated = await send('PUT', `/api/balance/${id}`, {
    balance_date: '2026-01-06',
    balance_amount: 900,
  });
  assert.strictEqual(updated.status, 200);
  assert.strictEqual((await updated.json()).balance_amount, '900.00');

  const missing = await send('PUT', '/api/balance/999', {
    balance_date: '2026-01-06',
    balance_amount: 900,
  });
  assert.strictEqual(missing.status, 404);

  const invalid = await postJson('/api/balance', { balance_date: 'soon', balance_amount: 1 });
  assert.strictEqual(invalid.status, 400);

  assert.strictEqual((await send('DELETE', `/api/balance/${id}`)).status, 204);
  assert.strictEqual((await get('/api/balance')).length, 1);
});

for (const resource of ['projects', 'categories']) {
  test(`${resource}: create, list by name, rename, delete`, async () => {
    const zed = await (await postJson(`/api/${resource}`, { name: 'Zed' })).json();
    const abe = await (await postJson(`/api/${resource}`, { name: 'Abe' })).json();

    const names = (await get(`/api/${resource}`)).map((r) => r.name);
    assert.ok(names.indexOf('Abe') < names.indexOf('Zed'), 'listed alphabetically');

    const renamed = await send('PUT', `/api/${resource}/${zed.id}`, { name: 'Zed 2' });
    assert.strictEqual(renamed.status, 200);
    assert.strictEqual((await renamed.json()).name, 'Zed 2');

    const missing = await send('PUT', `/api/${resource}/99999`, { name: 'x' });
    assert.strictEqual(missing.status, 404);

    for (const id of [zed.id, abe.id]) {
      assert.strictEqual((await send('DELETE', `/api/${resource}/${id}`)).status, 204);
    }
    const remaining = (await get(`/api/${resource}`)).map((r) => r.name);
    assert.ok(!remaining.includes('Abe') && !remaining.includes('Zed 2'));
  });
}

test('transactions: update, toggle paid, undo an exception, delete', async () => {
  await db.query('TRUNCATE transaction, recurrence_exception RESTART IDENTITY CASCADE');
  const body = {
    is_income: false,
    counterparty: 'Supplier',
    amount: 100,
    due_date: '2026-01-01',
    recurrence: 'monthly',
  };
  const { id } = await (await postJson('/api/transactions', body)).json();

  const updated = await send('PUT', `/api/transactions/${id}`, {
    ...body,
    amount: 150,
    recurrence_end: '2026-02-28',
  });
  assert.strictEqual(updated.status, 200);
  const row = await updated.json();
  assert.strictEqual(row.amount, '150.00');
  assert.strictEqual(row.recurrence_end.slice(0, 10), '2026-02-28');

  const missing = await send('PUT', '/api/transactions/999', body);
  assert.strictEqual(missing.status, 404);

  const endWithoutRecurrence = await send('PUT', `/api/transactions/${id}`, {
    ...body,
    recurrence: null,
    recurrence_end: '2026-02-28',
  });
  assert.strictEqual(endWithoutRecurrence.status, 400);
  assert.match((await endWithoutRecurrence.json()).error, /recurrence_end requires a recurrence/);

  const paid = await send('PATCH', `/api/transactions/${id}/paid`, { paid: true });
  assert.strictEqual(paid.status, 200);
  assert.strictEqual((await paid.json()).paid, true);
  assert.strictEqual(
    (await send('PATCH', '/api/transactions/999/paid', { paid: true })).status,
    404
  );
  assert.strictEqual((await send('PATCH', `/api/transactions/${id}/paid`, {})).status, 400);

  await postJson(`/api/transactions/${id}/exceptions`, { occurrence_date: '2026-01-01' });
  assert.strictEqual(
    (await send('DELETE', `/api/transactions/${id}/exceptions/2026-01-01`)).status,
    204
  );
  const { rows } = await db.query('SELECT COUNT(*)::int AS n FROM recurrence_exception');
  assert.strictEqual(rows[0].n, 0);

  assert.strictEqual((await send('DELETE', `/api/transactions/${id}`)).status, 204);
  assert.strictEqual((await get('/api/transactions')).length, 0);
});

test('dashboard uses the latest-entered balance when several share the latest date', async () => {
  await db.query('TRUNCATE transaction, balance, recurrence_exception RESTART IDENTITY CASCADE');
  await db.query(`
    INSERT INTO balance (balance_date, balance_amount)
    VALUES ('2026-01-01', 500), ('2026-01-05', 1000), ('2026-01-05', 1200)
  `);

  const res = await fetch(`${baseURL}/api/dashboard`);
  assert.strictEqual(res.status, 200);
  const { start_date, balances } = await res.json();
  assert.strictEqual(start_date, '2026-01-05');
  assert.strictEqual(Number(balances[0].start_balance), 1200);
});

test('DATE columns come back as YYYY-MM-DD whatever the server timezone', async () => {
  // pg's default parses DATE as local midnight, which JSON then serialises in
  // UTC — a day early anywhere ahead of UTC. Run this test well east of UTC.
  const originalTz = process.env.TZ;
  process.env.TZ = 'Pacific/Auckland';
  try {
    await db.query('TRUNCATE transaction, balance, recurrence_exception RESTART IDENTITY CASCADE');
    await postJson('/api/balance', { balance_date: '2026-06-30', balance_amount: 100 });
    await postJson('/api/transactions', {
      is_income: true,
      counterparty: 'Client',
      amount: 10,
      due_date: '2026-07-01',
      recurrence: 'weekly',
      recurrence_end: '2026-08-31',
    });

    const [balance] = await get('/api/balance');
    assert.strictEqual(balance.balance_date, '2026-06-30');

    const [tx] = await get('/api/transactions');
    assert.strictEqual(tx.due_date, '2026-07-01');
    assert.strictEqual(tx.recurrence_end, '2026-08-31');

    const { balances, receipts } = await get('/api/dashboard');
    assert.strictEqual(balances[0].week_end, '2026-07-06');
    assert.strictEqual(receipts[0].week_end, '2026-07-06');
  } finally {
    if (originalTz === undefined) delete process.env.TZ;
    else process.env.TZ = originalTz;
  }
});
