import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('../api', () => import('../test/apiMock.js'));

import { adminApi, authApi, ok, resetApiMocks } from '../test/apiMock.js';
import { makeAdmin, makeUser, renderApp } from '../test/helpers.jsx';

beforeEach(() => {
  resetApiMocks();
});

describe('the dashboard', () => {
  it('greets the student with their full name', async () => {
    authApi.me.mockImplementation(() => ok({ user: makeUser({ name: 'Nusrat Jahan Mim' }) }));
    renderApp('/dashboard');
    expect(await screen.findByRole('heading', { level: 1, name: 'Hi, Nusrat Jahan Mim' })).toBeInTheDocument();
  });

  it('a pending student only waits for the ID card check - no camera step', async () => {
    authApi.me.mockImplementation(() => ok({ user: makeUser({ verificationStatus: 'pending', autoVerification: { state: 'processing' } }) }));
    renderApp('/dashboard');
    expect(await screen.findByRole('heading', { name: 'WeReUse AI Assistant is checking your ID' })).toBeInTheDocument();
    expect(screen.queryByText(/face/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /camera/i })).not.toBeInTheDocument();
  });
});

describe('admins manage students in the list', () => {
  const blocked = makeUser({ id: 'u2', name: 'Sara Khan', email: 'sara@example.com', verificationStatus: 'verified', status: 'suspended', suspendedUntil: '2026-12-05T10:00:00.000Z', moderationReason: 'Spam' });
  const page = (users) => ({ users, pagination: { page: 1, limit: 10, total: users.length, pages: 1 } });

  beforeEach(() => {
    authApi.me.mockImplementation(() => ok({ user: makeAdmin() }));
    adminApi.stats.mockImplementation(() => ok({ stats: { pending: 0, verified: 1, rejected: 0, total: 1 } }));
    adminApi.list.mockImplementation(() => ok(page([blocked])));
  });

  it('shows blocked students and unblocks them', async () => {
    adminApi.moderate.mockImplementation(() => Promise.resolve({ data: { success: true, message: 'Sara Khan can use WeReUse again.', data: { user: { id: 'u2', status: 'active', suspendedUntil: null, moderationReason: '' } } } }));
    const user = userEvent.setup();
    renderApp('/admin');
    expect((await screen.findAllByText('Blocked')).length).toBeGreaterThan(0);

    await user.click(screen.getAllByRole('button', { name: /Manage Sara Khan's account/ })[0]);
    const dialog = await screen.findByRole('dialog');
    const section = within(dialog).getByRole('region', { name: 'Manage account' });
    await user.click(within(section).getByRole('button', { name: /Unblock|Restore/ }));
    await waitFor(() => expect(adminApi.moderate).toHaveBeenCalledWith('u2', { action: 'restore' }));
  });

  it('deletes a student only after typing DELETE', async () => {
    adminApi.deleteUser.mockImplementation(() => Promise.resolve({ data: { success: true, message: "Sara Khan's account was deleted." } }));
    const user = userEvent.setup();
    renderApp('/admin');
    await user.click((await screen.findAllByRole('button', { name: /Manage Sara Khan's account/ }))[0]);
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Delete user' }));

    const confirm = within(dialog).getByRole('button', { name: 'Delete permanently' });
    expect(confirm).toBeDisabled();
    await user.type(within(dialog).getByLabelText(/Reason/), 'Duplicate account');
    await user.type(within(dialog).getByLabelText('Type DELETE to confirm'), 'DELETE');
    await user.click(confirm);
    await waitFor(() => expect(adminApi.deleteUser).toHaveBeenCalledWith('u2', 'Duplicate account'));
    expect(await screen.findByText("Sara Khan's account was deleted.")).toBeInTheDocument();
  });

  it("shows WeReUse AI Assistant's confidence and what it read on the card", async () => {
    const student = makeUser({
      id: 'u3',
      name: 'Tanvir Hasan',
      aiConfidence: 62,
      autoVerification: { state: 'done', decision: 'review', summary: 'WeReUse AI Assistant could not decide (62% confident) - card: registration number none, name 100%.' },
    });
    adminApi.list.mockImplementation(() => ok(page([student])));
    const user = userEvent.setup();
    renderApp('/admin');
    await user.click(await screen.findByRole('button', { name: 'Review Tanvir Hasan' }));
    const panel = await screen.findByRole('region', { name: /WeReUse AI Assistant ID check/ });
    expect(within(panel).getByText('62% confident')).toBeInTheDocument();
    expect(within(panel).getByText(/registration number none, name 100%/)).toBeInTheDocument();
    expect(within(panel).queryByText(/[Ff]ace/)).not.toBeInTheDocument();
  });
});
