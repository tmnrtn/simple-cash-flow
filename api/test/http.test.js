// Unit tests for the shared HTTP helpers — no database required.
const { test } = require('node:test');
const assert = require('node:assert');
const { ApiError, v, notFoundHandler, errorHandler } = require('../src/http');

// Assert fn throws an ApiError(400) whose message matches.
function rejects400(fn, message) {
  assert.throws(fn, (err) => {
    assert.ok(err instanceof ApiError);
    assert.strictEqual(err.status, 400);
    assert.match(err.message, message);
    return true;
  });
}

// A minimal stand-in for an Express response that records what was sent.
function fakeRes() {
  return {
    statusCode: 200,
    body: undefined,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
}

function handle(err) {
  const res = fakeRes();
  errorHandler(err, {}, res, () => {});
  return res;
}

test('every validator rejects a missing required value and allows a missing optional one', () => {
  const validators = [
    (val, opts) => v.string(val, 'f', opts),
    (val, opts) => v.number(val, 'f', opts),
    (val, opts) => v.boolean(val, 'f', opts),
    (val, opts) => v.date(val, 'f', opts),
    (val, opts) => v.enum(val, 'f', ['a'], opts),
    (val, opts) => v.id(val, 'f', opts),
  ];
  for (const validate of validators) {
    rejects400(() => validate(undefined), /f is required/);
    rejects400(() => validate(null), /f is required/);
    assert.strictEqual(validate(undefined, { required: false }), null);
  }
});

test('string', () => {
  assert.strictEqual(v.string('x', 'name'), 'x');
  rejects400(() => v.string('', 'name'), /name is required/);
  rejects400(() => v.string(5, 'name'), /name must be a string/);
});

test('number', () => {
  assert.strictEqual(v.number(5, 'amount'), 5);
  assert.strictEqual(v.number('12.50', 'amount'), 12.5);
  assert.strictEqual(v.number('', 'amount', { required: false }), null);
  rejects400(() => v.number('abc', 'amount'), /amount must be a number/);
  rejects400(() => v.number(0, 'amount', { positive: true }), /amount must be greater than 0/);
  assert.strictEqual(v.number(-3, 'amount'), -3);
});

test('boolean', () => {
  assert.strictEqual(v.boolean(false, 'paid'), false);
  rejects400(() => v.boolean('true', 'paid'), /paid must be a boolean/);
});

test('date', () => {
  assert.strictEqual(v.date('2026-01-05T10:00:00Z', 'due'), '2026-01-05');
  rejects400(() => v.date('05/01/2026', 'due'), /due must be a valid date/);
  rejects400(() => v.date('2026-13-45', 'due'), /due must be a valid date/);
});

test('enum', () => {
  assert.strictEqual(v.enum('weekly', 'recurrence', ['weekly', 'monthly']), 'weekly');
  rejects400(
    () => v.enum('daily', 'recurrence', ['weekly', 'monthly']),
    /recurrence must be one of: weekly, monthly/
  );
});

test('id', () => {
  assert.strictEqual(v.id('7'), 7);
  rejects400(() => v.id('1.5'), /id must be a positive integer/);
  rejects400(() => v.id('0', 'project_id'), /project_id must be a positive integer/);
});

test('notFoundHandler forwards a 404 ApiError', () => {
  let forwarded;
  notFoundHandler({}, {}, (err) => (forwarded = err));
  assert.ok(forwarded instanceof ApiError);
  assert.strictEqual(forwarded.status, 404);
});

test('errorHandler sends an ApiError as-is', () => {
  const res = handle(new ApiError(409, 'conflict'));
  assert.strictEqual(res.statusCode, 409);
  assert.deepStrictEqual(res.body, { error: 'conflict' });
});

test('errorHandler maps PostgreSQL errors to 4xx responses', () => {
  const pg = (code, extra = {}) => Object.assign(new Error('pg internal detail'), { code }, extra);
  const cases = [
    [pg('23503', { constraint: 'transaction_category_fkey' }), 400, /existing category/],
    [pg('23503', { constraint: 'transaction_project_id_fkey' }), 400, /existing project/],
    [pg('23503'), 400, /a referenced record does not exist/],
    [pg('23505'), 409, /already exists/],
    [pg('23502', { column: 'amount' }), 400, /amount is required/],
    [pg('22P02'), 400, /invalid value/],
    [pg('22007'), 400, /invalid date value/],
    [pg('22008'), 400, /invalid date value/],
  ];
  for (const [err, status, message] of cases) {
    const res = handle(err);
    assert.strictEqual(res.statusCode, status, err.code);
    assert.match(res.body.error, message);
  }
});

test('errorHandler hides unexpected and 5xx errors behind a generic 500', (t) => {
  const logged = t.mock.method(console, 'error', () => {});

  for (const err of [new Error('db exploded'), new ApiError(503, 'upstream secret')]) {
    const res = handle(err);
    assert.strictEqual(res.statusCode, 500);
    assert.deepStrictEqual(res.body, { error: 'Internal server error' });
  }
  assert.strictEqual(logged.mock.callCount(), 2);
});
