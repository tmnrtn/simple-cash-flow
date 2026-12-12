import React, { cloneElement, useId } from 'react';

export const inputClass =
  'w-full border rounded px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500';

// A labelled form control: gives the single child control a generated id and
// points the <label> at it. (Nesting the control inside the label would also
// associate them, but then a <select>'s chosen option leaks into its
// accessible name.)
export function Field({ label, children }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium text-gray-700 mb-1">
        {label}
      </label>
      {cloneElement(children, { id })}
    </div>
  );
}

// The error line plus Cancel/Save buttons at the foot of an edit modal.
export function FormActions({ error, onCancel, onSave }) {
  return (
    <>
      {error && <p className="text-red-500 text-sm">{error}</p>}
      <div className="flex justify-end gap-2 pt-1">
        <button onClick={onCancel} className="px-4 py-1.5 text-sm border rounded hover:bg-gray-50">
          Cancel
        </button>
        <button
          onClick={onSave}
          className="px-4 py-1.5 text-sm bg-blue-600 text-white rounded hover:bg-blue-700"
        >
          Save
        </button>
      </div>
    </>
  );
}
