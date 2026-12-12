import { useCallback, useEffect, useState } from 'react';
import { api } from './api';

// State and actions shared by the list pages that add/edit/delete rows of one
// API resource through a modal form.
//   path     — the resource's collection URL, e.g. '/api/balance'
//   empty    — the form's initial value when adding
//   toForm   — maps an existing row to the form's value when editing
//   validate — returns an error message for an invalid form, or a falsy value
export function useCrud(path, { empty, toForm, validate }) {
  const [rows, setRows] = useState([]);
  // null when closed, otherwise { mode: 'add' } or { mode: 'edit', id }.
  const [modal, setModal] = useState(null);
  const [form, setForm] = useState(empty);
  const [error, setError] = useState('');

  const load = useCallback(() => api.get(path).then(setRows), [path]);
  useEffect(() => {
    load();
  }, [load]);

  function openAdd(overrides = {}) {
    setForm({ ...empty, ...overrides });
    setError('');
    setModal({ mode: 'add' });
  }

  function openEdit(row) {
    setForm(toForm(row));
    setError('');
    setModal({ mode: 'edit', id: row.id });
  }

  function close() {
    setModal(null);
  }

  function setField(key, value) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  async function save() {
    const invalid = validate(form);
    if (invalid) {
      setError(invalid);
      return;
    }
    try {
      if (modal.mode === 'add') await api.post(path, form);
      else await api.put(`${path}/${modal.id}`, form);
      close();
      load();
    } catch (e) {
      setError(e.message);
    }
  }

  async function remove(id, confirmMessage) {
    if (!confirm(confirmMessage)) return;
    await api.delete(`${path}/${id}`);
    load();
  }

  return {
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
  };
}
