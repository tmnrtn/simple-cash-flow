import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ImportModal from './ImportModal';
import { api } from '../api';

vi.mock('../api', () => ({ api: { post: vi.fn() } }));

const categories = [{ id: 1, name: 'Payroll' }];
const projects = [{ id: 5, name: 'Website' }];

function csvFile(text) {
  return new File([text], 'import.csv', { type: 'text/csv' });
}

function setup() {
  const onClose = vi.fn();
  const onImported = vi.fn();
  const user = userEvent.setup();
  render(
    <ImportModal
      categories={categories}
      projects={projects}
      onClose={onClose}
      onImported={onImported}
    />
  );
  const upload = (text) => user.upload(screen.getByLabelText('CSV file'), csvFile(text));
  return { user, upload, onClose, onImported };
}

beforeEach(() => vi.clearAllMocks());

test('maps columns, validates rows and imports the valid ones', async () => {
  api.post.mockResolvedValueOnce({ id: 1 }).mockRejectedValueOnce(new Error('server said no'));
  const { user, upload, onImported } = setup();

  await upload(
    [
      'Type,Client,Amount,Date,Category',
      'income,Acme,100,2026-01-05,',
      'expense,Payroll Co,200,2026-01-06,Payroll',
      'expense,Bad,-5,2026-01-07,',
    ].join('\n')
  );

  // Headers are auto-mapped onto transaction fields.
  expect(await screen.findByLabelText(/Type \(income\/expense\)/)).toHaveValue('Type');
  expect(screen.getByLabelText('Counterparty')).toHaveValue('Client');
  expect(screen.getByLabelText(/Due date/)).toHaveValue('Date');
  expect(screen.getByLabelText('Description')).toHaveValue('');

  expect(screen.getByText(/2 of 3 row\(s\) valid/)).toBeInTheDocument();
  expect(screen.getByText('amount must be a number > 0')).toBeInTheDocument();

  await user.click(screen.getByRole('button', { name: 'Import 2 valid row(s)' }));

  expect(api.post).toHaveBeenCalledTimes(2);
  expect(api.post).toHaveBeenCalledWith(
    '/api/transactions',
    expect.objectContaining({ is_income: true, counterparty: 'Acme', amount: 100 })
  );
  expect(api.post).toHaveBeenCalledWith(
    '/api/transactions',
    expect.objectContaining({ is_income: false, category: 1, amount: 200 })
  );
  // One posted row was rejected by the server, one was invalid client-side.
  expect(await screen.findByText(/Imported/)).toHaveTextContent('Imported 1 row(s), skipped 2.');
  expect(onImported).toHaveBeenCalledTimes(1);
});

test('remapping a column revalidates the rows', async () => {
  const { user, upload } = setup();
  await upload('kind,amt,when\nincome,10,2026-01-05');

  expect(await screen.findByText(/0 of 1 row\(s\) valid/)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Import 0 valid row(s)' })).toBeDisabled();

  await user.selectOptions(screen.getByLabelText(/Type \(income\/expense\)/), 'kind');
  await user.selectOptions(screen.getByLabelText(/Amount/), 'amt');
  await user.selectOptions(screen.getByLabelText(/Due date/), 'when');
  expect(screen.getByText(/1 of 1 row\(s\) valid/)).toBeInTheDocument();
});

test('does not call onImported when nothing was imported', async () => {
  api.post.mockRejectedValue(new Error('nope'));
  const { user, upload, onImported, onClose } = setup();
  await upload('type,amount,due_date\nincome,10,2026-01-05');

  await user.click(await screen.findByRole('button', { name: 'Import 1 valid row(s)' }));
  expect(await screen.findByText(/Imported/)).toHaveTextContent('Imported 0 row(s), skipped 1.');
  expect(onImported).not.toHaveBeenCalled();

  await user.click(screen.getByRole('button', { name: 'Done' }));
  expect(onClose).toHaveBeenCalled();
});

test('reports a file with no data rows', async () => {
  const { upload } = setup();
  await upload('type,amount,due_date\n');

  expect(await screen.findByText('No rows found in that file.')).toBeInTheDocument();
});

test('reports a file that cannot be read', async () => {
  const { user } = setup();
  const file = csvFile('x');
  file.text = () => Promise.reject(new Error('read error'));
  await user.upload(screen.getByLabelText('CSV file'), file);

  expect(await screen.findByText('Could not read that file as CSV.')).toBeInTheDocument();
});

test('cancel closes the modal', async () => {
  const { user, upload, onClose } = setup();
  await upload('type,amount,due_date\nincome,10,2026-01-05');

  await user.click(await screen.findByRole('button', { name: 'Cancel' }));
  expect(onClose).toHaveBeenCalled();
});
