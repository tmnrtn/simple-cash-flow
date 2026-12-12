import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Dashboard, { CustomTooltip } from './Dashboard';
import { api } from '../api';

vi.mock('../api', () => ({ api: { get: vi.fn() } }));

beforeEach(() => vi.clearAllMocks());

function renderDashboard() {
  return render(
    <MemoryRouter>
      <Dashboard />
    </MemoryRouter>
  );
}

const isoDaysAgo = (days) => new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);

const forecast = (start_date) => ({
  start_date,
  balances: [
    {
      week_number: 1,
      week_end: '2026-01-11',
      start_balance: 1000,
      net_change: 400,
      end_balance: 1400,
    },
  ],
  receipts: [],
  payments: [],
});

test('shows an onboarding prompt when there is no balance', async () => {
  api.get.mockResolvedValue({ start_date: null, balances: [], receipts: [], payments: [] });

  renderDashboard();

  expect(await screen.findByText('No forecast yet')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: /add a balance/i })).toBeInTheDocument();
});

test('renders the forecast once balance data is available', async () => {
  api.get.mockResolvedValue(forecast(isoDaysAgo(0)));

  renderDashboard();

  expect(await screen.findByText('Cash Flow')).toBeInTheDocument();
  expect(screen.queryByText('No forecast yet')).not.toBeInTheDocument();
});

test('warns when the balance anchor is stale', async () => {
  api.get.mockResolvedValue(forecast(isoDaysAgo(20)));

  renderDashboard();

  expect(await screen.findByText(/anchored to your last balance/i)).toBeInTheDocument();
  expect(screen.getByRole('link', { name: /update your balance/i })).toBeInTheDocument();
});

test('shows no staleness warning for a recent balance', async () => {
  api.get.mockResolvedValue(forecast(isoDaysAgo(2)));

  renderDashboard();

  expect(await screen.findByText('Cash Flow')).toBeInTheDocument();
  expect(screen.queryByText(/anchored to your last balance/i)).not.toBeInTheDocument();
});

test('shows the API error when the forecast fails to load', async () => {
  api.get.mockRejectedValue(new Error('dashboard unavailable'));

  renderDashboard();

  expect(await screen.findByText('dashboard unavailable')).toBeInTheDocument();
});

test('renders the summary and receipts/payments pivots', async () => {
  api.get.mockResolvedValue({
    start_date: null,
    balances: [
      {
        week_number: 1,
        week_end: '2026-01-11',
        start_balance: 1000,
        net_change: -1500,
        end_balance: -500,
      },
      {
        week_number: 2,
        week_end: '2026-01-18',
        start_balance: -500,
        net_change: 900,
        end_balance: 400,
      },
    ],
    receipts: [
      { week_number: 1, name: 'Zeta Corp', amount: '100.00' },
      { week_number: 1, name: 'Acme', amount: '50.00' },
      { week_number: 1, name: 'Acme', amount: '25.00' },
      { week_number: 2, name: 'Acme', amount: '900.00' },
    ],
    payments: [{ week_number: 1, name: 'Payroll', amount: '1675.00' }],
  });

  renderDashboard();

  // No start_date: no staleness warning.
  expect(await screen.findByText('Cash Flow')).toBeInTheDocument();
  expect(screen.queryByText(/anchored to your last balance/i)).not.toBeInTheDocument();

  const summary = screen.getByText('13-Week Summary').closest('div.bg-white');
  const endRow = within(summary).getByText('End Balance').closest('tr');
  const [, week1, week2] = within(endRow).getAllByRole('cell');
  expect(week1).toHaveClass('bg-red-100');
  expect(week2).not.toHaveClass('bg-red-100');

  const receipts = screen.getByRole('heading', { name: 'Receipts' }).closest('div.bg-white');
  const names = within(receipts)
    .getAllByRole('row')
    .slice(1)
    .map((r) => within(r).getAllByRole('cell')[0].textContent);
  // Names sort alphabetically, with the grand total last.
  expect(names).toEqual(['Acme', 'Zeta Corp', 'Grand Total']);
  // Week headers come from the balance week ends, falling back to "Wk n".
  expect(within(receipts).getByRole('columnheader', { name: '2026-01-11' })).toBeInTheDocument();
  expect(within(receipts).getByRole('columnheader', { name: 'Wk 13' })).toBeInTheDocument();

  const acme = within(receipts).getByText('Acme').closest('tr');
  const acmeCells = within(acme).getAllByRole('cell');
  // Same-week amounts for a name are summed; the last cell is the row total.
  expect(acmeCells[1].textContent).toMatch(/75/);
  expect(acmeCells[3].textContent).toBe('');
  expect(acmeCells.at(-1).textContent).toMatch(/975/);

  const grand = within(receipts).getByText('Grand Total').closest('tr');
  expect(within(grand).getAllByRole('cell').at(-1).textContent).toMatch(/1,075/);

  expect(screen.getByRole('heading', { name: 'Payments' })).toBeInTheDocument();
});

test('CustomTooltip shows the hovered balance, red when negative', () => {
  const { container, rerender } = render(
    <CustomTooltip active label="2026-01-11" payload={[{ value: -250 }]} />
  );
  expect(screen.getByText('2026-01-11')).toBeInTheDocument();
  expect(container.querySelector('.text-red-600')).toBeInTheDocument();

  rerender(<CustomTooltip active label="2026-01-18" payload={[{ value: 250 }]} />);
  expect(container.querySelector('.text-blue-600')).toBeInTheDocument();

  rerender(<CustomTooltip active={false} label="x" payload={[{ value: 1 }]} />);
  expect(container).toBeEmptyDOMElement();
  rerender(<CustomTooltip active label="x" payload={[]} />);
  expect(container).toBeEmptyDOMElement();
});
