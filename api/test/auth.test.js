// Auth unit tests — no database required (auth.js never touches the DB).
// Env must be set before requiring auth.js, which reads config at load time.
process.env.AUTH_DISABLED = 'false';
process.env.AUTH_USERNAME = 'admin';
process.env.AUTH_PASSWORD = 'hunter2';
process.env.AUTH_SECRET = 'test-secret-0123456789abcdef';

const { test, before, after } = require('node:test');
const assert = require('node:assert');
const express = require('express');
const { router, authMiddleware } = require('../src/auth');

let server;
let baseURL;

before(async () => {
  const app = express();
  app.use(express.json());
  app.set('trust proxy', 1);
  app.use('/api/auth', router);
  app.use(authMiddleware);
  app.get('/api/protected', (req, res) => res.json({ user: req.user }));

  await new Promise((resolve) => {
    server = app.listen(0, resolve);
  });
  baseURL = `http://127.0.0.1:${server.address().port}`;
});

after(() => server?.close());

function login(body) {
  return fetch(`${baseURL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

test('protected route rejects requests without a session', async () => {
  const res = await fetch(`${baseURL}/api/protected`);
  assert.strictEqual(res.status, 401);
});

test('login rejects wrong credentials', async () => {
  const res = await login({ username: 'admin', password: 'wrong' });
  assert.strictEqual(res.status, 401);
});

test('login succeeds and issues a session cookie that unlocks protected routes', async () => {
  const res = await login({ username: 'admin', password: 'hunter2' });
  assert.strictEqual(res.status, 200);

  const setCookie = res.headers.get('set-cookie');
  assert.match(setCookie, /session=/);
  assert.match(setCookie, /HttpOnly/i);

  const cookie = setCookie.split(';')[0];
  const protectedRes = await fetch(`${baseURL}/api/protected`, { headers: { cookie } });
  assert.strictEqual(protectedRes.status, 200);
  const body = await protectedRes.json();
  assert.strictEqual(body.user, 'admin');
});

test('me reports authentication state', async () => {
  const anon = await (await fetch(`${baseURL}/api/auth/me`)).json();
  assert.strictEqual(anon.authenticated, false);

  const cookie = (await login({ username: 'admin', password: 'hunter2' })).headers
    .get('set-cookie')
    .split(';')[0];
  const me = await (await fetch(`${baseURL}/api/auth/me`, { headers: { cookie } })).json();
  assert.strictEqual(me.authenticated, true);
  assert.strictEqual(me.username, 'admin');
});

test('a tampered session cookie is rejected', async () => {
  const cookie = (await login({ username: 'admin', password: 'hunter2' })).headers
    .get('set-cookie')
    .split(';')[0];
  const tampered = cookie.slice(0, -2) + (cookie.endsWith('aa') ? 'bb' : 'aa');
  const res = await fetch(`${baseURL}/api/protected`, { headers: { cookie: tampered } });
  assert.strictEqual(res.status, 401);
});

const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const path = require('node:path');

// Sign a payload with the test secret, as auth.js does, to craft edge-case tokens.
function signed(data) {
  const sig = crypto.createHmac('sha256', process.env.AUTH_SECRET).update(data).digest('base64url');
  return `session=${data}.${sig}`;
}

test('an expired session cookie is rejected', async () => {
  const data = Buffer.from(JSON.stringify({ u: 'admin', exp: Date.now() - 1000 })).toString(
    'base64url'
  );
  const res = await fetch(`${baseURL}/api/protected`, { headers: { cookie: signed(data) } });
  assert.strictEqual(res.status, 401);
});

test('a correctly signed but malformed payload is rejected', async () => {
  const data = Buffer.from('not json').toString('base64url');
  const res = await fetch(`${baseURL}/api/protected`, { headers: { cookie: signed(data) } });
  assert.strictEqual(res.status, 401);
});

test('other cookies are ignored and a cookie without a signature is rejected', async () => {
  const other = await fetch(`${baseURL}/api/protected`, { headers: { cookie: 'theme=dark' } });
  assert.strictEqual(other.status, 401);

  const unsigned = await fetch(`${baseURL}/api/protected`, { headers: { cookie: 'session=abc' } });
  assert.strictEqual(unsigned.status, 401);
});

test('the session cookie is found among other cookies', async () => {
  const cookie = (await login({ username: 'admin', password: 'hunter2' })).headers
    .get('set-cookie')
    .split(';')[0];
  const res = await fetch(`${baseURL}/api/protected`, {
    headers: { cookie: `theme=dark; ${cookie}` },
  });
  assert.strictEqual(res.status, 200);
});

test('login rejects non-string credentials and an unknown username', async () => {
  assert.strictEqual((await login({ username: 'admin', password: 123 })).status, 401);
  assert.strictEqual((await login({ username: 'root', password: 'hunter2' })).status, 401);
});

test('logout clears the session cookie', async () => {
  const res = await fetch(`${baseURL}/api/auth/logout`, { method: 'POST' });
  assert.strictEqual(res.status, 200);
  assert.deepStrictEqual(await res.json(), { authenticated: false });
  assert.match(res.headers.get('set-cookie'), /session=;.*Expires=Thu, 01 Jan 1970/);
});

test('login is rate-limited per client IP', async () => {
  // A distinct client IP (trust proxy is on) keeps this from affecting other tests.
  const attempt = () =>
    fetch(`${baseURL}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '203.0.113.9' },
      body: JSON.stringify({ username: 'admin', password: 'wrong' }),
    });
  for (let i = 0; i < 10; i++) assert.strictEqual((await attempt()).status, 401);
  const blocked = await attempt();
  assert.strictEqual(blocked.status, 429);
  assert.match((await blocked.json()).error, /Too many login attempts/);
});

// assertAuthConfig() reads env at load time and may exit, so run it in a child process.
function runAssertAuthConfig(env) {
  const auth = path.join(__dirname, '..', 'src', 'auth.js');
  return spawnSync(
    process.execPath,
    ['-e', `require(${JSON.stringify(auth)}).assertAuthConfig(); console.log('ok')`],
    { env: { PATH: process.env.PATH, ...env }, encoding: 'utf8' }
  );
}

test('assertAuthConfig exits when auth is enabled but unconfigured', () => {
  const result = runAssertAuthConfig({});
  assert.strictEqual(result.status, 1);
  assert.match(result.stderr, /Set AUTH_PASSWORD/);
  assert.match(result.stderr, /Set AUTH_SECRET/);
});

test('assertAuthConfig passes when configured, and warns when auth is disabled', () => {
  const configured = runAssertAuthConfig({ AUTH_PASSWORD_HASH: 'x', AUTH_SECRET: 'y' });
  assert.strictEqual(configured.status, 0);
  assert.match(configured.stdout, /ok/);

  const disabled = runAssertAuthConfig({ AUTH_DISABLED: 'true' });
  assert.strictEqual(disabled.status, 0);
  assert.match(disabled.stderr, /AUTH_DISABLED=true/);
});
