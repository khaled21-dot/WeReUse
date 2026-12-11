import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('../api', () => import('../test/apiMock.js'));

import { aiApi, authApi, categoryApi, chatApi, listingApi, ok, resetApiMocks } from '../test/apiMock.js';
import { makeUser, renderApp, readyChat } from '../test/helpers.jsx';

const listing = {
  id: 'l1',
  title: 'Casio fx-991ES calculator',
  description: 'Works perfectly, original Casio.',
  listingType: 'sell',
  price: 2500,
  exchangeFor: '',
  condition: 'good',
  usedFor: { value: 6, unit: 'months' },
  images: ['a.jpg'],
  status: 'available',
  category: { id: 'c1', name: 'Electronics', isActive: true },
  seller: { id: 's1', name: 'Karim Seller', avatar: null, department: '', batch: '', memberSince: '2026-01-01', isVerified: true, rating: 0, ratingCount: 0 },
  isMine: false,
  createdAt: '2026-11-01T10:00:00.000Z',
};

const estimate = {
  assistant: 'WeReUse AI Assistant',
  low: 800,
  typical: 1000,
  high: 1250,
  confidence: 'high',
  category: 'Electronics',
  similarItems: 8,
  factors: [{ label: 'Good condition, used 6 months', effect: -38 }],
  comparables: [{ title: 'Casio fx-991ES calculator original', price: 1050, condition: 'good', usedMonths: 8, source: 'training_example' }],
  unrecognised: [],
  summary: 'Items like this usually sell for ৳800 - ৳1,250 on campus.',
  price: 2500,
  verdict: 'high',
  advice: '৳2,500 is above the usual range (৳800 - ৳1,250). Try offering about ৳1,250.',
  suggestedOffer: 1250,
};

beforeEach(() => {
  resetApiMocks();
  authApi.me.mockImplementation(() => ok({ user: makeUser({ verificationStatus: 'verified' }) }));
  listingApi.get.mockImplementation(() => ok({ listing }));
});

describe('WeReUse AI Assistant for buyers', () => {
  it('shows the fair range and a verdict, and turns the suggestion into a ready offer in the chat', async () => {
    const user = userEvent.setup();
    aiApi.checkListing.mockImplementation(() => ok({ estimate }));
    chatApi.start.mockImplementation(() => ok({ conversation: { id: 'c9' } }));
    chatApi.get.mockImplementation(() =>
      ok({
        conversation: {
          id: 'c9',
          myRole: 'buyer',
          me: { id: 'u1', name: 'Rahim Uddin' },
          other: { id: 's1', name: 'Karim Seller', isVerified: true },
          listing: { id: 'l1', title: listing.title, image: 'a.jpg', status: 'available', price: 2500, listingType: 'sell', deleted: false },
          agreedOffer: null,
          order: null,
          theirReadAt: null,
        },
      })
    );
    chatApi.messages.mockImplementation(() => ok({ messages: [], hasMore: false }));
    chatApi.markRead.mockImplementation(() => ok({}));
    await readyChat('u1'); // secure chat unlocked on this device

    renderApp('/listings/l1');
    const card = (await screen.findByRole('heading', { name: /WeReUse AI Assistant price check/ })).closest('section');
    expect(within(card).getByText('Above the usual price')).toBeInTheDocument();
    expect(within(card).getByText('৳800 - ৳1,250')).toBeInTheDocument();
    expect(aiApi.checkListing).toHaveBeenCalledWith('l1');

    await user.click(within(card).getByRole('button', { name: 'Why this price?' }));
    expect(within(card).getByText('Good condition, used 6 months (compared with new)')).toBeInTheDocument();
    expect(within(card).getByText('Casio fx-991ES calculator original')).toBeInTheDocument();

    await user.click(within(card).getByRole('button', { name: 'Offer ৳1,250' }));
    await waitFor(() => expect(chatApi.start).toHaveBeenCalledWith('l1'));
    const form = await screen.findByRole('form', { name: 'Make an offer' });
    expect(within(form).getByLabelText(/Your offer/)).toHaveValue('1250');
    expect(within(form).getByText(/WeReUse AI Assistant suggested ৳1,250/)).toBeInTheDocument();
  });

  it('stays out of the way when the item is not for sale', async () => {
    listingApi.get.mockImplementation(() => ok({ listing: { ...listing, listingType: 'exchange', price: null } }));
    renderApp('/listings/l1');
    await screen.findByRole('heading', { level: 1, name: listing.title });
    expect(aiApi.checkListing).not.toHaveBeenCalled();
  });
});

describe('WeReUse AI Assistant for sellers', () => {
  it('suggests a price while posting, and fills it in', async () => {
    const user = userEvent.setup();
    categoryApi.listActive.mockImplementation(() => ok({ categories: [{ id: 'c1', name: 'Electronics' }] }));
    aiApi.estimate.mockImplementation(() => ok({ estimate: { ...estimate, price: undefined, verdict: undefined } }));

    renderApp('/listings/new');
    await user.click(await screen.findByRole('button', { name: 'Ask WeReUse AI Assistant for a fair price' }));
    expect(screen.getByText(/Write the title first/)).toBeInTheDocument();

    await user.type(screen.getByLabelText('Title'), 'Casio fx-991ES calculator');
    await user.selectOptions(screen.getByLabelText('Category'), 'c1');
    await user.click(screen.getByRole('radio', { name: 'Good' }));
    await user.type(screen.getByLabelText('Used for (number)'), '6');
    await user.click(screen.getByRole('button', { name: 'Ask WeReUse AI Assistant for a fair price' }));

    await waitFor(() =>
      expect(aiApi.estimate).toHaveBeenCalledWith({ title: 'Casio fx-991ES calculator', category: 'c1', condition: 'good', usedValue: 6, usedUnit: 'months' })
    );
    await user.click(await screen.findByRole('button', { name: 'Use ৳1,000' }));
    expect(screen.getByLabelText('Price (৳ taka)')).toHaveValue('1000');
  });
});
