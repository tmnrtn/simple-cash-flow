import React, { useEffect, useState } from 'react';
import { api } from '../api';
import Modal from '../components/Modal';
import { Field, FormActions, inputClass } from '../components/form';
import ImportModal from '../components/ImportModal';
import { formatCurrency } from '../format';
import { downloadCsv } from '../csv';
import { transactionsToCsv } from '../transactionsCsv';
import { useCrud } from '../useCrud';

const empty = {
  is_income: true,
  counterparty: '',
  description: '',
  amount: '',
  due_date: '',
  category: '',
  project_id: '',
  recurrence: '',
  recurrence_end: '',
};

const RECURRENCE_OPTIONS = [
  ['', 'None (one-off)'],
  ['weekly', 'Weekly'],
  ['monthly', 'Monthly'],
  ['quarterly', 'Quarterly'],
  ['annually', 'Annually'],
];

function fmt(date) {
  return date ? date.slice(0, 10) : '';
}

const toForm = (row) => ({
  is_income: row.is_income,
  counterparty: row.counterparty || '',
  description: row.description || '',
  amount: row.amount,
  due_date: fmt(row.due_date),
  category: row.category || '',
  project_id: row.project_id || '',
  recurrence: row.recurrence || '',
  recurrence_end: fmt(row.recurrence_end),
});

const validate = (form) =>
  !form.counterparty || !form.amount || !form.due_date
    ? 'Counterparty, amount and due date are required'
    : '';

function amountClass(row, paid) {
  if (paid) return 'line-through text-gray-400';
  return row.is_income ? 'text-green-700' : 'text-red-700';
}

const categoryColours = {
  Payroll: 'bg-blue-100 text-blue-700',
  'VAT/Tax': 'bg-yellow-100 text-yellow-700',
  Contractor: 'bg-purple-100 text-purple-700',
  'Rent/Office': 'bg-green-100 text-green-700',
};

export default function Transactions() {
  const {
    rows,
    load,
    modal,
    form,
    setForm,
    setField,
    error,
    openAdd,
    openEdit,
    close,
    save,
    remove,
  } = useCrud('/api/transactions', { empty, toForm, validate });
  const [categories, setCategories] = useState([]);
  const [projects, setProjects] = useState([]);
  const [filter, setFilter] = useState('all');
  const [importing, setImporting] = useState(false);

  useEffect(() => {
    // On failure the dropdowns just stay empty; the main list surfaces errors.
    api
      .get('/api/categories')
      .then(setCategories)
      .catch(() => {});
    api
      .get('/api/projects')
      .then(setProjects)
      .catch(() => {});
  }, []);

  async function togglePaid(row) {
    await api.patch(`/api/transactions/${row.id}/paid`, { paid: !row.paid });
    load();
  }

  // Mark the next occurrence of a recurring transaction as handled; the row's
  // next due date then advances and the occurrence leaves the forecast.
  async function clearNextOccurrence(row) {
    await api.post(`/api/transactions/${row.id}/exceptions`, {
      occurrence_date: row.next_due_date,
    });
    load();
  }

  async function undoLastException(row) {
    await api.delete(`/api/transactions/${row.id}/exceptions/${row.last_exception_date}`);
    load();
  }

  const visible =
    filter === 'all'
      ? rows
      : rows.filter((r) => (filter === 'income' ? r.is_income : !r.is_income));

  const field = (label, key, type = 'text') => (
    <Field label={label}>
      <input
        type={type}
        step={type === 'number' ? '0.01' : undefined}
        value={form[key]}
        onChange={(e) => setField(key, e.target.value)}
        className={inputClass}
      />
    </Field>
  );

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-4">
          <h1 className="text-xl font-semibold text-gray-800">Transactions</h1>
          <div className="flex rounded border overflow-hidden text-sm">
            {['all', 'income', 'expenses'].map((f) => (
              <button
                key={f}
                onClick={() => setFilter(f)}
                className={`px-3 py-1 capitalize ${filter === f ? 'bg-blue-600 text-white' : 'bg-white text-gray-600 hover:bg-gray-50'}`}
              >
                {f}
              </button>
            ))}
          </div>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => downloadCsv('transactions.csv', transactionsToCsv(rows, fmt))}
            disabled={rows.length === 0}
            className="px-3 py-1.5 border text-gray-700 text-sm rounded hover:bg-gray-50 disabled:opacity-50"
          >
            Export CSV
          </button>
          <button
            onClick={() => setImporting(true)}
            className="px-3 py-1.5 border text-gray-700 text-sm rounded hover:bg-gray-50"
          >
            Import CSV
          </button>
          <button
            onClick={() => openAdd({ is_income: true })}
            className="px-3 py-1.5 bg-green-600 text-white text-sm rounded hover:bg-green-700"
          >
            + Invoice
          </button>
          <button
            onClick={() => openAdd({ is_income: false })}
            className="px-3 py-1.5 bg-red-600 text-white text-sm rounded hover:bg-red-700"
          >
            + Bill
          </button>
        </div>
      </div>

      {importing && (
        <ImportModal
          categories={categories}
          projects={projects}
          onClose={() => setImporting(false)}
          onImported={load}
        />
      )}

      <div className="bg-white rounded-lg shadow overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 border-b">
            <tr>
              <th className="px-4 py-3 text-left font-medium text-gray-600">Type</th>
              <th className="px-4 py-3 text-left font-medium text-gray-600">Counterparty</th>
              <th className="px-4 py-3 text-left font-medium text-gray-600">Description</th>
              <th className="px-4 py-3 text-right font-medium text-gray-600">Amount</th>
              <th className="px-4 py-3 text-left font-medium text-gray-600">Due Date</th>
              <th className="px-4 py-3 text-left font-medium text-gray-600">Category</th>
              <th className="px-4 py-3 text-left font-medium text-gray-600">Project</th>
              <th className="px-4 py-3 text-left font-medium text-gray-600">Recurs</th>
              <th className="px-4 py-3 text-left font-medium text-gray-600">Status</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {visible.map((row) => {
              const paid = row.paid && !row.recurrence;
              return (
                <tr key={row.id} className={paid ? 'bg-gray-50 opacity-60' : 'hover:bg-gray-50'}>
                  <td className="px-4 py-3">
                    <span
                      className={`px-2 py-0.5 rounded text-xs font-medium ${row.is_income ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}
                    >
                      {row.is_income ? 'Invoice' : 'Bill'}
                    </span>
                  </td>
                  <td
                    className={`px-4 py-3 font-medium ${paid ? 'line-through text-gray-400' : ''}`}
                  >
                    {row.counterparty}
                  </td>
                  <td
                    className={`px-4 py-3 ${paid ? 'line-through text-gray-400' : 'text-gray-500'}`}
                  >
                    {row.description}
                  </td>
                  <td className={`px-4 py-3 text-right ${amountClass(row, paid)}`}>
                    {row.is_income ? '+' : '-'}
                    {formatCurrency(row.amount)}
                  </td>
                  <td className={`px-4 py-3 ${paid ? 'text-gray-400' : ''}`}>
                    {fmt(row.next_due_date || row.due_date)}
                  </td>
                  <td className="px-4 py-3">
                    {row.category_name ? (
                      <span
                        className={`px-2 py-0.5 rounded text-xs font-medium ${categoryColours[row.category_name] || 'bg-gray-100 text-gray-600'}`}
                      >
                        {row.category_name}
                      </span>
                    ) : null}
                  </td>
                  <td className="px-4 py-3 text-gray-500">{row.project_name || ''}</td>
                  <td className="px-4 py-3">
                    {row.recurrence ? (
                      <span className="px-2 py-0.5 rounded text-xs font-medium bg-blue-50 text-blue-600 capitalize">
                        {row.recurrence}
                      </span>
                    ) : null}
                  </td>
                  <td className="px-4 py-3">
                    {!row.recurrence && (
                      <button
                        onClick={() => togglePaid(row)}
                        className={`px-2 py-0.5 rounded text-xs font-medium ${row.paid ? 'bg-green-100 text-green-700 hover:bg-green-200' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}
                      >
                        {row.paid ? 'Paid' : 'Unpaid'}
                      </button>
                    )}
                    {row.recurrence && (
                      <span className="inline-flex items-center gap-1">
                        <button
                          onClick={() => clearNextOccurrence(row)}
                          title={`Mark the ${fmt(row.next_due_date)} occurrence as paid/skipped`}
                          className="px-2 py-0.5 rounded text-xs font-medium bg-gray-100 text-gray-600 hover:bg-green-100 hover:text-green-700"
                        >
                          ✓ {fmt(row.next_due_date)}
                        </button>
                        {row.exception_count > 0 && (
                          <button
                            onClick={() => undoLastException(row)}
                            title={`Undo: restore the ${fmt(row.last_exception_date)} occurrence`}
                            className="text-xs text-gray-400 hover:text-gray-600"
                          >
                            ↺
                          </button>
                        )}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right space-x-2">
                    <button onClick={() => openEdit(row)} className="text-blue-600 hover:underline">
                      Edit
                    </button>
                    <button
                      onClick={() => remove(row.id, 'Delete this transaction?')}
                      className="text-red-500 hover:underline"
                    >
                      Delete
                    </button>
                  </td>
                </tr>
              );
            })}
            {visible.length === 0 && (
              <tr>
                <td colSpan={10} className="px-4 py-6 text-center text-gray-400">
                  No transactions
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {modal && (
        <Modal
          title={modal.mode === 'add' ? 'Add Transaction' : 'Edit Transaction'}
          onClose={close}
        >
          <div className="space-y-3">
            <fieldset>
              <legend className="block text-sm font-medium text-gray-700 mb-1">Type</legend>
              <div className="flex rounded border overflow-hidden text-sm">
                <button
                  onClick={() => setField('is_income', true)}
                  className={`flex-1 py-1.5 ${form.is_income ? 'bg-green-600 text-white' : 'bg-white text-gray-600 hover:bg-gray-50'}`}
                >
                  Invoice (income)
                </button>
                <button
                  onClick={() => setField('is_income', false)}
                  className={`flex-1 py-1.5 ${!form.is_income ? 'bg-red-600 text-white' : 'bg-white text-gray-600 hover:bg-gray-50'}`}
                >
                  Bill (expense)
                </button>
              </div>
            </fieldset>
            {field(form.is_income ? 'Client' : 'Supplier', 'counterparty')}
            {field('Description', 'description')}
            {field('Amount', 'amount', 'number')}
            {field('Due Date', 'due_date', 'date')}
            {!form.is_income && (
              <Field label="Category">
                <select
                  value={form.category}
                  onChange={(e) => setField('category', e.target.value)}
                  className={inputClass}
                >
                  <option value="">— None —</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </Field>
            )}
            <Field label="Project">
              <select
                value={form.project_id}
                onChange={(e) => setField('project_id', e.target.value)}
                className={inputClass}
              >
                <option value="">— None —</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Recurrence">
              <select
                value={form.recurrence}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    recurrence: e.target.value,
                    // Drop a stale end date when reverting to one-off.
                    recurrence_end: e.target.value ? f.recurrence_end : '',
                  }))
                }
                className={inputClass}
              >
                {RECURRENCE_OPTIONS.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </Field>
            {form.recurrence && (
              <Field
                label={
                  <>
                    Recurrence end <span className="text-gray-400">(optional)</span>
                  </>
                }
              >
                <input
                  type="date"
                  value={form.recurrence_end}
                  onChange={(e) => setField('recurrence_end', e.target.value)}
                  className={inputClass}
                />
              </Field>
            )}
            <FormActions error={error} onCancel={close} onSave={save} />
          </div>
        </Modal>
      )}
    </div>
  );
}
