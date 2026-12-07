import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('../api', () => import('../test/apiMock.js'));

import { adminApi, authApi, ok, resetApiMocks, supportApi } from '../test/apiMock.js';
import { makeAdmin, makeUser, renderApp } from '../test/helpers.jsx';

const AVATAR = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000001.jpg';
const thread = (over = {}) => ({ id: 't1', status: 'open', lastMessage: null, unread: 0, theirReadAt: null, createdAt: '2026-11-29T08:00:00.000Z', ...over });
const msg = (id, from, text, over = {}) => ({ id, threadId: 't1', from, text, createdAt: `2026-11-29T08:0${id.slice(-1)}:00.000Z`, ...over });

beforeEach(() => {
  resetApiMocks();
});

describe('Support for students', () => {
  it('shows the team as "WeReUse Support" with the logo, and the student with their own photo', async () => {
    authApi.me.mockImplementation(() => ok({ user: makeUser({ verificationStatus: 'verified', avatar: AVATAR }) }));
    supportApi.get.mockImplementation(() =>
      ok({ thread: thread({ unread: 1 }), messages: [msg('m1', 'user', 'My payment failed.'), msg('m2', 'admin', 'We are checking it now.')], hasMore: false })
    );
    supportApi.markRead.mockImplementation(() => ok({}));
    renderApp('/support/chat');

    const log = await screen.findByRole('log', { name: 'Support messages' });
    expect(within(log).getByText('We are checking it now.')).toBeInTheDocument();
    expect(within(log).getAllByText('WeReUse Support').length).toBeGreaterThan(0);
    const images = log.querySelectorAll('img');
    expect([...images].some((img) => img.getAttribute('src') === '/logo.png')).toBe(true); // the team's avatar
    expect([...images].some((img) => img.getAttribute('src').includes(AVATAR))).toBe(true); // the student's own photo
    await waitFor(() => expect(supportApi.markRead).toHaveBeenCalled()); // the reply was unread
    expect(screen.getByText(/read by the WeReUse admin team/)).toBeInTheDocument();
  });

  it('starts a conversation by sending the first message', async () => {
    authApi.me.mockImplementation(() => ok({ user: makeUser() })); // also before verification
    supportApi.get.mockImplementation(() => ok({ thread: null, messages: [], hasMore: false }));
    supportApi.send.mockImplementation((text) => ok({ thread: thread(), message: msg('m1', 'user', text) }));
    const user = userEvent.setup();
    renderApp('/support/chat');

    expect(await screen.findByText('Ask us anything - we are here to help.')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Message'), 'When will my ID be checked?');
    await user.click(screen.getByRole('button', { name: 'Send message' }));
    expect(supportApi.send).toHaveBeenCalledWith('When will my ID be checked?');
    expect(await screen.findByText('When will my ID be checked?')).toBeInTheDocument();
    expect(screen.getByLabelText('Message')).toHaveValue('');
  });

  it('has a Support link with the number of unread replies', async () => {
    authApi.me.mockImplementation(() => ok({ user: makeUser({ verificationStatus: 'verified' }) }));
    supportApi.unreadCount.mockImplementation(() => ok({ count: 2 }));
    renderApp('/dashboard');
    const links = await screen.findAllByRole('link', { name: /Support/ });
    const nav = links.find((l) => l.getAttribute('href') === '/support/chat');
    expect(nav).toBeTruthy();
    await waitFor(() => expect(within(nav).getByText('2 unread')).toBeInTheDocument());
  });
});

describe('Support inbox for admins', () => {
  const row = {
    id: 't1',
    status: 'open',
    unread: 1,
    lastMessage: { text: 'My payment failed.', from: 'user', at: '2026-11-29T08:01:00.000Z' },
    user: { id: 'u1', name: 'Rahim Uddin', email: 'rahim@example.com', avatar: AVATAR, universityRegNumber: '241-35-100', verificationStatus: 'verified', status: 'active' },
  };

  beforeEach(() => {
    authApi.me.mockImplementation(() => ok({ user: makeAdmin() }));
    adminApi.supportThreads.mockImplementation(() => ok({ threads: [row], counts: { open: 1, closed: 0, all: 1, unread: 1 } }));
    adminApi.supportThread.mockImplementation(() =>
      ok({ thread: { ...row, theirReadAt: null }, messages: [msg('m1', 'user', 'My payment failed.'), msg('m2', 'admin', 'Checking.', { adminName: 'Site Admin' })], hasMore: false })
    );
    adminApi.supportRead.mockImplementation(() => ok({}));
  });

  it('lists conversations, opens one, shows which admin answered, and replies as WeReUse Support', async () => {
    adminApi.supportReply.mockImplementation((id, text) => ok({ message: msg('m3', 'admin', text, { adminName: 'Site Admin' }) }));
    const user = userEvent.setup();
    renderApp('/admin/support');

    const list = await screen.findByRole('complementary', { name: 'Support conversations' });
    await user.click(await within(list).findByRole('button', { name: /Rahim Uddin/ }));
    const log = await screen.findByRole('log', { name: 'Support messages' });
    expect(within(log).getByText('My payment failed.')).toBeInTheDocument();
    expect(within(log).getByText('WeReUse Support · Site Admin')).toBeInTheDocument();
    await waitFor(() => expect(adminApi.supportRead).toHaveBeenCalledWith('t1')); // it had an unread message

    await user.type(screen.getByLabelText('Message'), 'Fixed - please try again.');
    await user.click(screen.getByRole('button', { name: 'Send message' }));
    expect(adminApi.supportReply).toHaveBeenCalledWith('t1', 'Fixed - please try again.');
    expect(await within(log).findByText('Fixed - please try again.')).toBeInTheDocument();
  });

  it('closes a conversation', async () => {
    adminApi.supportStatus.mockImplementation(() => Promise.resolve({ data: { success: true, message: 'Conversation closed. It reopens if the student writes again.' } }));
    const user = userEvent.setup();
    renderApp('/admin/support?t=t1');
    await user.click(await screen.findByRole('button', { name: 'Close' }));
    expect(adminApi.supportStatus).toHaveBeenCalledWith('t1', 'closed');
    expect(await screen.findByRole('button', { name: 'Reopen' })).toBeInTheDocument();
  });
});
