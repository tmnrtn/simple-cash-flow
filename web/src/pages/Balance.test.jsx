import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Balance from './Balance';
import { api } from '../api';
import { downloadCsv } from '../csv';

vi.mock('../api', () => ({
  api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() },
}));
vi.mock('../csv', async (importOriginal) => ({
  ...(await importOriginal()),
  downloadCsv: vi.fn(),
}));

const rows = [
  { id: 1, balance_date: '2026-01-05T00:00:00.000Z', balance_amount: '1000.00' },
  { id: 2, balance_date: '2026-01-12T00:00:00.000Z', balance_amount: '1250.50' },
];

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(window, 'confirm').mockReturnValue(true);
});

test('lists balance entries', async () => {
  api.get.mockResolvedValue(rows);
  render(<Balance />);

  expect(await screen.findByText('2026-01-05')).toBeInTheDocument();
  expect(screen.getByText('2026-01-12')).toBeInTheDocument();
  expect(api.get).toHaveBeenCalledWith('/api/balance');
});

test('shows an empty state and disables export', async () => {
  api.get.mockResolvedValue([]);
  render(<Balance />);

  expect(await screen.findByText('No entries')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Export CSV' })).toBeDisabled();
});

test('exports entries as CSV', async () => {
  api.get.mockResolvedValue(rows);
  const user = userEvent.setup();
  render(<Balance />);

  await screen.findByText('2026-01-05');
  await user.click(screen.getByRole('button', { name: 'Export CSV' }));

  expect(downloadCsv).toHaveBeenCalledWith(
    'balances.csv',
    'balance_date,balance_amount\n2026-01-05,1000.00\n2026-01-12,1250.50'
  );
});

test('adds an entry, requiring both fields', async () => {
  api.get.mockResolvedValue([]);
  api.post.mockResolvedValue({ id: 3 });
  const user = userEvent.setup();
  render(<Balance />);

  await user.click(screen.getByRole('button', { name: '+ Add' }));
  await user.type(screen.getByLabelText('Date'), '2026-02-01');
  await user.click(screen.getByRole('button', { name: 'Save' }));
  expect(screen.getByText('All fields required')).toBeInTheDocument();

  await user.type(screen.getByLabelText('Amount'), '500');
  await user.click(screen.getByRole('button', { name: 'Save' }));

  expect(api.post).toHaveBeenCalledWith('/api/balance', {
    balance_date: '2026-02-01',
    balance_amount: '500',
  });
  await waitFor(() => expect(screen.queryByLabelText('Date')).not.toBeInTheDocument());
});

test('edits an entry', async () => {
  api.get.mockResolvedValue(rows);
  api.put.mockResolvedValue({});
  const user = userEvent.setup();
  render(<Balance />);

  const row = (await screen.findByText('2026-01-05')).closest('tr');
  await user.click(within(row).getByRole('button', { name: 'Edit' }));
  expect(screen.getByRole('heading', { name: 'Edit Balance' })).toBeInTheDocument();
  expect(screen.getByLabelText('Date')).toHaveValue('2026-01-05');

  const amount = screen.getByLabelText('Amount');
  await user.clear(amount);
  await user.type(amount, '999');
  await user.click(screen.getByRole('button', { name: 'Save' }));

  expect(api.put).toHaveBeenCalledWith('/api/balance/1', {
    balance_date: '2026-01-05',
    balance_amount: '999',
  });
});

test('deletes an entry after confirmation', async () => {
  api.get.mockResolvedValue(rows);
  api.delete.mockResolvedValue(null);
  const user = userEvent.setup();
  render(<Balance />);

  const row = (await screen.findByText('2026-01-12')).closest('tr');
  await user.click(within(row).getByRole('button', { name: 'Delete' }));

  expect(window.confirm).toHaveBeenCalledWith('Delete this balance entry?');
  expect(api.delete).toHaveBeenCalledWith('/api/balance/2');
});
