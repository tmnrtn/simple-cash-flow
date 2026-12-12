import React from 'react';
import Modal from './Modal';
import { Field, FormActions, inputClass } from './form';
import { useCrud } from '../useCrud';

const empty = { name: '' };
const toForm = (row) => ({ name: row.name });
const validate = (form) => (form.name.trim() ? '' : 'Name is required');

// A page listing records that have only a name (categories, projects), with
// add/edit/delete.
export default function NamedListPage({ title, noun, path, deleteMessage }) {
  const { rows, modal, form, setField, error, openAdd, openEdit, close, save, remove } = useCrud(
    path,
    { empty, toForm, validate }
  );

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <h1 className="text-xl font-semibold text-gray-800">{title}</h1>
        <button
          onClick={() => openAdd()}
          className="px-3 py-1.5 bg-blue-600 text-white text-sm rounded hover:bg-blue-700"
        >
          + Add
        </button>
      </div>

      <div className="bg-white rounded-lg shadow overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 border-b">
            <tr>
              <th className="px-4 py-3 text-left font-medium text-gray-600">Name</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {rows.map((row) => (
              <tr key={row.id} className="hover:bg-gray-50">
                <td className="px-4 py-3">{row.name}</td>
                <td className="px-4 py-3 text-right space-x-2">
                  <button onClick={() => openEdit(row)} className="text-blue-600 hover:underline">
                    Edit
                  </button>
                  <button
                    onClick={() => remove(row.id, deleteMessage)}
                    className="text-red-500 hover:underline"
                  >
                    Delete
                  </button>
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={2} className="px-4 py-6 text-center text-gray-400">
                  No {title.toLowerCase()}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {modal && (
        <Modal title={`${modal.mode === 'add' ? 'Add' : 'Edit'} ${noun}`} onClose={close}>
          <div className="space-y-3">
            <Field label="Name">
              <input
                type="text"
                value={form.name}
                onChange={(e) => setField('name', e.target.value)}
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
