import { api } from './api';

function respond(status, body, { json = true } = {}) {
  return {
    status,
    ok: status >= 200 && status < 300,
    json: json ? () => Promise.resolve(body) : () => Promise.reject(new SyntaxError('not json')),
  };
}

beforeEach(() => {
  global.fetch = vi.fn();
});

test('GET sends no body and returns the parsed JSON', async () => {
  fetch.mockResolvedValue(respond(200, [{ id: 1 }]));

  await expect(api.get('/api/things')).resolves.toEqual([{ id: 1 }]);
  expect(fetch).toHaveBeenCalledWith('/api/things', {
    method: 'GET',
    headers: {},
    body: undefined,
    credentials: 'same-origin',
  });
});

test.each([
  ['post', 'POST'],
  ['put', 'PUT'],
  ['patch', 'PATCH'],
])('%s sends a JSON body', async (fn, method) => {
  fetch.mockResolvedValue(respond(200, { ok: true }));

  await api[fn]('/api/things/1', { name: 'x' });
  expect(fetch).toHaveBeenCalledWith('/api/things/1', {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: '{"name":"x"}',
    credentials: 'same-origin',
  });
});

test('a 204 response resolves to null', async () => {
  fetch.mockResolvedValue(respond(204));

  await expect(api.delete('/api/things/1')).resolves.toBeNull();
  expect(fetch.mock.calls[0][1].method).toBe('DELETE');
});

test('a 401 dispatches auth:unauthorized and rejects', async () => {
  fetch.mockResolvedValue(respond(401, { error: 'nope' }));
  const listener = vi.fn();
  window.addEventListener('auth:unauthorized', listener);

  await expect(api.get('/api/things')).rejects.toThrow('Not authenticated');
  expect(listener).toHaveBeenCalledTimes(1);
  window.removeEventListener('auth:unauthorized', listener);
});

test("an error response uses the API's JSON error message", async () => {
  fetch.mockResolvedValue(respond(400, { error: 'name is required' }));

  await expect(api.post('/api/things', {})).rejects.toThrow('name is required');
});

test('an error response without a JSON message falls back to a generic one', async () => {
  fetch.mockResolvedValue(respond(500, null, { json: false }));
  await expect(api.get('/api/things')).rejects.toThrow('GET /api/things failed: 500');

  fetch.mockResolvedValue(respond(404, { message: 'no error key' }));
  await expect(api.get('/api/things')).rejects.toThrow('GET /api/things failed: 404');
});
