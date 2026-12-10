import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('../api', () => import('../test/apiMock.js'));

import { authApi, categoryApi, chatApi, listingApi, ok, pickupApi, ratingApi, resetApiMocks } from '../test/apiMock.js';
import { makeUser, renderApp } from '../test/helpers.jsx';

const listing = {
  id: 'l1',
  title: 'Desk lamp',
  description: 'A bright LED desk lamp in good shape.',
  listingType: 'sell',
  price: 300,
  exchangeFor: '',
  condition: 'new',
  usedFor: null,
  images: ['a.jpg'],
  status: 'available',
  category: { id: 'c1', name: 'Home', isActive: true },
  seller: { id: 's1', name: 'Karim Seller', avatar: null, department: 'EEE', batch: '40', memberSince: '2026-01-01', isVerified: true, rating: 4.5, ratingCount: 2 },
  isMine: false,
  createdAt: '2026-11-01T10:00:00.000Z',
};

beforeEach(() => {
  resetApiMocks();
  authApi.me.mockImplementation(() => ok({ user: makeUser({ verificationStatus: 'verified' }) }));
  listingApi.get.mockImplementation(() => ok({ listing }));
});

describe('the item page', () => {
  it('shows the seller with their rating and reviews, and offers both a demo-wallet payment and a chat', async () => {
    ratingApi.forSeller.mockImplementation(() =>
      ok({
        summary: { average: 4.5, count: 2 },
        ratings: [{ id: 'r1', stars: 5, comment: 'Friendly and on time', buyer: { id: 'b1', name: 'Nadia', avatar: null }, createdAt: '2026-11-01T10:00:00.000Z' }],
      })
    );
    renderApp('/listings/l1');
    expect(await screen.findByText('Rated 4.5 out of 5 from 2 ratings')).toBeInTheDocument();
    expect(await screen.findByText('Friendly and on time')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Message seller' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Buy now/ })).toBeInTheDocument(); // pay directly, or negotiate in the chat first
  });

  it('"Message seller" opens the chat about the item', async () => {
    const user = userEvent.setup();
    chatApi.start.mockImplementation(() => ok({ conversation: { id: 'c1' } }));
    chatApi.get.mockImplementation(() => new Promise(() => {})); // the chat page itself is not under test here
    chatApi.messages.mockImplementation(() => new Promise(() => {}));
    renderApp('/listings/l1');
    await user.click(await screen.findByRole('button', { name: 'Message seller' }));
    await waitFor(() => expect(chatApi.start).toHaveBeenCalledWith('l1'));
  });
});

describe('editing an item', () => {
  it('the owner opens the edit form pre-filled, removes a photo and saves', async () => {
    const user = userEvent.setup();
    listingApi.get.mockImplementation(() => ok({ listing: { ...listing, isMine: true, images: ['a.jpg', 'b.jpg'] } }));
    categoryApi.listActive.mockImplementation(() => ok({ categories: [{ id: 'c1', name: 'Home' }] }));
    listingApi.update.mockImplementation(() => ok({ listing: { ...listing, id: 'l1', isMine: true } }));

    renderApp('/listings/l1');
    await user.click(await screen.findByRole('link', { name: 'Edit item' }));
    expect(await screen.findByRole('heading', { name: 'Edit your item' })).toBeInTheDocument();
    expect(screen.getByLabelText('Title')).toHaveValue('Desk lamp');
    expect(screen.getByLabelText('Price (৳ taka)')).toHaveValue('300');

    await user.clear(screen.getByLabelText('Price (৳ taka)'));
    await user.type(screen.getByLabelText('Price (৳ taka)'), '280');
    await user.click(screen.getByRole('button', { name: 'Remove current photo 2' }));
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => expect(listingApi.update).toHaveBeenCalled());
    const [id, form] = listingApi.update.mock.calls[0];
    expect(id).toBe('l1');
    expect(form.get('price')).toBe('280');
    expect(form.get('keepImages')).toBe(JSON.stringify(['a.jpg']));
  });
});

describe('pickup location', () => {
  const gate = { id: 'p1', label: 'Library gate', details: 'After 2pm', lat: 23.87, lng: 90.32, accuracy: null, address: '' };
  const canteen = { id: 'p2', label: 'Canteen', details: '', lat: null, lng: null, accuracy: null, address: '' };

  it('the item page shows where to collect the item', async () => {
    listingApi.get.mockImplementation(() => ok({ listing: { ...listing, pickupLocations: [gate] } }));
    renderApp('/listings/l1');
    expect(await screen.findByRole('heading', { name: 'Pickup location' })).toBeInTheDocument();
    expect(screen.getByText('Library gate')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open in map' })).toHaveAttribute('href', expect.stringContaining('mlat=23.87'));
  });

  it('the item form: all my spots are ticked; I untick one and it is sent with the item', async () => {
    const user = userEvent.setup();
    categoryApi.listActive.mockImplementation(() => ok({ categories: [{ id: 'c1', name: 'Home' }] }));
    pickupApi.list.mockImplementation(() => ok({ pickupLocations: [gate, canteen] }));
    listingApi.update.mockImplementation(() => ok({ listing: { ...listing, isMine: true } }));
    listingApi.get.mockImplementation(() => ok({ listing: { ...listing, isMine: true, pickupSpotIds: [] } }));

    renderApp('/listings/l1/edit');
    expect(await screen.findByRole('group', { name: 'Pickup location' })).toBeInTheDocument();
    const gateBox = await screen.findByRole('checkbox', { name: /Library gate/ });
    const canteenBox = screen.getByRole('checkbox', { name: /Canteen/ });
    expect(gateBox).toBeChecked();
    expect(canteenBox).toBeChecked();

    await user.click(canteenBox);
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(listingApi.update).toHaveBeenCalled());
    expect(listingApi.update.mock.calls[0][1].get('pickupSpots')).toBe(JSON.stringify(['p1']));
  });

  it('at least one spot must stay ticked; a new spot can be added from the form and is ticked', async () => {
    const user = userEvent.setup();
    categoryApi.listActive.mockImplementation(() => ok({ categories: [{ id: 'c1', name: 'Home' }] }));
    pickupApi.list.mockImplementation(() => ok({ pickupLocations: [gate] }));
    pickupApi.add.mockImplementation(() => ok({ pickupLocations: [gate, { ...canteen, id: 'p9' }] }));
    listingApi.get.mockImplementation(() => ok({ listing: { ...listing, isMine: true, pickupSpotIds: ['p1'] } }));
    listingApi.update.mockImplementation(() => ok({ listing: { ...listing, isMine: true } }));

    renderApp('/listings/l1/edit');
    await user.click(await screen.findByRole('checkbox', { name: /Library gate/ }));
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText('Choose at least one pickup location')).toBeInTheDocument();
    expect(listingApi.update).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Add a new pickup location' }));
    await user.type(screen.getByLabelText('Place'), 'Canteen{Enter}'); // Enter adds the place, it does not submit the item
    expect(pickupApi.add).toHaveBeenCalledWith({ label: 'Canteen', details: '' });
    expect(listingApi.update).not.toHaveBeenCalled();
    expect(await screen.findByRole('checkbox', { name: /Canteen/ })).toBeChecked();

    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(listingApi.update).toHaveBeenCalled());
    expect(listingApi.update.mock.calls[0][1].get('pickupSpots')).toBe(JSON.stringify(['p9']));
  });
});
