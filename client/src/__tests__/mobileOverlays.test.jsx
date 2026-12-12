import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('../api', () => import('../test/apiMock.js'));

import { authApi, ok, resetApiMocks } from '../test/apiMock.js';
import { makeUser, renderApp } from '../test/helpers.jsx';

const ASK = 'Ask WeReUse AI Assistant';
const menu = () => screen.queryByRole('navigation', { name: 'Mobile' });
const assistant = () => screen.queryByRole('dialog', { name: 'WeReUse AI Assistant' });
const notifications = () => screen.queryByRole('heading', { name: 'Notifications' });

beforeEach(() => {
  resetApiMocks();
  authApi.me.mockImplementation(() => ok({ user: makeUser({ verificationStatus: 'verified' }) }));
});

describe('pop-ups on small screens: only one at a time', () => {
  it('opening the assistant closes the menu, the menu closes the assistant, the bell closes both', async () => {
    const user = userEvent.setup();
    renderApp('/listings');
    await user.click(await screen.findByRole('button', { name: 'Open menu' }));
    expect(menu()).toBeInTheDocument();
    // the round buttons are hidden while the menu is open, so they never cover a menu item
    expect(screen.queryAllByRole('link', { name: 'Sell an item' }).filter((a) => a.className.includes('fixed'))).toHaveLength(0);
    expect(screen.getByRole('button', { name: ASK, hidden: true }).className).toMatch(/\bhidden\b/);
    // the page behind the menu does not scroll
    expect(document.documentElement.style.overflow).toBe('hidden');

    await user.click(screen.getByRole('button', { name: ASK, hidden: true }));
    await waitFor(() => expect(assistant()).toBeInTheDocument());
    expect(menu()).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Open menu' }));
    expect(menu()).toBeInTheDocument();
    expect(assistant()).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Notifications' }));
    expect(notifications()).toBeInTheDocument();
    expect(menu()).not.toBeInTheDocument();
    await waitFor(() => expect(document.documentElement.style.overflow).toBe('')); // the page scrolls again
  });

  it('Esc closes the menu', async () => {
    const user = userEvent.setup();
    renderApp('/listings');
    await user.click(await screen.findByRole('button', { name: 'Open menu' }));
    await user.keyboard('{Escape}');
    expect(menu()).not.toBeInTheDocument();
  });
});
