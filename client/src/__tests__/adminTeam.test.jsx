import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('../api', () => import('../test/apiMock.js'));

import { adminApi, authApi, ok, resetApiMocks } from '../test/apiMock.js';
import { fakeRealtime, makeAdmin, makeUser, renderApp } from '../test/helpers.jsx';

const TEAM = [
  { id: 'a1', name: 'Site Admin', email: 'admin@wereuse.com', phone: '01700000000', avatar: null, adminBadge: { label: 'Admin', color: '#FFD700' }, status: 'active', createdAt: '2026-09-01T10:00:00.000Z', lastLoginAt: null, isYou: true, marketplaceId: 'm1', addedBy: null },
  { id: 'a2', name: 'Rina Akter', email: 'rina@wereuse.com', phone: '01700000002', avatar: null, adminBadge: { label: 'Admin', color: '#FFD700' }, status: 'active', createdAt: '2026-10-01T10:00:00.000Z', lastLoginAt: '2026-10-05T10:00:00.000Z', isYou: false, marketplaceId: 'm2', addedBy: { how: 'promoted', name: 'Site Admin' } },
  { id: 'a3', name: 'Karim Uddin', email: 'karim@wereuse.com', phone: '01700000003', avatar: null, adminBadge: null, status: 'disabled', createdAt: '2026-11-01T10:00:00.000Z', lastLoginAt: null, isYou: false, marketplaceId: null, addedBy: { how: 'created', name: 'Rina Akter' } },
];

beforeEach(() => {
  resetApiMocks();
  adminApi.admins.mockImplementation(() => ok({ admins: TEAM, total: TEAM.length }));
});

describe('Admins page', () => {
  it('lists every admin with contact details, who added them and which one is you', async () => {
    authApi.me.mockImplementation(() => ok({ user: makeAdmin() }));
    renderApp('/admin/admins');
    const list = await screen.findByRole('list', { name: 'Admin list' });
    const items = within(list).getAllByRole('listitem');
    expect(items).toHaveLength(3);
    expect(screen.getByText(/Everyone who runs WeReUse \(3\)/)).toBeInTheDocument();

    expect(within(items[0]).getByText('You')).toBeInTheDocument();
    expect(within(items[1]).getByRole('link', { name: 'Rina Akter' })).toHaveAttribute('href', '/users/m2');
    expect(within(items[1]).getByRole('link', { name: 'rina@wereuse.com' })).toHaveAttribute('href', 'mailto:rina@wereuse.com');
    expect(within(items[1]).getByRole('link', { name: '01700000002' })).toHaveAttribute('href', 'tel:01700000002');
    expect(within(items[1]).getByText(/Promoted from student by Site Admin/)).toBeInTheDocument();
    expect(within(items[2]).getByText('Disabled')).toBeInTheDocument();
    expect(within(items[2]).getByText(/Added by Rina Akter · never logged in/)).toBeInTheDocument();
  });

  it('filters by name, e-mail or phone', async () => {
    const user = userEvent.setup();
    authApi.me.mockImplementation(() => ok({ user: makeAdmin() }));
    renderApp('/admin/admins');
    await screen.findByRole('list', { name: 'Admin list' });

    await user.type(screen.getByLabelText('Search admins'), 'karim');
    expect(within(screen.getByRole('list', { name: 'Admin list' })).getAllByRole('listitem')).toHaveLength(1);
    await user.clear(screen.getByLabelText('Search admins'));
    await user.type(screen.getByLabelText('Search admins'), '0000002');
    expect(screen.getByText('Rina Akter')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Search admins'), 'zzz');
    expect(screen.getByText(/No admins match/)).toBeInTheDocument();
  });

  it('is in the admin menu', async () => {
    const user = userEvent.setup();
    authApi.me.mockImplementation(() => ok({ user: makeAdmin() }));
    renderApp('/admin/admins');
    await screen.findByRole('list', { name: 'Admin list' });
    const navbar = screen.getByRole('navigation', { name: 'Main' });
    await user.click(within(navbar).getByRole('button', { name: 'Admin' }));
    expect(within(navbar).getByRole('link', { name: 'Admins' })).toHaveAttribute('href', '/admin/admins');
  });

  it('students cannot open it', async () => {
    authApi.me.mockImplementation(() => ok({ user: makeUser() }));
    renderApp('/admin/admins');
    await screen.findByRole('navigation', { name: 'Main' });
    expect(screen.queryByRole('list', { name: 'Admin list' })).not.toBeInTheDocument();
    expect(adminApi.admins).not.toHaveBeenCalled();
  });
});

describe('Admin messages', () => {
  const CHAT = { id: 'c1', with: { id: 'a2', name: 'Rina Akter', email: 'rina@wereuse.com', avatar: null, adminBadge: null, status: 'active' }, lastMessage: { text: 'Can you check the reports?', mine: false, at: '2026-12-01T10:00:00.000Z' }, unread: 1, theirReadAt: null };
  const MESSAGES = [{ id: 'm1', from: 'a2', text: 'Can you check the reports?', createdAt: '2026-12-01T10:00:00.000Z' }];

  beforeEach(() => {
    authApi.me.mockImplementation(() => ok({ user: makeAdmin() }));
    adminApi.teamChats.mockImplementation(() => ok({ chats: [CHAT], unread: 1 }));
    adminApi.teamChat.mockImplementation((id) =>
      ok(id === 'a2' ? { with: CHAT.with, chat: CHAT, messages: MESSAGES, hasMore: false } : { with: TEAM.find((a) => a.id === id), chat: null, messages: [], hasMore: false })
    );
    adminApi.teamRead.mockImplementation(() => ok({ readAt: '2026-12-01T10:05:00.000Z' }));
  });

  it('admins have an "Admin messages" icon with the unread count; students do not', async () => {
    adminApi.teamUnread.mockImplementation(() => ok({ count: 3 }));
    const { unmount } = renderApp('/admin/admins');
    expect(await screen.findByRole('link', { name: 'Admin messages, 3 unread' })).toHaveAttribute('href', '/admin/messages');
    unmount();

    authApi.me.mockImplementation(() => ok({ user: makeUser() }));
    renderApp('/listings');
    await screen.findByRole('navigation', { name: 'Main' });
    expect(screen.queryByRole('link', { name: /Admin messages/ })).not.toBeInTheDocument();
    expect(adminApi.teamUnread).toHaveBeenCalledTimes(1); // only for the admin
  });

  it("links the other admin's photo and name to their marketplace profile", async () => {
    const user = userEvent.setup();
    const withProfile = { ...CHAT.with, profileId: 'p2' };
    adminApi.teamChats.mockImplementation(() => ok({ chats: [{ ...CHAT, with: withProfile }], unread: 1 }));
    adminApi.teamChat.mockImplementation(() => ok({ with: withProfile, chat: { ...CHAT, with: withProfile }, messages: MESSAGES, hasMore: false }));
    renderApp('/admin/messages');
    const aside = await screen.findByRole('complementary', { name: 'Admins' });
    await user.click((await within(aside).findAllByRole('button'))[0]);
    await screen.findByRole('log', { name: 'Messages with Rina Akter' });
    const links = screen.getAllByRole('link').filter((a) => a.getAttribute('href') === '/users/p2');
    expect(links.length).toBeGreaterThanOrEqual(2); // header photo + name, and the photo next to their message
  });

  it('lists my chats first, then the rest of the team; opening a chat marks it read', async () => {
    const user = userEvent.setup();
    renderApp('/admin/messages');
    const aside = await screen.findByRole('complementary', { name: 'Admins' });
    const buttons = await within(aside).findAllByRole('button');
    expect(buttons.map((b) => b.textContent)).toEqual([expect.stringContaining('Rina Akter'), expect.stringContaining('Karim Uddin')]);
    expect(within(buttons[1]).getByText('Start a conversation')).toBeInTheDocument();
    expect(within(aside).queryByText('Site Admin')).not.toBeInTheDocument(); // not myself

    await user.click(buttons[0]);
    expect(await screen.findByRole('log', { name: 'Messages with Rina Akter' })).toHaveTextContent('Can you check the reports?');
    expect(adminApi.teamRead).toHaveBeenCalledWith('a2');
  });

  it('sends a message, and shows replies pushed live', async () => {
    const user = userEvent.setup();
    const rt = fakeRealtime();
    adminApi.teamSend.mockImplementation((id, text) => ok({ chat: { ...CHAT, unread: 0 }, message: { id: 'm2', from: 'a1', text, createdAt: '2026-12-01T10:06:00.000Z' } }));
    renderApp('/admin/messages?with=a2', { realtime: rt });
    const log = await screen.findByRole('log', { name: 'Messages with Rina Akter' });

    await user.type(screen.getByLabelText('Message'), 'On it!{Enter}');
    expect(adminApi.teamSend).toHaveBeenCalledWith('a2', 'On it!');
    expect(await within(log).findByText('On it!')).toBeInTheDocument();

    rt.push('adminchat:message', { withId: 'a2', message: { id: 'm3', from: 'a2', text: 'Thanks', createdAt: '2026-12-01T10:07:00.000Z' } });
    expect(await within(log).findByText('Thanks')).toBeInTheDocument();
    rt.push('adminchat:message', { withId: 'a9', message: { id: 'm4', from: 'a9', text: 'Other chat', createdAt: '2026-12-01T10:08:00.000Z' } });
    expect(within(log).queryByText('Other chat')).not.toBeInTheDocument();

    rt.push('adminchat:read', { withId: 'a2', readAt: '2026-12-01T10:09:00.000Z' });
    expect(await within(log).findByText('Seen')).toBeInTheDocument();
  });

  it('the Admins page has a Message button for the others (not for me or disabled admins)', async () => {
    renderApp('/admin/admins');
    await screen.findByRole('list', { name: 'Admin list' });
    expect(screen.getByRole('link', { name: 'Message Rina Akter' })).toHaveAttribute('href', '/admin/messages?with=a2');
    expect(screen.queryByRole('link', { name: 'Message Site Admin' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Message Karim Uddin' })).not.toBeInTheDocument();
  });

  it('cannot write to a disabled admin', async () => {
    renderApp('/admin/messages?with=a3');
    await screen.findByRole('log', { name: 'Messages with Karim Uddin' });
    expect(screen.getByText(/admin account is disabled/)).toBeInTheDocument();
    expect(screen.getByLabelText('Message')).toBeDisabled();
  });
});

describe('Remove admin', () => {
  beforeEach(() => authApi.me.mockImplementation(() => ok({ user: makeAdmin() })));

  it('every other admin has a Remove button; I do not', async () => {
    renderApp('/admin/admins');
    await screen.findByRole('list', { name: 'Admin list' });
    expect(screen.getByRole('button', { name: 'Remove admin Rina Akter' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Remove admin Karim Uddin' })).toBeInTheDocument(); // disabled admins too
    expect(screen.queryByRole('button', { name: 'Remove admin Site Admin' })).not.toBeInTheDocument();
  });

  it('asks first; by default the admin stays as a student; Cancel does nothing', async () => {
    const user = userEvent.setup();
    adminApi.removeAdmin.mockImplementation(() => ok({ mode: 'student' }));
    renderApp('/admin/admins');
    await screen.findByRole('list', { name: 'Admin list' });

    await user.click(screen.getByRole('button', { name: 'Remove admin Rina Akter' }));
    await user.click(within(screen.getByRole('group', { name: 'Remove Rina Akter' })).getByRole('button', { name: 'Cancel' }));
    expect(adminApi.removeAdmin).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Remove admin Rina Akter' }));
    const panel = screen.getByRole('group', { name: 'Remove Rina Akter' });
    expect(within(panel).getByRole('radio', { name: /Keep them as a student/ })).toBeChecked();
    await user.type(within(panel).getByLabelText(/Reason/), 'Back to studies');
    await user.click(within(panel).getByRole('button', { name: 'Yes, make Rina a student' }));
    expect(adminApi.removeAdmin).toHaveBeenCalledWith('a2', { mode: 'student', reason: 'Back to studies' });
    await waitFor(() => expect(screen.queryByText('Rina Akter')).not.toBeInTheDocument());
    expect(within(screen.getByRole('list', { name: 'Admin list' })).getAllByRole('listitem')).toHaveLength(2);
  });

  it('can delete the account completely instead', async () => {
    const user = userEvent.setup();
    adminApi.removeAdmin.mockImplementation(() => ok({ mode: 'delete' }));
    renderApp('/admin/admins');
    await screen.findByRole('list', { name: 'Admin list' });
    await user.click(screen.getByRole('button', { name: 'Remove admin Karim Uddin' }));
    const panel = screen.getByRole('group', { name: 'Remove Karim Uddin' });
    await user.click(within(panel).getByRole('radio', { name: /Delete their account completely/ }));
    expect(panel).toHaveTextContent('This cannot be undone');
    await user.click(within(panel).getByRole('button', { name: "Yes, delete Karim's account" }));
    expect(adminApi.removeAdmin).toHaveBeenCalledWith('a3', { mode: 'delete', reason: '' });
  });

  it('shows the server refusal (e.g. the last active admin)', async () => {
    const user = userEvent.setup();
    adminApi.removeAdmin.mockImplementation(() => Promise.reject({ response: { status: 409, data: { success: false, message: 'This is the last active admin, so it cannot be removed.' } } }));
    renderApp('/admin/admins');
    await screen.findByRole('list', { name: 'Admin list' });
    await user.click(screen.getByRole('button', { name: 'Remove admin Rina Akter' }));
    await user.click(screen.getByRole('button', { name: 'Yes, make Rina a student' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('last active admin');
    expect(screen.getByText('Rina Akter')).toBeInTheDocument();
  });
});
