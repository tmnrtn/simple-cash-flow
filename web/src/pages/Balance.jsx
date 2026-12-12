import React from 'react';
import Modal from '../components/Modal';
import { Field, FormActions, inputClass } from '../components/form';
import { formatCurrency } from '../format';
import { toCsv, downloadCsv } from '../csv';
import { useCrud } from '../useCrud';

const empty = { balance_date: '', balance_amount: '' };

function fmt(date) {
  return date ? date.slice(0, 10) : '';
}

const toForm = (row) => ({
  balance_date: fmt(row.balance_date),
  balance_amount: row.balance_amount,
});
const validate = (form) =>
  !form.balance_date || form.balance_amount === '' ? 'All fields required' : '';

export default function Balance() {
  const { rows, modal, form, setField, error, openAdd, openEdit, close, save, remove } = useCrud(
    '/api/balance',
    { empty, toForm, validate }
  );

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <h1 className="text-xl font-semibold text-gray-800">Balance</h1>
        <div className="flex gap-2">
          <button
            onClick={() =>
              downloadCsv(
                'balances.csv',
                toCsv(
                  ['balance_date', 'balance_amount'],
                  rows.map((r) => ({
                    balance_date: fmt(r.balance_date),
                    balance_amount: r.balance_amount,
                  }))
                )
              )
            }
            disabled={rows.length === 0}
            className="px-3 py-1.5 border text-gray-700 text-sm rounded hover:bg-gray-50 disabled:opacity-50"
          >
            Export CSV
          </button>
          <button
            onClick={() => openAdd()}
            className="px-3 py-1.5 bg-blue-600 text-white text-sm rounded hover:bg-blue-700"
          >
            + Add
          </button>
        </div>
      </div>

      <div className="bg-white rounded-lg shadow overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 border-b">
            <tr>
              <th className="px-4 py-3 text-left font-medium text-gray-600">Date</th>
              <th className="px-4 py-3 text-right font-medium text-gray-600">Amount</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {rows.map((row) => (
              <tr key={row.id} className="hover:bg-gray-50">
                <td className="px-4 py-3">{fmt(row.balance_date)}</td>
                <td className="px-4 py-3 text-right">{formatCurrency(row.balance_amount)}</td>
                <td className="px-4 py-3 text-right space-x-2">
                  <button onClick={() => openEdit(row)} className="text-blue-600 hover:underline">
                    Edit
                  </button>
                  <button
                    onClick={() => remove(row.id, 'Delete this balance entry?')}
                    className="text-red-500 hover:underline"
                  >
                    Delete
                  </button>
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={3} className="px-4 py-6 text-center text-gray-400">
                  No entries
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {modal && (
        <Modal title={modal.mode === 'add' ? 'Add Balance' : 'Edit Balance'} onClose={close}>
          <div className="space-y-3">
            <Field label="Date">
              <input
                type="date"
                value={form.balance_date}
                onChange={(e) => setField('balance_date', e.target.value)}
                className={inputClass}
              />
            </Field>
            <Field label="Amount">
              <input
                type="number"
                step="0.01"
                value={form.balance_amount}
                onChange={(e) => setField('balance_amount', e.target.value)}
                className={inputClass}
              />
            </Field>
            <FormActions error={error} onCancel={close} onSave={save} />
          </div>
        </Modal>
      )}
    </div>
  );
}
