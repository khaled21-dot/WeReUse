import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('../api', () => import('../test/apiMock.js'));

import { resetApiMocks } from '../test/apiMock.js';
import { renderApp } from '../test/helpers.jsx';

// a small in-memory stand-in (this Node version's test environment has no localStorage)
const store = new Map();
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k), clear: () => store.clear() },
});

beforeEach(() => {
  resetApiMocks();
  document.documentElement.classList.remove('dark');
  store.clear();
});

describe('light / dark mode', () => {
  it('the top-bar button switches the theme and remembers the choice', async () => {
    const user = userEvent.setup();
    renderApp('/');
    const toDark = await screen.findByRole('button', { name: 'Switch to dark mode' });
    await user.click(toDark);
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(localStorage.getItem('wereuse:theme')).toBe('dark');

    await user.click(screen.getByRole('button', { name: 'Switch to light mode' }));
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(localStorage.getItem('wereuse:theme')).toBe('light');
  });

  it('starts in the theme that is already on the page (set before the first paint)', async () => {
    document.documentElement.classList.add('dark');
    renderApp('/');
    expect(await screen.findByRole('button', { name: 'Switch to light mode' })).toHaveAttribute('aria-pressed', 'true');
  });
});
