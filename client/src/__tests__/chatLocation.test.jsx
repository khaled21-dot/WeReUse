import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('../api', () => import('../test/apiMock.js'));
// the real maps need a browser layout: a pin picker that picks a fixed spot, and a map that lists its pins
vi.mock('../components/map/SpotPickerMap', () => ({
  default: ({ onPick }) => (
    <button type="button" onClick={() => onPick(23.876823, 90.320569)}>
      Pick test spot
    </button>
  ),
}));
vi.mock('../components/map/SpotsMap', () => ({ default: ({ spots }) => <p>{`map with ${spots.length} pin`}</p> }));

import { authApi, chatApi, e2eeApi, mapApi, ok, resetApiMocks } from '../test/apiMock.js';
import { makeUser, readyChat, renderApp } from '../test/helpers.jsx';
import { conversationKey, createIdentity, decryptText, encryptText } from '../crypto/e2ee';
import { clearKeys } from '../crypto/keyStore';
import { decodeLocation, encodeLocation } from '../utils/chatLocation';

beforeEach(async () => {
  resetApiMocks();
  await clearKeys();
});

const conversation = (mine, theirs) => ({
  id: 'c1',
  myRole: 'buyer',
  me: { id: 'u1', name: 'Rahim Uddin' },
  other: { id: 's1', name: 'Karim Seller', isVerified: true },
  listing: { id: 'l1', title: 'Desk lamp', image: null, status: 'available', price: 300, listingType: 'sell', deleted: false },
  agreedOffer: null,
  order: null,
  theirReadAt: null,
  keys: { mine: { keyId: mine.keyId, publicKey: mine.publicKey }, theirs: { keyId: theirs.keyId, publicKey: theirs.publicKey } },
});

describe('location in the chat', () => {
  it('only accepts real places in Bangladesh', () => {
    const text = encodeLocation({ lat: 23.8768231234, lng: 90.3205689876, accuracy: 6.4, note: 'Main gate' });
    expect(decodeLocation(text)).toEqual({ lat: 23.876823, lng: 90.320569, accuracy: 6, address: '', note: 'Main gate' });
    expect(decodeLocation('wereuse:location:{"lat":51.5,"lng":0}')).toBeNull();
    expect(decodeLocation('just a message')).toBeNull();
  });

  it('shares a location end-to-end encrypted, and shows a received one as a map card', async () => {
    authApi.me.mockImplementation(() => ok({ user: makeUser({ verificationStatus: 'verified' }) }));
    const mine = await readyChat('u1');
    const karim = await createIdentity('Other1pass');
    const karimKey = await conversationKey(karim.privateKey, mine.publicKey, 'c1');
    const fromKarim = await encryptText(karimKey, encodeLocation({ lat: 23.7561, lng: 90.3742, note: 'Dhanmondi 27 bus stop' }));

    chatApi.get.mockImplementation(() => ok({ conversation: conversation(mine, karim) }));
    chatApi.messages.mockImplementation(() =>
      ok({ messages: [{ id: 'm1', conversationId: 'c1', senderId: 's1', type: 'text', text: '', encrypted: { ...fromKarim, senderKeyId: karim.keyId, recipientKeyId: mine.keyId }, offer: null, createdAt: '2026-11-29T10:00:00.000Z' }], hasMore: false })
    );
    chatApi.markRead.mockImplementation(() => ok({}));
    e2eeApi.publicKeys.mockImplementation(() => ok({ keys: [{ keyId: karim.keyId, publicKey: karim.publicKey, userId: 's1', active: true }] }));
    mapApi.reverse.mockImplementation(() => ok({ place: { name: 'DIU', address: 'Daffodil Smart City, Ashulia', lat: 23.876823, lng: 90.320569 } }));
    chatApi.send.mockImplementation((id, body) =>
      ok({ message: { id: 'm2', conversationId: 'c1', senderId: 'u1', type: 'text', text: '', encrypted: body.encrypted, offer: null, createdAt: '2026-11-29T10:01:00.000Z' } })
    );

    const user = userEvent.setup();
    renderApp('/messages/c1');
    // Karim's location arrives as a card with directions
    expect(await screen.findByText('Dhanmondi 27 bus stop')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /Directions/ })[0]).toHaveAttribute('href', 'https://www.google.com/maps/dir/?api=1&destination=23.7561,90.3742');

    await user.click(screen.getByRole('button', { name: 'Share location' }));
    const dialog = await screen.findByRole('dialog', { name: 'Share a location' });
    await user.click(await within(dialog).findByRole('button', { name: 'Pick test spot' }));
    await user.type(within(dialog).getByLabelText(/Note/), 'I am at the main gate');
    await waitFor(() => expect(mapApi.reverse).toHaveBeenCalled());
    await user.click(within(dialog).getByRole('button', { name: 'Send location' }));

    await waitFor(() => expect(chatApi.send).toHaveBeenCalled());
    const body = chatApi.send.mock.calls[0][1];
    expect(JSON.stringify(body)).not.toContain('23.876823'); // the server never sees the place
    const plain = await decryptText(await conversationKey(karim.privateKey, mine.publicKey, 'c1'), body.encrypted);
    expect(decodeLocation(plain)).toMatchObject({ lat: 23.876823, lng: 90.320569, note: 'I am at the main gate' });
    expect(await screen.findByText('I am at the main gate')).toBeInTheDocument();
  });
});
