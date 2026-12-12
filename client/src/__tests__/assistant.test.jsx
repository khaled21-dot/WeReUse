import { beforeEach, describe, expect, it } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

vi.mock('../api', () => import('../test/apiMock.js'));

import { aiApi, authApi, fail, ok, resetApiMocks } from '../test/apiMock.js';
import { makeUser, renderApp } from '../test/helpers.jsx';

const ASK = 'Ask WeReUse AI Assistant';
// the round "+" (the navbar has a "Sell an item" link too)
const plusButton = () => screen.queryAllByRole('link', { name: 'Sell an item' }).find((el) => el.className.includes('fixed'));

const laptop = {
  id: 'l1',
  title: 'Dell Inspiron laptop',
  description: 'Good for coding.',
  listingType: 'sell',
  price: 28000,
  condition: 'good',
  images: ['a.jpg'],
  status: 'available',
};

async function openAssistant(user) {
  await user.click(await screen.findByRole('button', { name: ASK }));
  return screen.getByRole('dialog', { name: 'WeReUse AI Assistant' });
}

describe('the floating WeReUse AI Assistant', () => {
  beforeEach(() => resetApiMocks());

  it('is not shown to visitors who are not logged in', async () => {
    renderApp('/');
    expect(await screen.findByRole('link', { name: /create your account/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: ASK })).not.toBeInTheDocument();
  });

  it('keeps the AI icon when open; it turns 180° to open and another 180° to close (back to the start)', async () => {
    authApi.me.mockImplementation(() => ok({ user: makeUser({ verificationStatus: 'verified' }) }));
    const user = userEvent.setup();
    renderApp('/listings');
    const button = await screen.findByRole('button', { name: ASK });
    const icon = () => button.querySelector('svg');
    expect(icon().style.transform).toBe('rotate(0deg)'); // nothing turns on page load
    await user.click(button);
    expect(button).toHaveAccessibleName(/Close/);
    expect(icon().style.transform).toBe('rotate(180deg)'); // still the AI mark, not an X
    expect(icon().querySelector('path[stroke="#1E7FD8"]')).toBeTruthy();
    await user.click(button);
    expect(icon().style.transform).toBe('rotate(360deg)'); // a full circle: looks exactly as before
  });

  it('sits above the "+" for verified students, and is there for pending students too', async () => {
    authApi.me.mockImplementation(() => ok({ user: makeUser({ verificationStatus: 'verified' }) }));
    const { unmount } = renderApp('/listings');
    const ai = await screen.findByRole('button', { name: ASK });
    expect(plusButton()).toBeTruthy();
    expect(ai.className).toMatch(/bottom-\[5\.25rem\]/);
    unmount();

    resetApiMocks();
    authApi.me.mockImplementation(() => ok({ user: makeUser() })); // pending: no "+"
    renderApp('/dashboard');
    const alone = await screen.findByRole('button', { name: ASK });
    expect(plusButton()).toBeUndefined();
    expect(alone.className).toMatch(/bottom-5/);
  });

  it('is hidden inside a chat, where it would cover the message box', async () => {
    authApi.me.mockImplementation(() => ok({ user: makeUser({ verificationStatus: 'verified' }) }));
    renderApp('/support/chat');
    await screen.findByRole('link', { name: 'WeReUse home' });
    expect(screen.queryByRole('button', { name: ASK })).not.toBeInTheDocument();
  });

  it('finds items from a description and links to them and to all results', async () => {
    authApi.me.mockImplementation(() => ok({ user: makeUser({ verificationStatus: 'verified' }) }));
    aiApi.ask.mockImplementation(() =>
      ok({ kind: 'search', reply: 'I found 9 items for "laptop", up to ৳30,000. Here are the 6 best matches:', listings: [laptop], total: 9, browseLink: '/listings?search=laptop&maxPrice=30000', links: [], suggestions: [] })
    );
    const user = userEvent.setup();
    renderApp('/listings');
    const panel = await openAssistant(user);
    expect(within(panel).getByText(/Hi Rahim Uddin!/)).toBeInTheDocument();

    await user.type(within(panel).getByLabelText(/Ask WeReUse AI Assistant/), 'a laptop under 30k{Enter}');
    expect(aiApi.ask).toHaveBeenCalledWith('a laptop under 30k');
    expect(await within(panel).findByText(/I found 9 items/)).toBeInTheDocument();
    expect(within(panel).getByText('a laptop under 30k')).toBeInTheDocument();
    expect(within(panel).getByRole('link', { name: /Dell Inspiron laptop/ })).toHaveAttribute('href', '/listings/l1');
    expect(within(panel).getByRole('link', { name: /See all 9 results/ })).toHaveAttribute('href', '/listings?search=laptop&maxPrice=30000');
  });

  it('answers a question with links, and a suggestion button asks it', async () => {
    authApi.me.mockImplementation(() => ok({ user: makeUser({ verificationStatus: 'verified' }) }));
    aiApi.ask.mockImplementation(() =>
      ok({ kind: 'help', reply: 'After you sign up, I read your university ID card myself.', links: [{ to: '/dashboard', label: 'Open my dashboard' }, { to: 'https://evil.example', label: 'Bad' }], suggestions: [] })
    );
    const user = userEvent.setup();
    renderApp('/listings');
    const panel = await openAssistant(user);
    await user.click(within(panel).getByRole('button', { name: 'How do I get verified?' }));
    expect(aiApi.ask).toHaveBeenCalledWith('How do I get verified?');
    expect(await within(panel).findByText(/read your university ID card/)).toBeInTheDocument();
    expect(within(panel).getByRole('link', { name: /Open my dashboard/ })).toHaveAttribute('href', '/dashboard');
    // only links inside WeReUse are shown
    expect(within(panel).queryByRole('link', { name: /Bad/ })).not.toBeInTheDocument();
  });

  it('can be made bigger and smaller, and remembers the choice', async () => {
    localStorage.removeItem('wereuse:assistantExpanded');
    authApi.me.mockImplementation(() => ok({ user: makeUser({ verificationStatus: 'verified' }) }));
    const user = userEvent.setup();
    const { unmount } = renderApp('/listings');
    const panel = await openAssistant(user);
    expect(panel).toHaveAttribute('data-size', 'normal');
    await user.click(within(panel).getByRole('button', { name: 'Make the chat bigger' }));
    expect(panel).toHaveAttribute('data-size', 'expanded');
    expect(localStorage.getItem('wereuse:assistantExpanded')).toBe('1');
    unmount();

    renderApp('/listings'); // next visit: still big
    const again = await openAssistant(user);
    expect(again).toHaveAttribute('data-size', 'expanded');
    await user.click(within(again).getByRole('button', { name: 'Make the chat smaller' }));
    expect(again).toHaveAttribute('data-size', 'normal');
    localStorage.removeItem('wereuse:assistantExpanded');
  });

  it('Shift+Enter starts a new line, Enter sends', async () => {
    authApi.me.mockImplementation(() => ok({ user: makeUser({ verificationStatus: 'verified' }) }));
    aiApi.ask.mockImplementation(() => ok({ kind: 'unknown', reply: 'Sorry, I did not understand that.', links: [], suggestions: [] }));
    const user = userEvent.setup();
    renderApp('/listings');
    const panel = await openAssistant(user);
    const box = within(panel).getByLabelText(/Ask WeReUse AI Assistant/);
    await user.type(box, 'a laptop{Shift>}{Enter}{/Shift}for coding');
    expect(aiApi.ask).not.toHaveBeenCalled();
    expect(box).toHaveValue('a laptop\nfor coding');
    await user.keyboard('{Enter}');
    expect(aiApi.ask).toHaveBeenCalledWith('a laptop\nfor coding');
  });

  it('shows the server message when asking fails, and Escape closes the panel', async () => {
    authApi.me.mockImplementation(() => ok({ user: makeUser({ verificationStatus: 'verified' }) }));
    aiApi.ask.mockImplementation(() => fail(429, { message: 'WeReUse AI Assistant needs a short break. Please try again in a minute.' }));
    const user = userEvent.setup();
    renderApp('/listings');
    const panel = await openAssistant(user);
    await user.type(within(panel).getByLabelText(/Ask WeReUse AI Assistant/), 'laptop{Enter}');
    expect(await within(panel).findByText(/needs a short break/)).toBeInTheDocument();

    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'WeReUse AI Assistant' })).not.toBeInTheDocument());
    expect(screen.getByRole('button', { name: ASK })).toHaveFocus();
  });

  it('shows the saved chat of the last days (loaded once), with date lines and the 7-day note', async () => {
    authApi.me.mockImplementation(() => ok({ user: makeUser({ verificationStatus: 'verified' }) }));
    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    aiApi.history.mockImplementation(() =>
      ok({
        keepDays: 7,
        messages: [
          { id: 'm1', from: 'me', text: 'a laptop under 30k', createdAt: yesterday },
          { id: 'm2', from: 'ai', kind: 'search', text: 'I found 2 items for "laptop".', listings: [laptop], gone: 1, total: 2, browseLink: '/listings?search=laptop', links: [], createdAt: yesterday },
        ],
      })
    );
    const user = userEvent.setup();
    renderApp('/listings');
    const panel = await openAssistant(user);
    expect(await within(panel).findByText('a laptop under 30k')).toBeInTheDocument();
    expect(within(panel).getByText('Yesterday')).toBeInTheDocument();
    expect(within(panel).getByRole('link', { name: /Dell Inspiron laptop/ })).toHaveAttribute('href', '/listings/l1');
    expect(within(panel).getByText(/1 item from this answer is no longer available/)).toBeInTheDocument();
    expect(within(panel).getByText(/kept for 7 days, then deleted automatically/)).toBeInTheDocument();
    // the example questions are only for an empty chat
    expect(within(panel).queryByRole('button', { name: 'Free books' })).not.toBeInTheDocument();

    // closing and opening again does not load it a second time
    await user.click(within(panel).getByRole('button', { name: 'Close the WeReUse AI Assistant chat' }));
    await openAssistant(user);
    expect(aiApi.history).toHaveBeenCalledTimes(1);
  });

  it('"Clear chat" asks first, then deletes the saved chat', async () => {
    authApi.me.mockImplementation(() => ok({ user: makeUser({ verificationStatus: 'verified' }) }));
    aiApi.history.mockImplementation(() => ok({ keepDays: 7, messages: [{ id: 'm1', from: 'me', text: 'old question', createdAt: new Date().toISOString() }] }));
    const user = userEvent.setup();
    renderApp('/listings');
    const panel = await openAssistant(user);
    expect(await within(panel).findByText('old question')).toBeInTheDocument();
    expect(within(panel).getByText('Today')).toBeInTheDocument();

    await user.click(within(panel).getByRole('button', { name: 'Clear chat' }));
    const confirm = within(panel).getByRole('alertdialog', { name: 'Clear chat' });
    await user.click(within(confirm).getByRole('button', { name: 'Cancel' }));
    expect(aiApi.clearHistory).not.toHaveBeenCalled();
    expect(within(panel).getByText('old question')).toBeInTheDocument();

    await user.click(within(panel).getByRole('button', { name: 'Clear chat' }));
    await user.click(within(within(panel).getByRole('alertdialog', { name: 'Clear chat' })).getByRole('button', { name: 'Delete' }));
    expect(aiApi.clearHistory).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(within(panel).queryByText('old question')).not.toBeInTheDocument());
    expect(within(panel).getByRole('button', { name: 'Free books' })).toBeInTheDocument();
  });
});
