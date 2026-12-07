import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('../api', () => import('../test/apiMock.js'));

import { authApi, categoryApi, listingApi, ok, orderApi, resetApiMocks } from '../test/apiMock.js';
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

const checkout = (over = {}) => ({
  listing: { id: 'l1', title: 'Desk lamp', image: 'a.jpg', price: 300 },
  seller: { id: 's1', name: 'Karim Seller' },
  amount: 300,
  negotiated: false,
  balance: 1000,
  balanceAfter: 700,
  canAfford: true,
  pickupLocations: [
    { id: 'p1', label: 'Library gate', details: 'After 2pm' },
    { id: 'p2', label: 'Cafeteria', details: '' },
  ],
  ...over,
});

beforeEach(() => {
  resetApiMocks();
  authApi.me.mockImplementation(() => ok({ user: makeUser({ verificationStatus: 'verified' }) }));
  listingApi.get.mockImplementation(() => ok({ listing }));
});

describe('Buy now', () => {
  it('shows the seller rating and pays with the chosen pickup location', async () => {
    const user = userEvent.setup();
    orderApi.checkout.mockImplementation(() => ok({ checkout: checkout() }));
    orderApi.create.mockImplementation(() =>
      ok({ order: { id: 'o1', amount: 300, pickupLocation: { label: 'Cafeteria', details: '' } }, balance: 700 })
    );
    orderApi.list.mockImplementation(() => ok({ orders: [] }));

    renderApp('/listings/l1');
    expect(await screen.findByText('Rated 4.5 out of 5 from 2 ratings')).toBeInTheDocument();

    await user.click(await screen.findByRole('button', { name: /Buy now/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Confirm and pay' });
    expect(orderApi.checkout).toHaveBeenCalledWith({ listingId: 'l1' });
    expect(await within(dialog).findByText('৳700')).toBeInTheDocument(); // balance after paying

    // no pickup chosen yet
    await user.click(within(dialog).getByRole('button', { name: 'Pay ৳300' }));
    expect(within(dialog).getByRole('alert')).toHaveTextContent('Choose where you will pick the item up.');
    expect(orderApi.create).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole('radio', { name: /Cafeteria/ }));
    await user.click(within(dialog).getByRole('button', { name: 'Pay ৳300' }));
    await waitFor(() => expect(orderApi.create).toHaveBeenCalledWith({ listingId: 'l1', pickupLocationId: 'p2', expectedAmount: 300 }));
    expect(await screen.findByRole('heading', { name: 'My orders' })).toBeInTheDocument();
  });

  it('cannot pay when the balance is too low', async () => {
    const user = userEvent.setup();
    orderApi.checkout.mockImplementation(() => ok({ checkout: checkout({ balance: 100, balanceAfter: -200, canAfford: false }) }));

    renderApp('/listings/l1');
    await user.click(await screen.findByRole('button', { name: /Buy now/ }));
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByText(/demo balance is too low/)).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Pay ৳300' })).toBeDisabled();
  });

  it('when the seller has no pickup spots, the buyer suggests a meeting place and can still pay', async () => {
    const user = userEvent.setup();
    orderApi.checkout.mockImplementation(() => ok({ checkout: checkout({ pickupLocations: [] }) }));
    orderApi.create.mockImplementation(() =>
      ok({ order: { id: 'o1', amount: 300, pickupLocation: { label: 'Main gate', details: '', suggestedByBuyer: true } }, balance: 700 })
    );
    orderApi.list.mockImplementation(() => ok({ orders: [] }));

    renderApp('/listings/l1');
    await user.click(await screen.findByRole('button', { name: /Buy now/ }));
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByText(/has not saved any pickup spots yet/)).toBeInTheDocument();
    expect(within(dialog).getByRole('radio', { name: /Suggest a meeting place/ })).toBeChecked();

    const pay = within(dialog).getByRole('button', { name: 'Pay ৳300' });
    expect(pay).toBeEnabled();
    await user.click(pay);
    expect(within(dialog).getByRole('alert')).toHaveTextContent('Enter a meeting place');

    await user.type(within(dialog).getByLabelText('Meeting place'), 'Main gate');
    await user.type(within(dialog).getByLabelText(/When/), 'Tomorrow 3pm');
    await user.click(pay);
    await waitFor(() =>
      expect(orderApi.create).toHaveBeenCalledWith({ listingId: 'l1', customPickup: { label: 'Main gate', details: 'Tomorrow 3pm' }, expectedAmount: 300 })
    );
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

describe('rating the seller', () => {
  it('a buyer rates a purchase from the orders page', async () => {
    const user = userEvent.setup();
    const order = {
      id: 'o1',
      myRole: 'buyer',
      amount: 300,
      source: 'direct',
      negotiated: false,
      conversationId: null,
      pickupLocation: { label: 'Library gate', details: '' },
      listing: { id: 'l1', title: 'Desk lamp', image: null, deleted: false },
      buyer: { id: 'u1', name: 'Rahim Uddin', avatar: null },
      seller: { id: 's1', name: 'Karim Seller', avatar: null },
      status: 'completed',
      rated: false,
      rating: null,
      createdAt: '2026-11-20T10:00:00.000Z',
    };
    orderApi.list.mockImplementation(() => ok({ orders: [order] }));
    orderApi.rate.mockImplementation(() => Promise.resolve({ data: { success: true, message: 'Thanks for rating the seller!', data: { rating: { stars: 4, comment: 'Nice' } } } }));

    renderApp('/orders');
    const form = await screen.findByRole('form', { name: 'Rate Karim Seller' });
    await user.click(within(form).getByRole('button', { name: 'Submit rating' }));
    expect(within(form).getByRole('alert')).toHaveTextContent('Choose 1 to 5 stars');

    await user.click(within(form).getByRole('radio', { name: '4 stars' }));
    await user.type(within(form).getByLabelText('Comment'), 'Nice');
    await user.click(within(form).getByRole('button', { name: 'Submit rating' }));
    await waitFor(() => expect(orderApi.rate).toHaveBeenCalledWith('o1', { stars: 4, comment: 'Nice' }));
    expect(await screen.findByText('“Nice”')).toBeInTheDocument();
  });
});
