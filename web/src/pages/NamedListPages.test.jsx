import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Categories from './Categories';
import Projects from './Projects';
import { api } from '../api';

vi.mock('../api', () => ({
  api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() },
}));

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(window, 'confirm').mockReturnValue(true);
});

const pages = [
  { name: 'Categories', Page: Categories, path: '/api/categories', noun: 'Category' },
  { name: 'Projects', Page: Projects, path: '/api/projects', noun: 'Project' },
];

describe.each(pages)('$name page', ({ name, Page, path, noun }) => {
  test('lists rows from the API', async () => {
    api.get.mockResolvedValue([
      { id: 1, name: 'Alpha' },
      { id: 2, name: 'Beta' },
    ]);
    render(<Page />);

    expect(screen.getByRole('heading', { name })).toBeInTheDocument();
    expect(await screen.findByText('Alpha')).toBeInTheDocument();
    expect(screen.getByText('Beta')).toBeInTheDocument();
    expect(api.get).toHaveBeenCalledWith(path);
  });

  test('shows an empty state', async () => {
    api.get.mockResolvedValue([]);
    render(<Page />);

    expect(await screen.findByText(`No ${name.toLowerCase()}`)).toBeInTheDocument();
  });

  test('adds a row, requiring a name', async () => {
    api.get.mockResolvedValue([]);
    api.post.mockResolvedValue({ id: 3 });
    const user = userEvent.setup();
    render(<Page />);

    await user.click(screen.getByRole('button', { name: '+ Add' }));
    expect(screen.getByRole('heading', { name: `Add ${noun}` })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByText('Name is required')).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText('Name'), 'Gamma');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(api.post).toHaveBeenCalledWith(path, { name: 'Gamma' });
    await waitFor(() => expect(screen.queryByLabelText('Name')).not.toBeInTheDocument());
    expect(api.get).toHaveBeenCalledTimes(2);
  });

  test('edits a row and shows API errors', async () => {
    api.get.mockResolvedValue([{ id: 7, name: 'Alpha' }]);
    api.put.mockRejectedValueOnce(new Error('name already exists')).mockResolvedValueOnce({});
    const user = userEvent.setup();
    render(<Page />);

    await user.click(await screen.findByRole('button', { name: 'Edit' }));
    expect(screen.getByRole('heading', { name: `Edit ${noun}` })).toBeInTheDocument();
    const input = screen.getByLabelText('Name');
    expect(input).toHaveValue('Alpha');

    await user.clear(input);
    await user.type(input, 'Alpha 2');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('name already exists')).toBeInTheDocument();
    expect(api.put).toHaveBeenCalledWith(`${path}/7`, { name: 'Alpha 2' });

    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.queryByLabelText('Name')).not.toBeInTheDocument());
  });

  test('cancel closes the modal without saving', async () => {
    api.get.mockResolvedValue([]);
    const user = userEvent.setup();
    render(<Page />);

    await user.click(screen.getByRole('button', { name: '+ Add' }));
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByLabelText('Name')).not.toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
  });

  test('deletes a row only after confirmation', async () => {
    api.get.mockResolvedValue([{ id: 9, name: 'Alpha' }]);
    api.delete.mockResolvedValue(null);
    const user = userEvent.setup();
    render(<Page />);
    const row = (await screen.findByText('Alpha')).closest('tr');

    window.confirm.mockReturnValueOnce(false);
    await user.click(within(row).getByRole('button', { name: 'Delete' }));
    expect(api.delete).not.toHaveBeenCalled();

    await user.click(within(row).getByRole('button', { name: 'Delete' }));
    expect(api.delete).toHaveBeenCalledWith(`${path}/9`);
    await waitFor(() => expect(api.get).toHaveBeenCalledTimes(2));
  });
});
