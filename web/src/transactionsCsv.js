import { toCsv } from './csv';

// Canonical CSV columns for a transaction. Export writes these; import maps
// arbitrary CSV headers onto them.
export const TX_FIELDS = [
  { key: 'type', label: 'Type (income/expense)', required: true },
  { key: 'counterparty', label: 'Counterparty' },
  { key: 'description', label: 'Description' },
  { key: 'amount', label: 'Amount', required: true },
  { key: 'due_date', label: 'Due date' },
  { key: 'category', label: 'Category' },
  { key: 'project', label: 'Project' },
  { key: 'recurrence', label: 'Recurrence' },
  { key: 'recurrence_end', label: 'Recurrence end' },
];

const RECURRENCES = new Set(['weekly', 'monthly', 'quarterly', 'annually']);
const INCOME_TYPES = new Set(['income', 'true', 'in', '1']);
const EXPENSE_TYPES = new Set(['expense', 'false', 'out', '0']);
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function transactionsToCsv(rows, fmtDate) {
  const headers = TX_FIELDS.map((f) => f.key);
  return toCsv(
    headers,
    rows.map((r) => ({
      type: r.is_income ? 'income' : 'expense',
      counterparty: r.counterparty || '',
      description: r.description || '',
      amount: r.amount,
      due_date: fmtDate(r.due_date),
      category: r.category_name || '',
      project: r.project_name || '',
      recurrence: r.recurrence || '',
      recurrence_end: fmtDate(r.recurrence_end),
    }))
  );
}

// Each parser below returns { value } on success or { error } with a
// human-readable message; rowToPayload stops at the first error.

function parseType(raw) {
  const type = (raw || '').toLowerCase();
  if (INCOME_TYPES.has(type)) return { value: true };
  if (EXPENSE_TYPES.has(type)) return { value: false };
  return { error: `type must be income or expense (got "${raw || ''}")` };
}

function parseAmount(raw) {
  const amount = Number(raw);
  if (!Number.isFinite(amount) || amount <= 0) return { error: 'amount must be a number > 0' };
  return { value: amount };
}

function parseDueDate(raw) {
  const date = (raw || '').slice(0, 10);
  if (!DATE_RE.test(date)) return { error: 'due_date must be YYYY-MM-DD' };
  return { value: date };
}

// Resolve an optional name (case-insensitive) to the matching record's id.
function lookupId(list, name, label) {
  if (!name) return { value: null };
  const match = list.find((x) => x.name.toLowerCase() === name.toLowerCase());
  if (!match) return { error: `unknown ${label} "${name}"` };
  return { value: match.id };
}

function parseRecurrence(raw) {
  if (!raw) return { value: null };
  const r = raw.toLowerCase();
  if (!RECURRENCES.has(r)) return { error: `invalid recurrence "${raw}"` };
  return { value: r };
}

function parseRecurrenceEnd(raw, recurrence) {
  if (!raw) return { value: null };
  const date = raw.slice(0, 10);
  if (!DATE_RE.test(date)) return { error: 'recurrence_end must be YYYY-MM-DD' };
  if (!recurrence) return { error: 'recurrence_end requires a recurrence' };
  return { value: date };
}

// Turn a mapped CSV row (keyed by TX_FIELDS keys) into a validated API payload.
// Returns { payload } on success or { error } with a human-readable message.
export function rowToPayload(mapped, { categories = [], projects = [] } = {}) {
  const recurrence = parseRecurrence(mapped.recurrence);
  const fields = [
    ['is_income', () => parseType(mapped.type)],
    ['amount', () => parseAmount(mapped.amount)],
    ['due_date', () => parseDueDate(mapped.due_date)],
    ['category', () => lookupId(categories, mapped.category, 'category')],
    ['project_id', () => lookupId(projects, mapped.project, 'project')],
    ['recurrence', () => recurrence],
    ['recurrence_end', () => parseRecurrenceEnd(mapped.recurrence_end, recurrence.value)],
  ];

  const payload = {
    counterparty: mapped.counterparty || null,
    description: mapped.description || null,
  };
  for (const [key, parse] of fields) {
    const { value, error } = parse();
    if (error) return { error };
    payload[key] = value;
  }
  return { payload };
}

// Best-effort mapping of CSV headers onto TX_FIELDS by normalised name/synonyms.
export function autoMap(headers) {
  const norm = (s) => s.toLowerCase().replace(/[^a-z]/g, '');
  const byNorm = {};
  headers.forEach((h) => {
    byNorm[norm(h)] = h;
  });
  const synonyms = {
    type: ['type', 'isincome', 'incomeexpense', 'direction'],
    counterparty: ['counterparty', 'client', 'supplier', 'name', 'payee'],
    description: ['description', 'desc', 'notes', 'memo'],
    amount: ['amount', 'value', 'total'],
    due_date: ['duedate', 'date', 'due'],
    category: ['category'],
    project: ['project'],
    recurrence: ['recurrence', 'recurring', 'frequency'],
    recurrence_end: ['recurrenceend', 'enddate', 'until'],
  };
  const mapping = {};
  for (const f of TX_FIELDS) {
    const cands = synonyms[f.key] || [f.key];
    mapping[f.key] = cands.map((c) => byNorm[c]).find(Boolean) || '';
  }
  return mapping;
}
