import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('../api', () => import('../test/apiMock.js'));
// Leaflet needs a real browser layout; the map itself is replaced by a list of its pins here
vi.mock('../components/map/SpotsMap', () => ({
  default: ({ spots, onSelect }) => (
    <ul aria-label="Map pins">
      {spots.map((s) => (
        <li key={s.id}>
          <button type="button" onClick={() => onSelect && onSelect(s)}>
            Pin {s.label}
          </button>
        </li>
      ))}
    </ul>
  ),
}));

import { authApi, chatApi, e2eeApi, fail, mapApi, ok, resetApiMocks } from '../test/apiMock.js';
import { makeAdmin, makeUser, readyChat, renderApp } from '../test/helpers.jsx';
import { conversationKey, createIdentity, decryptText, encryptText, rewrap, unwrapPrivateKey } from '../crypto/e2ee';
import { clearKeys } from '../crypto/keyStore';

beforeEach(async () => {
  resetApiMocks();
  await clearKeys();
});

describe('end-to-end encryption (Web Crypto)', () => {
  it('two students derive the same conversation key; nobody else can read the message', async () => {
    const [rahim, karim, eve] = await Promise.all([createIdentity('Passw0rdOK'), createIdentity('Other1pass'), createIdentity('Eve1pass!')]);

    const rahimKey = await conversationKey(rahim.privateKey, karim.publicKey, 'c1');
    const sealed = await encryptText(rahimKey, 'Meet at the library gate at 3pm? ৳450 is fine.');
    expect(sealed.ct).not.toContain('library');

    const karimKey = await conversationKey(karim.privateKey, rahim.publicKey, 'c1');
    expect(await decryptText(karimKey, sealed)).toBe('Meet at the library gate at 3pm? ৳450 is fine.');

    // another student, or the same pair in a different conversation, cannot decrypt it
    const eveKey = await conversationKey(eve.privateKey, rahim.publicKey, 'c1');
    await expect(decryptText(eveKey, sealed)).rejects.toBeTruthy();
    const otherChat = await conversationKey(karim.privateKey, rahim.publicKey, 'c2');
    await expect(decryptText(otherChat, sealed)).rejects.toBeTruthy();
    // and tampering is detected (AES-GCM)
    const bytes = atob(sealed.ct).split('');
    bytes[0] = String.fromCharCode(bytes[0].charCodeAt(0) ^ 1);
    await expect(decryptText(karimKey, { ...sealed, ct: btoa(bytes.join('')) })).rejects.toBeTruthy();
  });

  it('the private key is only usable with the password; a password change re-locks it', async () => {
    const me = await createIdentity('Passw0rdOK');
    await expect(unwrapPrivateKey(me.wrapped, 'WrongPass1')).rejects.toMatchObject({ code: 'WRONG_PASSWORD' });
    const again = await unwrapPrivateKey(me.wrapped, 'Passw0rdOK');
    expect(again.extractable).toBe(false); // the browser can use it, but nobody can read it out

    const moved = await rewrap(me.wrapped, 'Passw0rdOK', 'NewPassw0rd');
    await expect(unwrapPrivateKey(moved, 'Passw0rdOK')).rejects.toMatchObject({ code: 'WRONG_PASSWORD' });
    const peer = await createIdentity('x1234567');
    const k1 = await conversationKey(await unwrapPrivateKey(moved, 'NewPassw0rd'), peer.publicKey, 'c1');
    const k2 = await conversationKey(peer.privateKey, me.publicKey, 'c1');
    expect(await decryptText(k2, await encryptText(k1, 'same key pair'))).toBe('same key pair');
  });
});

describe('encrypted chat page', () => {
  const conversation = (mine, theirs) => ({
    id: 'c1',
    myRole: 'buyer',
    me: { id: 'u1', name: 'Rahim Uddin' },
    other: { id: 's1', name: 'Karim Seller', isVerified: true },
    listing: { id: 'l1', title: 'Desk lamp', image: null, status: 'available', price: 300, listingType: 'sell', deleted: false },
    agreedOffer: null,
    order: null,
    theirReadAt: null,
    keys: { mine: mine && { keyId: mine.keyId, publicKey: mine.publicKey }, theirs: theirs && { keyId: theirs.keyId, publicKey: theirs.publicKey } },
  });

  it('decrypts incoming messages in the browser and sends only ciphertext', async () => {
    authApi.me.mockImplementation(() => ok({ user: makeUser({ verificationStatus: 'verified' }) }));
    const mine = await readyChat('u1');
    const karim = await createIdentity('Other1pass');
    const fromKarim = await encryptText(await conversationKey(karim.privateKey, mine.publicKey, 'c1'), 'Yes, still available!');

    chatApi.get.mockImplementation(() => ok({ conversation: conversation(mine, karim) }));
    chatApi.messages.mockImplementation(() =>
      ok({
        messages: [
          { id: 'm1', conversationId: 'c1', senderId: 's1', type: 'text', text: '', encrypted: { ...fromKarim, senderKeyId: karim.keyId, recipientKeyId: mine.keyId }, offer: null, createdAt: '2026-11-20T10:00:00.000Z' },
        ],
        hasMore: false,
      })
    );
    chatApi.markRead.mockImplementation(() => ok({}));
    e2eeApi.publicKeys.mockImplementation(() => ok({ keys: [{ keyId: karim.keyId, publicKey: karim.publicKey, userId: 's1', active: true }] }));
    chatApi.send.mockImplementation((id, body) =>
      ok({ message: { id: 'm2', conversationId: 'c1', senderId: 'u1', type: 'text', text: '', encrypted: body.encrypted, offer: null, createdAt: '2026-11-20T10:01:00.000Z' } })
    );

    const user = userEvent.setup();
    renderApp('/messages/c1');
    expect(await screen.findByText('Yes, still available!')).toBeInTheDocument();
    expect(screen.getByText('End-to-end encrypted')).toBeInTheDocument();

    await user.type(screen.getByLabelText('Message'), 'Great, I will take it');
    await user.click(screen.getByRole('button', { name: 'Send message' }));

    await waitFor(() => expect(chatApi.send).toHaveBeenCalled());
    const body = chatApi.send.mock.calls[0][1];
    expect(body.text).toBeUndefined();
    expect(JSON.stringify(body)).not.toContain('Great, I will take it');
    expect(body.encrypted).toMatchObject({ senderKeyId: mine.keyId, recipientKeyId: karim.keyId });
    // Karim (with HIS key) can read what was sent
    const karimKey = await conversationKey(karim.privateKey, mine.publicKey, 'c1');
    expect(await decryptText(karimKey, body.encrypted)).toBe('Great, I will take it');
    // and my own copy shows up decrypted
    expect(await screen.findByText('Great, I will take it')).toBeInTheDocument();
  });

  it('asks for the password on a new device, then sets up a key pair', async () => {
    authApi.me.mockImplementation(() => ok({ user: makeUser({ verificationStatus: 'verified' }) }));
    chatApi.get.mockImplementation(() => ok({ conversation: conversation(null, null) }));
    chatApi.messages.mockImplementation(() => ok({ messages: [], hasMore: false }));
    chatApi.markRead.mockImplementation(() => ok({}));
    e2eeApi.createKey.mockImplementation(() => ok({}));

    const user = userEvent.setup();
    renderApp('/messages/c1');
    const box = await screen.findByRole('form', { name: 'Unlock secure chat' });
    expect(screen.queryByLabelText('Message')).not.toBeInTheDocument();

    await user.type(within(box).getByLabelText('Password'), 'Passw0rdOK');
    await user.click(within(box).getByRole('button', { name: 'Unlock' }));

    await waitFor(() => expect(e2eeApi.createKey).toHaveBeenCalled());
    const sent = e2eeApi.createKey.mock.calls[0][0];
    expect(sent.password).toBe('Passw0rdOK'); // the server checks it before publishing the key
    expect(sent.publicKey).toBeTruthy();
    expect(JSON.stringify(sent.wrapped)).not.toContain('Passw0rdOK');
    await expect(unwrapPrivateKey(sent.wrapped, 'Passw0rdOK')).resolves.toBeTruthy();
    // the other student has no key yet: say so instead of sending something unreadable
    expect(await screen.findByText(/has not opened secure chat yet/)).toBeInTheDocument();
    expect(screen.getByLabelText('Message')).toBeDisabled();
  });

  it('a wrong password does not unlock the key', async () => {
    authApi.me.mockImplementation(() => ok({ user: makeUser({ verificationStatus: 'verified' }) }));
    const real = await createIdentity('Passw0rdOK');
    e2eeApi.myKeys.mockImplementation(() => ok({ keys: [{ keyId: real.keyId, publicKey: real.publicKey, wrapped: real.wrapped, active: true, locked: false }] }));
    chatApi.get.mockImplementation(() => ok({ conversation: conversation(real, null) }));
    chatApi.messages.mockImplementation(() => ok({ messages: [], hasMore: false }));
    chatApi.markRead.mockImplementation(() => ok({}));

    const user = userEvent.setup();
    renderApp('/messages/c1');
    const box = await screen.findByRole('form', { name: 'Unlock secure chat' });
    await user.type(within(box).getByLabelText('Password'), 'NotMyPass1');
    await user.click(within(box).getByRole('button', { name: 'Unlock' }));
    expect(await within(box).findByText('That password is not correct.')).toBeInTheDocument();
    expect(e2eeApi.createKey).not.toHaveBeenCalled();
  });
});

describe('forgot password', () => {
  it('sends a code, then sets the new password with it', async () => {
    authApi.forgotPassword.mockImplementation(() =>
      Promise.resolve({ data: { success: true, message: 'If an account uses ra***@example.com, we sent it a 6-digit code.', data: { resendAfterSeconds: 60 } } })
    );
    authApi.resetPassword.mockImplementation(() => Promise.resolve({ data: { success: true, message: 'Your password was reset. Log in with your new password.' } }));
    const user = userEvent.setup();
    renderApp('/login');

    await user.click(await screen.findByRole('link', { name: 'Forgot password?' }));
    await user.type(await screen.findByLabelText('Email address'), 'rahim@example.com');
    await user.click(screen.getByRole('button', { name: 'Send reset code' }));
    expect(authApi.forgotPassword).toHaveBeenCalledWith('rahim@example.com');

    expect(await screen.findByText(/we sent it a 6-digit code/)).toBeInTheDocument();
    await user.type(screen.getByLabelText('6-digit code'), '123456');
    await user.type(screen.getByLabelText('New password'), 'Brand9NewPass');
    await user.type(screen.getByLabelText('Confirm new password'), 'Brand9NewPass');
    await user.click(screen.getByRole('button', { name: 'Reset password' }));

    await waitFor(() =>
      expect(authApi.resetPassword).toHaveBeenCalledWith({ email: 'rahim@example.com', code: '123456', newPassword: 'Brand9NewPass', confirmPassword: 'Brand9NewPass' })
    );
    expect(await screen.findByRole('heading', { name: 'Welcome back' })).toBeInTheDocument(); // back on the login page
  });

  it('shows a wrong code next to the code field', async () => {
    authApi.forgotPassword.mockImplementation(() => Promise.resolve({ data: { success: true, message: 'Code sent.', data: { resendAfterSeconds: 60 } } }));
    authApi.resetPassword.mockImplementation(() => fail(400, { message: 'Wrong', errors: { code: 'That code is not correct. 4 attempts left.' } }));
    const user = userEvent.setup();
    renderApp('/forgot-password');
    await user.type(await screen.findByLabelText('Email address'), 'rahim@example.com');
    await user.click(screen.getByRole('button', { name: 'Send reset code' }));
    await user.type(await screen.findByLabelText('6-digit code'), '000000');
    await user.type(screen.getByLabelText('New password'), 'Brand9NewPass');
    await user.type(screen.getByLabelText('Confirm new password'), 'Brand9NewPass');
    await user.click(screen.getByRole('button', { name: 'Reset password' }));
    expect(await screen.findByText('That code is not correct. 4 attempts left.')).toBeInTheDocument();
  });
});

describe('pickup map', () => {
  const spot = (over) => ({
    id: 'p1',
    label: 'DIU main gate',
    details: 'Next to the guard room',
    address: 'Ashulia, Dhaka',
    lat: 23.876823,
    lng: 90.320569,
    accuracy: 6.4,
    distanceKm: null,
    owner: { id: 's1', name: 'Karim Seller', avatar: null, department: 'CSE', isAdmin: false, activeListings: 3 },
    ...over,
  });

  it('lists the shared spots and searches them; admins can use it too', async () => {
    authApi.me.mockImplementation(() => ok({ user: makeAdmin({ marketplaceId: 'staff1' }) }));
    mapApi.pickupSpots.mockImplementation((params) =>
      ok(params && params.q ? { spots: [spot()], total: 1 } : { spots: [spot(), spot({ id: 'p2', label: 'Dhanmondi 27 bus stop', owner: { ...spot().owner, id: 's2', name: 'Admin Shop', isAdmin: true, activeListings: 1 } })], total: 2 })
    );
    const user = userEvent.setup();
    renderApp('/map');

    expect(await screen.findByRole('heading', { name: '2 spots' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Pin Dhanmondi 27 bus stop' })).toBeInTheDocument();
    expect(screen.getByText('3 items for sale')).toBeInTheDocument();
    const directions = screen.getAllByRole('link', { name: 'Directions' })[0];
    expect(directions).toHaveAttribute('href', 'https://www.google.com/maps/dir/?api=1&destination=23.876823,90.320569');

    await user.type(screen.getByLabelText('Place or student'), 'main gate');
    await user.click(screen.getByRole('button', { name: 'Search' }));
    expect(mapApi.pickupSpots).toHaveBeenLastCalledWith({ q: 'main gate' });
    expect(await screen.findByRole('heading', { name: '1 spot' })).toBeInTheDocument();
  });

  it('finds the spots near you, using the best GPS reading', async () => {
    authApi.me.mockImplementation(() => ok({ user: makeUser({ verificationStatus: 'verified' }) }));
    mapApi.pickupSpots.mockImplementation(() => ok({ spots: [spot({ distanceKm: 0.35 })], total: 1 }));
    const watchPosition = vi.fn((success) => {
      success({ coords: { latitude: 23.8765, longitude: 90.3201, accuracy: 80 } });
      success({ coords: { latitude: 23.87681, longitude: 90.32055, accuracy: 8 } }); // better: within 30 m -> done
      return 7;
    });
    Object.defineProperty(navigator, 'geolocation', { value: { watchPosition, clearWatch: vi.fn() }, configurable: true });

    const user = userEvent.setup();
    renderApp('/map');
    await screen.findByRole('heading', { name: '1 spot' });
    await user.click(screen.getByRole('button', { name: /Near me/ }));

    await waitFor(() => expect(mapApi.pickupSpots).toHaveBeenLastCalledWith({ lat: 23.87681, lng: 90.32055, radiusKm: 5 }));
    expect(watchPosition.mock.calls[0][2]).toMatchObject({ enableHighAccuracy: true, maximumAge: 0 });
    expect(await screen.findByText('350 m away')).toBeInTheDocument();
  });
});
