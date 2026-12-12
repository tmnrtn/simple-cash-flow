import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Transactions from './Transactions';
import { api } from '../api';
import { downloadCsv } from '../csv';

vi.mock('../api', () => ({
  api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));
vi.mock('../csv', async (importOriginal) => ({
  ...(await importOriginal()),
  downloadCsv: vi.fn(),
}));

const categories = [{ id: 1, name: 'Payroll' }];
const projects = [{ id: 5, name: 'Website' }];
const transactions = [
  {
    id: 10,
    is_income: true,
    counterparty: 'Acme Ltd',
    description: 'Invoice 42',
    amount: '1200.00',
    due_date: '2026-01-10T00:00:00.000Z',
    paid: false,
    recurrence: null,
    project_id: 5,
    project_name: 'Website',
  },
  {
    id: 11,
    is_income: false,
    counterparty: 'Landlord',
    description: 'Rent',
    amount: '800.00',
    due_date: '2026-01-01T00:00:00.000Z',
    next_due_date: '2026-02-01',
    recurrence: 'monthly',
    exception_count: 1,
    last_exception_date: '2026-01-01',
    category: 1,
    category_name: 'Payroll',
  },
  {
    id: 12,
    is_income: false,
    counterparty: 'Old Supplier',
    amount: '50.00',
    due_date: '2025-12-01T00:00:00.000Z',
    paid: true,
    recurrence: null,
    category_name: 'Misc',
  },
];

function mockGets(rows = transactions) {
  api.get.mockImplementation((path) => {
    if (path === '/api/categories') return Promise.resolve(categories);
    if (path === '/api/projects') return Promise.resolve(projects);
    return Promise.resolve(rows);
  });
}

const rowFor = async (text) => (await screen.findByText(text)).closest('tr');

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(window, 'confirm').mockReturnValue(true);
});

test('lists transactions with type, amount, category and recurrence', async () => {
  mockGets();
  render(<Transactions />);

  const income = await rowFor('Acme Ltd');
  expect(within(income).getByText('Invoice')).toBeInTheDocument();
  expect(within(income).getByText('2026-01-10')).toBeInTheDocument();
  expect(within(income).getByText('Website')).toBeInTheDocument();
  expect(within(income).getByRole('button', { name: 'Unpaid' })).toBeInTheDocument();

  const recurring = await rowFor('Landlord');
  expect(within(recurring).getByText('Bill')).toBeInTheDocument();
  expect(within(recurring).getByText('monthly')).toBeInTheDocument();
  expect(within(recurring).getByText('Payroll')).toBeInTheDocument();
  // Recurring rows show the next due date and per-occurrence controls, not Paid/Unpaid.
  expect(within(recurring).getByRole('button', { name: '✓ 2026-02-01' })).toBeInTheDocument();
  expect(within(recurring).queryByRole('button', { name: /paid/i })).not.toBeInTheDocument();

  const paid = await rowFor('Old Supplier');
  expect(paid).toHaveClass('opacity-60');
  expect(within(paid).getByRole('button', { name: 'Paid' })).toBeInTheDocument();
});

test('filters by income and expenses', async () => {
  mockGets();
  const user = userEvent.setup();
  render(<Transactions />);
  await screen.findByText('Acme Ltd');

  await user.click(screen.getByRole('button', { name: 'income' }));
  expect(screen.getByText('Acme Ltd')).toBeInTheDocument();
  expect(screen.queryByText('Landlord')).not.toBeInTheDocument();

  await user.click(screen.getByRole('button', { name: 'expenses' }));
  expect(screen.queryByText('Acme Ltd')).not.toBeInTheDocument();
  expect(screen.getByText('Landlord')).toBeInTheDocument();

  await user.click(screen.getByRole('button', { name: 'all' }));
  expect(screen.getByText('Acme Ltd')).toBeInTheDocument();
});

test('shows an empty state and disables export', async () => {
  mockGets([]);
  render(<Transactions />);

  expect(await screen.findByText('No transactions')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Export CSV' })).toBeDisabled();
});

test('exports transactions as CSV', async () => {
  mockGets();
  const user = userEvent.setup();
  render(<Transactions />);
  await screen.findByText('Acme Ltd');

  await user.click(screen.getByRole('button', { name: 'Export CSV' }));
  const [filename, csv] = downloadCsv.mock.calls[0];
  expect(filename).toBe('transactions.csv');
  expect(csv.split('\n')[1]).toBe('income,Acme Ltd,Invoice 42,1200.00,2026-01-10,,Website,,');
});

test('toggles paid on a one-off transaction', async () => {
  mockGets();
  api.patch.mockResolvedValue({});
  const user = userEvent.setup();
  render(<Transactions />);

  await user.click(within(await rowFor('Acme Ltd')).getByRole('button', { name: 'Unpaid' }));
  expect(api.patch).toHaveBeenCalledWith('/api/transactions/10/paid', { paid: true });
  await waitFor(() =>
    expect(api.get.mock.calls.filter(([p]) => p === '/api/transactions')).toHaveLength(2)
  );
});

test('marks the next occurrence handled and undoes the last one', async () => {
  mockGets();
  api.post.mockResolvedValue({});
  api.delete.mockResolvedValue(null);
  const user = userEvent.setup();
  render(<Transactions />);
  const row = await rowFor('Landlord');

  await user.click(within(row).getByRole('button', { name: '✓ 2026-02-01' }));
  expect(api.post).toHaveBeenCalledWith('/api/transactions/11/exceptions', {
    occurrence_date: '2026-02-01',
  });

  await user.click(within(row).getByRole('button', { name: '↺' }));
  expect(api.delete).toHaveBeenCalledWith('/api/transactions/11/exceptions/2026-01-01');
});

test('adds a bill with category, project and recurrence', async () => {
  mockGets([]);
  api.post.mockResolvedValue({ id: 20 });
  const user = userEvent.setup();
  render(<Transactions />);
  await screen.findByText('No transactions');

  await user.click(screen.getByRole('button', { name: '+ Bill' }));
  expect(screen.getByRole('heading', { name: 'Add Transaction' })).toBeInTheDocument();
  expect(screen.getByLabelText('Supplier')).toBeInTheDocument();

  await user.click(screen.getByRole('button', { name: 'Save' }));
  expect(screen.getByText('Counterparty, amount and due date are required')).toBeInTheDocument();

  await user.type(screen.getByLabelText('Supplier'), 'Payroll Co');
  await user.type(screen.getByLabelText('Description'), 'Salaries');
  await user.type(screen.getByLabelText('Amount'), '3000');
  await user.type(screen.getByLabelText('Due Date'), '2026-03-01');
  await user.selectOptions(screen.getByLabelText('Category'), 'Payroll');
  await user.selectOptions(screen.getByLabelText('Project'), 'Website');
  await user.selectOptions(screen.getByLabelText('Recurrence'), 'monthly');
  await user.type(screen.getByLabelText(/Recurrence end/), '2026-12-31');
  await user.click(screen.getByRole('button', { name: 'Save' }));

  expect(api.post).toHaveBeenCalledWith('/api/transactions', {
    is_income: false,
    counterparty: 'Payroll Co',
    description: 'Salaries',
    amount: '3000',
    due_date: '2026-03-01',
    category: '1',
    project_id: '5',
    recurrence: 'monthly',
    recurrence_end: '2026-12-31',
  });
  await waitFor(() =>
    expect(screen.queryByRole('heading', { name: 'Add Transaction' })).not.toBeInTheDocument()
  );
});

test('switching to one-off clears the recurrence end; invoices hide the category', async () => {
  mockGets([]);
  const user = userEvent.setup();
  render(<Transactions />);
  await screen.findByText('No transactions');

  await user.click(screen.getByRole('button', { name: '+ Invoice' }));
  expect(screen.getByLabelText('Client')).toBeInTheDocument();
  expect(screen.queryByLabelText('Category')).not.toBeInTheDocument();

  await user.click(screen.getByRole('button', { name: 'Bill (expense)' }));
  expect(screen.getByLabelText('Supplier')).toBeInTheDocument();
  expect(screen.getByLabelText('Category')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Invoice (income)' }));
  expect(screen.getByLabelText('Client')).toBeInTheDocument();

  await user.selectOptions(screen.getByLabelText('Recurrence'), 'weekly');
  await user.type(screen.getByLabelText(/Recurrence end/), '2026-06-30');
  await user.selectOptions(screen.getByLabelText('Recurrence'), '');
  expect(screen.queryByLabelText(/Recurrence end/)).not.toBeInTheDocument();
  await user.selectOptions(screen.getByLabelText('Recurrence'), 'weekly');
  expect(screen.getByLabelText(/Recurrence end/)).toHaveValue('');

  await user.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(screen.queryByRole('heading', { name: 'Add Transaction' })).not.toBeInTheDocument();
});

test('edits a transaction and surfaces API errors', async () => {
  mockGets();
  api.put.mockRejectedValue(new Error('amount must be positive'));
  const user = userEvent.setup();
  render(<Transactions />);

  await user.click(within(await rowFor('Landlord')).getByRole('button', { name: 'Edit' }));
  expect(screen.getByRole('heading', { name: 'Edit Transaction' })).toBeInTheDocument();
  expect(screen.getByLabelText('Supplier')).toHaveValue('Landlord');
  expect(screen.getByLabelText('Due Date')).toHaveValue('2026-01-01');
  expect(screen.getByLabelText('Recurrence')).toHaveValue('monthly');
  expect(screen.getByLabelText(/Recurrence end/)).toHaveValue('');

  await user.click(screen.getByRole('button', { name: 'Save' }));
  expect(api.put).toHaveBeenCalledWith(
    '/api/transactions/11',
    expect.objectContaining({ counterparty: 'Landlord', category: 1, recurrence: 'monthly' })
  );
  expect(await screen.findByText('amount must be positive')).toBeInTheDocument();
});

test('deletes a transaction after confirmation', async () => {
  mockGets();
  api.delete.mockResolvedValue(null);
  const user = userEvent.setup();
  render(<Transactions />);

  await user.click(within(await rowFor('Acme Ltd')).getByRole('button', { name: 'Delete' }));
  expect(window.confirm).toHaveBeenCalledWith('Delete this transaction?');
  expect(api.delete).toHaveBeenCalledWith('/api/transactions/10');
});

test('opens and closes the CSV import modal', async () => {
  mockGets();
  const user = userEvent.setup();
  render(<Transactions />);
  await screen.findByText('Acme Ltd');

  await user.click(screen.getByRole('button', { name: 'Import CSV' }));
  expect(screen.getByRole('heading', { name: 'Import transactions from CSV' })).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: '×' }));
  expect(
    screen.queryByRole('heading', { name: 'Import transactions from CSV' })
  ).not.toBeInTheDocument();
});
