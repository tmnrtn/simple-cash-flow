import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from './App';
import { api } from './api';
import { setCurrencyConfig } from './format';

vi.mock('./api', () => ({ api: { get: vi.fn(), post: vi.fn() } }));
vi.mock('./format', () => ({ setCurrencyConfig: vi.fn() }));
// Stub the pages: App is only responsible for auth gating, config and routing.
vi.mock('./pages/Dashboard', () => ({ default: () => <p>Dashboard page</p> }));
vi.mock('./pages/Balance', () => ({ default: () => <p>Balance page</p> }));
vi.mock('./pages/Transactions', () => ({ default: () => <p>Transactions page</p> }));
vi.mock('./pages/Projects', () => ({ default: () => <p>Projects page</p> }));
vi.mock('./pages/Categories', () => ({ default: () => <p>Categories page</p> }));
vi.mock('./pages/Login', () => ({
  default: ({ onSuccess }) => <button onClick={onSuccess}>Login page</button>,
}));

const config = { currency: 'EUR', locale: 'de-DE' };

function mockApi({
  me = { authenticated: true, authDisabled: false },
  configResult = config,
} = {}) {
  api.get.mockImplementation((path) => {
    if (path === '/api/auth/me')
      return me instanceof Error ? Promise.reject(me) : Promise.resolve(me);
    if (path === '/api/config')
      return configResult instanceof Error
        ? Promise.reject(configResult)
        : Promise.resolve(configResult);
    return Promise.reject(new Error(`unexpected ${path}`));
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  window.history.pushState({}, '', '/');
});

test('shows a loading state, then the app for an authenticated user', async () => {
  mockApi();
  render(<App />);

  expect(screen.getByText('Loading…')).toBeInTheDocument();
  expect(await screen.findByText('Dashboard page')).toBeInTheDocument();
  expect(setCurrencyConfig).toHaveBeenCalledWith(config);
  expect(screen.getByRole('button', { name: 'Log out' })).toBeInTheDocument();
});

test('navigates between pages from the nav bar', async () => {
  mockApi();
  const user = userEvent.setup();
  render(<App />);
  await screen.findByText('Dashboard page');

  for (const name of ['Balance', 'Transactions', 'Projects', 'Categories']) {
    await user.click(screen.getByRole('link', { name }));
    expect(screen.getByText(`${name} page`)).toBeInTheDocument();
  }
  await user.click(screen.getByRole('link', { name: 'Dashboard' }));
  expect(screen.getByText('Dashboard page')).toBeInTheDocument();
});

test('shows the login page when unauthenticated, and re-checks auth after login', async () => {
  mockApi({ me: { authenticated: false, authDisabled: false } });
  const user = userEvent.setup();
  render(<App />);

  const login = await screen.findByRole('button', { name: 'Login page' });
  mockApi();
  await user.click(login);

  expect(await screen.findByText('Dashboard page')).toBeInTheDocument();
});

test('treats a failed auth check as logged out, and still loads without config', async () => {
  mockApi({ me: new Error('network'), configResult: new Error('network') });
  render(<App />);

  expect(await screen.findByRole('button', { name: 'Login page' })).toBeInTheDocument();
  expect(setCurrencyConfig).not.toHaveBeenCalled();
});

test('hides the log out button when auth is disabled', async () => {
  mockApi({ me: { authenticated: true, authDisabled: true } });
  render(<App />);

  await screen.findByText('Dashboard page');
  expect(screen.queryByRole('button', { name: 'Log out' })).not.toBeInTheDocument();
});

test('logging out returns to the login page, even if the request fails', async () => {
  mockApi();
  api.post.mockRejectedValue(new Error('network'));
  const user = userEvent.setup();
  render(<App />);

  await user.click(await screen.findByRole('button', { name: 'Log out' }));

  expect(api.post).toHaveBeenCalledWith('/api/auth/logout');
  expect(await screen.findByRole('button', { name: 'Login page' })).toBeInTheDocument();
});

test('an auth:unauthorized event drops back to the login page', async () => {
  mockApi();
  render(<App />);
  await screen.findByText('Dashboard page');

  act(() => window.dispatchEvent(new Event('auth:unauthorized')));

  expect(screen.getByRole('button', { name: 'Login page' })).toBeInTheDocument();
});
