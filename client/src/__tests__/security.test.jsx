import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';

vi.mock('../api', () => import('../test/apiMock.js'));

import { adminApi, authApi, ok, resetApiMocks } from '../test/apiMock.js';
import { makeAdmin, makeUser, renderApp } from '../test/helpers.jsx';

beforeEach(() => {
  resetApiMocks();
  adminApi.list.mockImplementation(() => ok({ users: [], pagination: { page: 1, limit: 10, total: 0, pages: 1 } }));
});

describe('forced password change', () => {
  it('an admin with an example password is sent to the password form, whatever page they open', async () => {
    authApi.me.mockImplementation(() => ok({ user: makeAdmin({ mustChangePassword: true }) }));
    renderApp('/admin/support');
    expect(await screen.findByText('Please choose a new password')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Your profile' })).toBeInTheDocument();
    expect(screen.getByLabelText('Current password')).toBeInTheDocument();
  });

  it('works for a student who is still waiting for verification, too', async () => {
    authApi.me.mockImplementation(() => ok({ user: makeUser({ mustChangePassword: true }) }));
    renderApp('/dashboard');
    expect(await screen.findByText('Please choose a new password')).toBeInTheDocument();
    expect(screen.getByLabelText('Current password')).toBeInTheDocument();
  });

  it('leaves everyone else alone', async () => {
    authApi.me.mockImplementation(() => ok({ user: makeUser() }));
    renderApp('/dashboard');
    expect(await screen.findByRole('heading', { name: /Hi, Rahim/ })).toBeInTheDocument();
    expect(screen.queryByText('Please choose a new password')).not.toBeInTheDocument();
  });
});
