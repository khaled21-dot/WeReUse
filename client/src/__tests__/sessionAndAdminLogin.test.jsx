import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('../api', () => import('../test/apiMock.js'));

import { authApi, chatApi, fail, ok, resetApiMocks, siteApi } from '../test/apiMock.js';
import { makeAdmin, makeUser, readyChat, renderApp } from '../test/helpers.jsx';
import { clearKeys } from '../crypto/keyStore';
import { SESSION_EXPIRED_EVENT } from '../api/client';

beforeEach(async () => {
  resetApiMocks();
  await clearKeys();
  globalThis.localStorage?.clear?.();
  globalThis.sessionStorage?.clear?.();
});

afterEach(() => {
  vi.useRealTimers();
});

async function enterPassword(user, email = 'admin@wereuse.com') {
  await user.type(await screen.findByLabelText('Email address'), email);
  await user.type(screen.getByLabelText('Password'), 'Admin@12345');
  await user.click(screen.getByRole('button', { name: 'Log in' }));
}

describe('admin login with an e-mailed code', () => {
  it('asks admins for the code from their email, then logs them in', async () => {
    authApi.login.mockImplementation(() => ok({ codeRequired: true, ticket: 't1', email: 'admin@wereuse.com', expiresInMinutes: 10, resendAfterSeconds: 60 }));
    authApi.verifyLoginCode.mockImplementation(() => ok({ user: makeAdmin(), sessionTimeoutMinutes: 30 }));
    const user = userEvent.setup();
    renderApp('/login');
    await enterPassword(user);

    expect(await screen.findByRole('heading', { name: 'Check your email' })).toBeInTheDocument();
    expect(screen.getByText(/ad\*\*\*@wereuse\.com/)).toBeInTheDocument();
    await user.type(screen.getByLabelText('Verification code'), '123456');
    await user.click(screen.getByRole('button', { name: 'Log in' }));

    await waitFor(() => expect(authApi.verifyLoginCode).toHaveBeenCalledWith('t1', '123456'));
    expect(await screen.findByText(/Welcome back, Site/)).toBeInTheDocument();
  });

  it('shows a wrong code, and sends the admin back to the password after too many', async () => {
    authApi.login.mockImplementation(() => ok({ codeRequired: true, ticket: 't1', email: 'admin@wereuse.com', expiresInMinutes: 10, resendAfterSeconds: 0 }));
    authApi.verifyLoginCode
      .mockImplementationOnce(() => fail(400, { code: 'INVALID_CODE', message: 'That code is not correct. 4 attempts left.', errors: { code: 'That code is not correct. 4 attempts left.' } }))
      .mockImplementationOnce(() => fail(429, { code: 'TOO_MANY_ATTEMPTS', message: 'Too many wrong codes. Please enter your email and password again.' }));
    const user = userEvent.setup();
    renderApp('/login');
    await enterPassword(user);

    await user.type(await screen.findByLabelText('Verification code'), '000000');
    await user.click(screen.getByRole('button', { name: 'Log in' }));
    expect(await screen.findByText('That code is not correct. 4 attempts left.')).toBeInTheDocument();

    await user.clear(screen.getByLabelText('Verification code'));
    await user.type(screen.getByLabelText('Verification code'), '111111');
    await user.click(screen.getByRole('button', { name: 'Log in' }));
    expect(await screen.findByText(/Too many wrong codes/)).toBeInTheDocument();
    expect(screen.getByLabelText('Password')).toHaveValue('');
  });

  it('can send a new code', async () => {
    authApi.login.mockImplementation(() => ok({ codeRequired: true, ticket: 't9', email: 'admin@wereuse.com', expiresInMinutes: 10, resendAfterSeconds: 0 }));
    authApi.resendLoginCode.mockImplementation(() => ok({ resendAfterSeconds: 60 }));
    const user = userEvent.setup();
    renderApp('/login');
    await enterPassword(user);
    await user.click(await screen.findByRole('button', { name: 'Resend code' }));
    expect(authApi.resendLoginCode).toHaveBeenCalledWith('t9');
    expect(await screen.findByText(/A new code is on its way/)).toBeInTheDocument();
  });

  it('students are logged in straight away', async () => {
    authApi.login.mockImplementation(() => ok({ user: makeUser(), sessionTimeoutMinutes: 30 }));
    const user = userEvent.setup();
    renderApp('/login');
    await enterPassword(user, 'rahim@example.com');
    expect(await screen.findByText(/Welcome back, Rahim/)).toBeInTheDocument();
    expect(authApi.verifyLoginCode).not.toHaveBeenCalled();
  });
});

describe('session timeout', () => {
  it('warns 2 minutes before, then logs out after 30 minutes without activity', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    authApi.me.mockImplementation(() => ok({ user: makeUser(), sessionTimeoutMinutes: 30 }));
    siteApi.get.mockImplementation(() => ok({ about: 'About WeReUse', contact: {} }));
    renderApp('/about');
    expect(await screen.findByText('About WeReUse')).toBeInTheDocument();

    await act(async () => {
      vi.advanceTimersByTime(28.5 * 60 * 1000);
    });
    expect(await screen.findByRole('alertdialog')).toHaveTextContent(/logged out in 1:\d\d/);

    await act(async () => {
      vi.advanceTimersByTime(2 * 60 * 1000);
    });
    await waitFor(() => expect(authApi.logout).toHaveBeenCalled());
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('"Stay logged in" keeps the session', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    authApi.me.mockImplementation(() => ok({ user: makeUser(), sessionTimeoutMinutes: 30 }));
    siteApi.get.mockImplementation(() => ok({ about: 'About WeReUse', contact: {} }));
    renderApp('/about');
    await screen.findByText('About WeReUse');
    await act(async () => {
      vi.advanceTimersByTime(29 * 60 * 1000);
    });
    const stay = await screen.findByRole('button', { name: 'Stay logged in' });
    await act(async () => {
      stay.click();
    });
    await act(async () => {
      vi.advanceTimersByTime(5 * 60 * 1000);
    });
    expect(authApi.logout).not.toHaveBeenCalled();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('when the server says the session ended, the login page explains why', async () => {
    authApi.me.mockImplementation(() => ok({ user: makeUser(), sessionTimeoutMinutes: 30 }));
    siteApi.get.mockImplementation(() => ok({ about: 'About WeReUse', contact: {} }));
    renderApp('/profile');
    await screen.findAllByRole('heading', { name: /profile/i });
    act(() => {
      window.dispatchEvent(new CustomEvent(SESSION_EXPIRED_EVENT, { detail: { message: 'You were logged out after 30 minutes without activity. Please log in again.' } }));
    });
    expect(await screen.findByText('You were logged out after 30 minutes without activity. Please log in again.')).toBeInTheDocument();
    expect(screen.getByLabelText('Email address')).toBeInTheDocument();
  });
});

describe('chat avatars open the profile', () => {
  it('clicking the other student’s photo opens their profile; my photo opens mine', async () => {
    authApi.me.mockImplementation(() => ok({ user: makeUser({ verificationStatus: 'verified' }) }));
    const mine = await readyChat('u1');
    chatApi.get.mockImplementation(() =>
      ok({
        conversation: {
          id: 'c1',
          myRole: 'buyer',
          me: { id: 'u1', name: 'Rahim Uddin' },
          other: { id: 's1', name: 'Karim Seller', isVerified: true },
          listing: { id: 'l1', title: 'Desk lamp', image: null, status: 'available', price: 300, listingType: 'sell', deleted: false },
          agreedOffer: null,
          order: null,
          theirReadAt: null,
          keys: { mine: { keyId: mine.keyId, publicKey: mine.publicKey }, theirs: null },
        },
      })
    );
    chatApi.messages.mockImplementation(() =>
      ok({
        messages: [
          { id: 'm1', conversationId: 'c1', senderId: 'u1', type: 'system', text: 'Chat started', offer: null, createdAt: '2026-11-20T10:00:00.000Z' },
          { id: 'm2', conversationId: 'c1', senderId: 's1', type: 'offer', text: '', offer: { amount: 250, status: 'pending' }, createdAt: '2026-11-20T10:01:00.000Z' },
          { id: 'm3', conversationId: 'c1', senderId: 'u1', type: 'offer', text: '', offer: { amount: 260, status: 'pending' }, createdAt: '2026-11-20T10:02:00.000Z' },
        ],
        hasMore: false,
      })
    );
    chatApi.markRead.mockImplementation(() => ok({}));
    renderApp('/messages/c1');

    const theirs = await screen.findAllByRole('link', { name: "View Karim Seller's profile" });
    expect(theirs.length).toBeGreaterThanOrEqual(2); // in the header and next to their message
    theirs.forEach((a) => expect(a).toHaveAttribute('href', '/users/s1'));
    expect(screen.getByRole('link', { name: 'View your profile' })).toHaveAttribute('href', '/profile');
  });
});
