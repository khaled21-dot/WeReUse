import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('../api', () => import('../test/apiMock.js'));

import { authApi, fail, resetApiMocks } from '../test/apiMock.js';
import { renderApp } from '../test/helpers.jsx';

beforeEach(() => {
  resetApiMocks();
});

async function tryLogin(user, email = 'rahim@example.com') {
  await user.clear(await screen.findByLabelText('Email address'));
  await user.type(screen.getByLabelText('Email address'), email);
  await user.clear(screen.getByLabelText('Password'));
  await user.type(screen.getByLabelText('Password'), 'WrongPass9');
  await user.click(screen.getByRole('button', { name: 'Log in' }));
}

describe('login lock', () => {
  it('shows how many attempts are left', async () => {
    authApi.login.mockImplementation(() =>
      fail(401, { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password. 2 attempts left before logging in is paused for 30 minutes.', details: { attemptsLeft: 2 } })
    );
    const user = userEvent.setup();
    renderApp('/login');
    await tryLogin(user);
    expect(await screen.findByText(/2 attempts left before logging in is paused for 30 minutes/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Log in' })).toBeEnabled();
  });

  it('pauses the form with a countdown and offers a password reset; another email can still log in', async () => {
    authApi.login.mockImplementation(() =>
      fail(429, {
        code: 'LOGIN_LOCKED',
        message: 'Invalid email or password. Too many failed attempts: logging in to this account is paused for 30 minutes. You can also reset your password.',
        details: { retryAfterSeconds: 1800 },
      })
    );
    const user = userEvent.setup();
    renderApp('/login');
    await tryLogin(user);

    expect(await screen.findByText(/Try again in (30:00|29:5\d)/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Log in' })).toBeDisabled();
    expect(screen.getByRole('link', { name: 'Reset your password' })).toHaveAttribute('href', '/forgot-password');

    // the pause belongs to that one address
    await user.type(screen.getByLabelText('Email address'), 'x');
    expect(screen.getByRole('button', { name: 'Log in' })).toBeEnabled();
  });
});
