import { toCsv, parseCsv, downloadCsv } from './csv';

test('round-trips simple rows', () => {
  const csv = toCsv(
    ['a', 'b'],
    [
      { a: '1', b: '2' },
      { a: '3', b: '4' },
    ]
  );
  expect(csv).toBe('a,b\n1,2\n3,4');
  const { headers, rows } = parseCsv(csv);
  expect(headers).toEqual(['a', 'b']);
  expect(rows).toEqual([
    { a: '1', b: '2' },
    { a: '3', b: '4' },
  ]);
});

test('quotes and unquotes fields with commas, quotes and newlines', () => {
  const csv = toCsv(['name', 'note'], [{ name: 'Acme, Inc', note: 'he said "hi"\nbye' }]);
  const { rows } = parseCsv(csv);
  expect(rows[0].name).toBe('Acme, Inc');
  expect(rows[0].note).toBe('he said "hi"\nbye');
});

test('ignores a trailing newline', () => {
  const { rows } = parseCsv('a,b\n1,2\n');
  expect(rows).toHaveLength(1);
});

test('downloadCsv saves the text through a temporary object URL', async () => {
  URL.createObjectURL = vi.fn(() => 'blob:csv');
  URL.revokeObjectURL = vi.fn();
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function () {
    expect(this.download).toBe('out.csv');
    expect(this.href).toBe('blob:csv');
  });

  downloadCsv('out.csv', 'a,b\n1,2');

  expect(click).toHaveBeenCalledTimes(1);
  const blob = URL.createObjectURL.mock.calls[0][0];
  expect(blob.type).toBe('text/csv;charset=utf-8');
  expect(await blob.text()).toBe('a,b\n1,2');
  expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:csv');
  click.mockRestore();
});
