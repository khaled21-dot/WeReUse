import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from './AuthContext';
import { e2eeApi } from '../api';
import { parseApiError } from '../api/client';
import { conversationKey, createIdentity, decryptText, encryptText, rewrap, unwrapPrivateKey } from '../crypto/e2ee';
import { loadKeys, saveKey } from '../crypto/keyStore';

/**
 * End-to-end encrypted chat for the logged-in account.
 *   status: idle (not logged in) | checking | locked (needs the password once on this device) | ready
 * The private keys never leave this browser unencrypted; see crypto/e2ee.js for how it works.
 */
const E2EEContext = createContext(null);

const problem = (code, message) => Object.assign(new Error(message), { code });

export function E2EEProvider({ children }) {
  const { user } = useAuth();
  const me = user && (user.role === 'student' || user.role === 'admin') ? user.marketplaceId || user.id : null;
  const [status, setStatus] = useState('idle');

  const meRef = useRef(me);
  const keysRef = useRef(new Map()); //     my unlocked private keys on this device: keyId -> CryptoKey
  const activeRef = useRef(null); //        my current key id (the one others encrypt to)
  const publicRef = useRef(new Map()); //   anyone's public keys: keyId -> Promise<base64>
  const convKeysRef = useRef(new Map()); // derived AES keys per (conversation, my key, their key)

  useEffect(() => {
    meRef.current = me;
    keysRef.current = new Map();
    activeRef.current = null;
    convKeysRef.current = new Map();
    if (!me) {
      setStatus('idle');
      return undefined;
    }
    let alive = true;
    (async () => {
      setStatus('checking');
      const local = await loadKeys(me);
      local.forEach((key, keyId) => keysRef.current.set(keyId, key));
      let activeId = null;
      try {
        const keys = (await e2eeApi.myKeys()).data.data.keys;
        keys.forEach((k) => publicRef.current.set(k.keyId, Promise.resolve(k.publicKey)));
        activeId = (keys.find((k) => k.active && !k.locked) || {}).keyId || null;
      } catch {
        activeId = [...keysRef.current.keys()][0] || null; // offline: use what this device has
      }
      if (!alive) return;
      if (!activeRef.current) activeRef.current = activeId; // an unlock during the check already set it
      setStatus(activeRef.current && keysRef.current.has(activeRef.current) ? 'ready' : 'locked');
    })();
    return () => {
      alive = false;
    };
  }, [me]);

  /**
   * Unlocks this account's chat keys with the password (and makes the first key pair if there is none).
   * Called right after logging in, or from the "unlock" box. userId: the marketplace id, when the user
   * state has not caught up yet (just logged in).
   */
  const unlock = useCallback(async (password, userId = meRef.current) => {
    if (!userId) return;
    const keys = (await e2eeApi.myKeys()).data.data.keys;
    let activeId = null;
    for (const k of keys.filter((x) => !x.locked)) {
      publicRef.current.set(k.keyId, Promise.resolve(k.publicKey));
      if (k.active) activeId = k.keyId;
      if (userId === meRef.current && keysRef.current.has(k.keyId)) continue;
      try {
        const privateKey = await unwrapPrivateKey(k.wrapped, password);
        await saveKey(userId, k.keyId, privateKey);
        if (userId === meRef.current) keysRef.current.set(k.keyId, privateKey);
      } catch (err) {
        if (k.active) throw problem('WRONG_PASSWORD', 'That password is not correct.');
        // an older key that cannot be unlocked: its messages stay unreadable, nothing else to do
      }
    }

    if (!activeId) {
      // first time (or after a password reset): a new key pair, published only with the right password
      const identity = await createIdentity(password);
      try {
        await e2eeApi.createKey({ password, keyId: identity.keyId, publicKey: identity.publicKey, wrapped: identity.wrapped });
      } catch (err) {
        const parsed = parseApiError(err);
        throw problem(parsed.code, parsed.fieldErrors.password || parsed.message);
      }
      await saveKey(userId, identity.keyId, identity.privateKey);
      publicRef.current.set(identity.keyId, Promise.resolve(identity.publicKey));
      if (userId === meRef.current) keysRef.current.set(identity.keyId, identity.privateKey);
      activeId = identity.keyId;
    }
    if (userId === meRef.current) {
      activeRef.current = activeId;
      setStatus('ready');
    }
  }, []);

  const publicKeyOf = useCallback((keyId) => {
    if (!publicRef.current.has(keyId)) {
      const p = e2eeApi.publicKeys([keyId]).then((res) => {
        const found = res.data.data.keys.find((k) => k.keyId === keyId);
        if (!found) throw problem('UNKNOWN_KEY', 'Unknown chat key.');
        return found.publicKey;
      });
      p.catch(() => publicRef.current.delete(keyId)); // try again next time
      publicRef.current.set(keyId, p);
    }
    return publicRef.current.get(keyId);
  }, []);

  const keyFor = useCallback(
    async (conversationId, myKeyId, theirKeyId, theirPublic) => {
      const cacheKey = `${conversationId}|${myKeyId}|${theirKeyId}`;
      if (!convKeysRef.current.has(cacheKey)) {
        const mine = keysRef.current.get(myKeyId);
        if (!mine) throw problem('KEY_NOT_ON_DEVICE', 'This message was encrypted for a key that is not unlocked on this device.');
        const p = (async () => conversationKey(mine, theirPublic || (await publicKeyOf(theirKeyId)), conversationId))();
        p.catch(() => convKeysRef.current.delete(cacheKey));
        convKeysRef.current.set(cacheKey, p);
      }
      return convKeysRef.current.get(cacheKey);
    },
    [publicKeyOf]
  );

  /** { ct, iv, senderKeyId, recipientKeyId } for the conversation (conv.keys.theirs = the other side's key). */
  const encrypt = useCallback(
    async (conv, text) => {
      const theirs = conv.keys && conv.keys.theirs;
      if (!theirs) throw problem('NO_RECIPIENT_KEY', `${conv.other.name} has not set up secure chat yet. They need to log in once.`);
      const myKeyId = activeRef.current;
      if (!myKeyId || !keysRef.current.has(myKeyId)) throw problem('LOCKED', 'Unlock your secure chat first.');
      const key = await keyFor(conv.id, myKeyId, theirs.keyId, theirs.publicKey);
      return { ...(await encryptText(key, text)), senderKeyId: myKeyId, recipientKeyId: theirs.keyId };
    },
    [keyFor]
  );

  /** The plain text of an encrypted message (throws when it cannot be read on this device). */
  const decrypt = useCallback(
    async (conversationId, message) => {
      const e = message.encrypted;
      const mine = message.senderId === meRef.current || message.mine === true;
      const myKeyId = mine ? e.senderKeyId : e.recipientKeyId;
      const theirKeyId = mine ? e.recipientKeyId : e.senderKeyId;
      const key = await keyFor(conversationId, myKeyId, theirKeyId);
      return decryptText(key, e);
    },
    [keyFor]
  );

  /** For "change password": every key re-locked with the new password ({ keyId, wrapped }[]). */
  const rewrapAll = useCallback(async (currentPassword, newPassword) => {
    if (!meRef.current) return undefined;
    const keys = (await e2eeApi.myKeys()).data.data.keys.filter((k) => !k.locked);
    const out = [];
    for (const k of keys) {
      try {
        out.push({ keyId: k.keyId, wrapped: await rewrap(k.wrapped, currentPassword, newPassword) });
      } catch {
        /* a key the current password cannot open is retired by the server */
      }
    }
    return out;
  }, []);

  const value = useMemo(
    () => ({ status, myId: me, unlock, encrypt, decrypt, rewrapAll, activeKeyId: () => activeRef.current }),
    [status, me, unlock, encrypt, decrypt, rewrapAll]
  );
  return <E2EEContext.Provider value={value}>{children}</E2EEContext.Provider>;
}

export function useE2EE() {
  const ctx = useContext(E2EEContext);
  if (!ctx) throw new Error('useE2EE must be used inside <E2EEProvider>');
  return ctx;
}

/**
 * Decrypts a list of messages (or inbox previews) as they arrive.
 * Returns { [ciphertext]: { text } | { error } } - look items up with plainOf(result, item).
 * conversationIdOf(item) says which conversation an item belongs to.
 */
export function useDecrypted(items, conversationIdOf) {
  const { status, decrypt } = useE2EE();
  const [plain, setPlain] = useState({});
  const pending = useRef(new Set());

  useEffect(() => {
    setPlain({});
    pending.current = new Set();
  }, [status]);

  useEffect(() => {
    if (status !== 'ready') return;
    items.forEach((item) => {
      const ct = item && item.encrypted && item.encrypted.ct;
      if (!ct || plain[ct] || pending.current.has(ct)) return;
      pending.current.add(ct);
      decrypt(conversationIdOf(item), item)
        .then((text) => setPlain((p) => ({ ...p, [ct]: { text } })))
        .catch((err) => setPlain((p) => ({ ...p, [ct]: { error: err.code || 'DECRYPT_FAILED' } })))
        .finally(() => pending.current.delete(ct));
    });
  }, [items, status, decrypt, conversationIdOf, plain]);

  return plain;
}

/** { text } | { error } | null (still working / locked) for one item */
export const plainOf = (plain, item) => (item && item.encrypted ? plain[item.encrypted.ct] || null : { text: item ? item.text : '' });
