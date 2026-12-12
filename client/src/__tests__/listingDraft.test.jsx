import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('../api', () => import('../test/apiMock.js'));

import { authApi, categoryApi, listingApi, ok, resetApiMocks } from '../test/apiMock.js';
import { makeUser, pngFile, renderApp } from '../test/helpers.jsx';

const goTo = async (user, name) => user.click(within(screen.getByRole('navigation', { name: 'Main' })).getByRole('link', { name }));

beforeEach(() => {
  resetApiMocks();
  authApi.me.mockImplementation(() => ok({ user: makeUser({ verificationStatus: 'verified' }) }));
  categoryApi.listActive.mockImplementation(() => ok({ categories: [{ id: 'c1', name: 'Electronics' }] }));
});

async function fillSomeFields(user) {
  await user.type(await screen.findByLabelText('Title'), 'Casio calculator');
  await user.type(screen.getByLabelText('Description'), 'Works perfectly, used for one semester.');
  await waitFor(() => expect(screen.getByRole('option', { name: 'Electronics' })).toBeInTheDocument());
  await user.selectOptions(screen.getByLabelText('Category'), 'c1');
  await user.click(screen.getByRole('radio', { name: /Good/ }));
  await user.type(screen.getByLabelText('Used for (number)'), '6');
  await user.upload(screen.getByTestId('photo-input'), pngFile('calc.png'));
  await user.click(await screen.findByRole('button', { name: 'Add as it is' }));
}

describe('"Post an item" keeps what was filled in', () => {
  it('leaving for another page and coming back shows the form as it was', async () => {
    const user = userEvent.setup();
    renderApp('/listings/new');
    await fillSomeFields(user);

    await goTo(user, 'Browse');
    await screen.findByRole('heading', { name: 'Browse items' });
    await goTo(user, 'Dashboard');
    await user.click((await screen.findAllByRole('link', { name: /Sell an item|Post an item/ }))[0]);

    expect(await screen.findByLabelText('Title')).toHaveValue('Casio calculator');
    expect(screen.getByLabelText('Description')).toHaveValue('Works perfectly, used for one semester.');
    expect(screen.getByLabelText('Category')).toHaveValue('c1');
    expect(screen.getByRole('radio', { name: /Good/ })).toBeChecked();
    expect(screen.getByAltText('Photo 1: calc.png')).toBeInTheDocument();
    expect(screen.getByText(/kept while you visit other pages/)).toBeInTheDocument();

    // "Start over" empties it
    await user.click(screen.getByRole('button', { name: 'Start over' }));
    expect(screen.getByLabelText('Title')).toHaveValue('');
    expect(screen.queryByAltText('Photo 1: calc.png')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Start over' })).not.toBeInTheDocument();
  });

  it('is forgotten after logging out, and after the item is posted', async () => {
    const user = userEvent.setup();
    const { unmount } = renderApp('/listings/new');
    await user.type(await screen.findByLabelText('Title'), 'Desk lamp');
    await user.click(screen.getByRole('button', { name: 'Account menu' }));
    await user.click(screen.getByRole('button', { name: 'Log out' }));
    await waitFor(() => expect(authApi.logout).toHaveBeenCalled());
    unmount();

    renderApp('/listings/new');
    expect(await screen.findByLabelText('Title')).toHaveValue('');
    await fillSomeFields(user);
    await user.clear(screen.getByLabelText('Price (৳ taka)'));
    await user.type(screen.getByLabelText('Price (৳ taka)'), '1200');
    listingApi.create.mockImplementation(() => ok({ listing: { id: 'l9' } }));
    listingApi.get.mockImplementation(() => new Promise(() => {}));
    await user.click(screen.getByRole('button', { name: 'Post item' }));
    await waitFor(() => expect(listingApi.create).toHaveBeenCalled());
    await screen.findByRole('status', { name: 'Loading item' }); // on the new item's page
    await goTo(user, 'Browse');
    await user.click((await screen.findAllByRole('link', { name: /Post an item/ }))[0]);
    expect(await screen.findByLabelText('Title')).toHaveValue('');
  });
});
