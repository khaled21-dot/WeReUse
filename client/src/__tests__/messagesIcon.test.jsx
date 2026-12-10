import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('../api', () => import('../test/apiMock.js'));

import { authApi, chatApi, ok, resetApiMocks, siteApi } from '../test/apiMock.js';
import { fakeRealtime, makeUser, renderApp } from '../test/helpers.jsx';

beforeEach(() => {
  resetApiMocks();
  authApi.me.mockImplementation(() => ok({ user: makeUser({ verificationStatus: 'verified' }) }));
  siteApi.get.mockImplementation(() => ok({ about: 'About WeReUse', vision: '', contact: {} }));
  chatApi.list.mockImplementation(() => ok({ conversations: [] }));
});

describe('message icon next to the notification bell', () => {
  it('shows the unread count and opens Messages', async () => {
    const user = userEvent.setup();
    renderApp('/about', { realtime: fakeRealtime({ unread: 3 }) });
    const icon = await screen.findByRole('link', { name: 'Messages, 3 unread' });
    expect(icon).toHaveAttribute('href', '/messages');
    expect(icon).toHaveTextContent('3');
    // it sits right before the bell
    const bell = screen.getByRole('button', { name: /^Notifications/ });
    expect(icon.compareDocumentPosition(bell) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await user.click(icon);
    expect(await screen.findByRole('heading', { name: 'Messages' })).toBeInTheDocument();
  });

  it('has no badge when everything is read', async () => {
    renderApp('/about', { realtime: fakeRealtime({ unread: 0 }) });
    const links = await screen.findAllByRole('link', { name: 'Messages' });
    const icon = links.find((a) => a.getAttribute('title') === 'Messages');
    expect(icon).toBeTruthy();
    expect(icon).not.toHaveTextContent(/\d/);
  });

  it('is not shown when logged out', async () => {
    authApi.me.mockImplementation(() => Promise.reject({ response: { status: 401, data: {} } }));
    renderApp('/about');
    await screen.findByText('About WeReUse');
    expect(screen.queryByRole('link', { name: /^Messages/ })).not.toBeInTheDocument();
  });
});
