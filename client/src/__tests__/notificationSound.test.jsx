import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('../api', () => import('../test/apiMock.js'));

import { authApi, notificationApi, ok, resetApiMocks, siteApi } from '../test/apiMock.js';
import { fakeRealtime, makeUser, renderApp } from '../test/helpers.jsx';
import { setSoundOn } from '../utils/notificationSound';

// jsdom has no Web Audio: a stand-in that counts the notes played (each chime = 2 notes)
let notes = 0;
class FakeAudioContext {
  constructor() {
    this.state = 'running';
    this.currentTime = 0;
    this.destination = {};
  }
  resume() {
    return Promise.resolve();
  }
  createOscillator() {
    notes += 1;
    return { type: '', frequency: { value: 0 }, connect: (g) => g, start() {}, stop() {} };
  }
  createGain() {
    const gain = { setValueAtTime() {}, exponentialRampToValueAtTime() {} };
    return { gain, connect: (d) => d };
  }
}
window.AudioContext = FakeAudioContext;

const note = (id, isRead = false) => ({ id, type: 'message', message: `Notification ${id}`, isRead, relatedId: null, createdAt: '2026-12-09T10:00:00.000Z' });
let list;

beforeEach(() => {
  resetApiMocks();
  notes = 0;
  setSoundOn(true);
  list = [note('n1')];
  authApi.me.mockImplementation(() => ok({ user: makeUser({ verificationStatus: 'verified' }) }));
  siteApi.get.mockImplementation(() => ok({ about: 'About WeReUse', vision: '', contact: {} }));
  notificationApi.list.mockImplementation(() => ok({ notifications: list, unreadCount: list.filter((n) => !n.isRead).length }));
});

async function arrive(rt, id) {
  list = [note(id), ...list];
  await act(async () => rt.push('notification:new', {}));
}

describe('notification sound', () => {
  it('chimes for a new notification, but not for the ones already there when the page opened', async () => {
    const rt = fakeRealtime();
    renderApp('/about', { realtime: rt });
    await screen.findByRole('button', { name: 'Notifications, 1 unread' });
    expect(notes).toBe(0);

    await arrive(rt, 'n2');
    await screen.findByRole('button', { name: 'Notifications, 2 unread' });
    expect(notes).toBe(2);

    // the same list again (e.g. the 30-second refresh): no second chime
    await act(async () => rt.push('notification:new', {}));
    await waitFor(() => expect(notificationApi.list).toHaveBeenCalledTimes(3));
    expect(notes).toBe(2);
  });

  it('the panel has a sound on/off button; off means silence', async () => {
    const user = userEvent.setup();
    const rt = fakeRealtime();
    renderApp('/about', { realtime: rt });
    await user.click(await screen.findByRole('button', { name: 'Notifications, 1 unread' }));

    const toggle = screen.getByRole('button', { name: /Notification sound on/ });
    expect(toggle).toHaveAttribute('aria-pressed', 'true');
    await user.click(toggle);
    expect(screen.getByRole('button', { name: /Notification sound off/ })).toHaveAttribute('aria-pressed', 'false');

    await arrive(rt, 'n3');
    await screen.findByText('Notification n3');
    expect(notes).toBe(0);

    // turning it back on plays a preview, and new notifications chime again
    await user.click(screen.getByRole('button', { name: /Notification sound off/ }));
    expect(notes).toBe(2);
    await arrive(rt, 'n4');
    await screen.findByText('Notification n4');
    expect(notes).toBe(4);
  });
});
