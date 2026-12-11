import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('../api', () => import('../test/apiMock.js'));

import { authApi, chatApi, ok, resetApiMocks, siteApi } from '../test/apiMock.js';
import { makeAdmin, makeUser, renderApp } from '../test/helpers.jsx';

const floating = () => screen.queryAllByRole('link', { name: 'Sell an item' }).find((a) => a.className.includes('fixed'));

beforeEach(() => {
  resetApiMocks();
  siteApi.get.mockImplementation(() => ok({ about: 'About WeReUse', vision: '', contact: {} }));
});

describe('floating "+" button', () => {
  it('verified students see it on every page; it opens the item form', async () => {
    authApi.me.mockImplementation(() => ok({ user: makeUser({ verificationStatus: 'verified' }) }));
    renderApp('/about');
    await screen.findByText('About WeReUse');
    expect(floating()).toHaveAttribute('href', '/listings/new');
  });

  it('a click turns the "+" a quarter circle, then opens the item form', async () => {
    const user = userEvent.setup();
    authApi.me.mockImplementation(() => ok({ user: makeUser({ verificationStatus: 'verified' }) }));
    renderApp('/about');
    await screen.findByText('About WeReUse');
    const plus = floating().querySelector('svg');
    expect(plus.getAttribute('class')).not.toMatch(/rotate-90/);
    await user.click(floating());
    expect(plus.getAttribute('class')).toMatch(/rotate-90/);
    expect(await screen.findByRole('heading', { level: 1, name: /Post an item|Sell|item/i })).toBeInTheDocument();
    expect(floating()).toBeUndefined(); // hidden on the form itself
  });

  it('admins see it too', async () => {
    authApi.me.mockImplementation(() => ok({ user: makeAdmin() }));
    renderApp('/about');
    await screen.findByText('About WeReUse');
    expect(floating()).toBeTruthy();
  });

  it('not for visitors or students who are not verified yet', async () => {
    renderApp('/about');
    await screen.findByText('About WeReUse');
    expect(floating()).toBeUndefined();
  });

  it('not on the item form itself, nor over a chat’s message box', async () => {
    authApi.me.mockImplementation(() => ok({ user: makeUser({ verificationStatus: 'verified' }) }));
    chatApi.get.mockImplementation(() => new Promise(() => {}));
    chatApi.messages.mockImplementation(() => new Promise(() => {}));
    renderApp('/messages/c1');
    await screen.findByRole('navigation', { name: 'Main' });
    expect(floating()).toBeUndefined();
  });
});
