/**
 * End-to-end encryption for the chat, using only the browser's built-in Web Crypto API.
 *
 *  - Every student has an ECDH P-256 key pair, made in their browser.
 *  - Two students' keys agree on a shared secret (ECDH). HKDF-SHA-256 turns it into an AES-256-GCM key,
 *    bound to the conversation id, so each conversation has its own key.
 *  - Messages are encrypted with that key (fresh random 12-byte IV each time). The server only stores
 *    the ciphertext and cannot read it.
 *  - So the student can read their chats on any device, the PRIVATE key is uploaded "wrapped": encrypted
 *    with a key derived from their password (PBKDF2-SHA-256, 310 000 rounds, random salt). The password
 *    is needed to unwrap it, and the server never stores the password itself.
 */

export const PBKDF2_ITERATIONS = 310000;
const CURVE = { name: 'ECDH', namedCurve: 'P-256' };
const HKDF_INFO = new TextEncoder().encode('wereuse-chat-v1');

const subtle = () => {
  const s = globalThis.crypto && globalThis.crypto.subtle;
  if (!s) throw new Error('This browser cannot encrypt messages. Please use an up-to-date browser over https.');
  return s;
};

// ---------- base64 <-> bytes ----------
export function toBase64(buffer) {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
export function fromBase64(b64) {
  const s = atob(b64);
  const bytes = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i += 1) bytes[i] = s.charCodeAt(i);
  return bytes;
}
const randomBytes = (n) => globalThis.crypto.getRandomValues(new Uint8Array(n));

export const newKeyId = () =>
  globalThis.crypto.randomUUID
    ? globalThis.crypto.randomUUID()
    : (() => {
        const b = randomBytes(16);
        b[6] = (b[6] & 0x0f) | 0x40;
        b[8] = (b[8] & 0x3f) | 0x80;
        const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
        return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
      })();

// ---------- password -> wrapping key ----------
async function passwordKey(password, salt, iterations) {
  const base = await subtle().importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  return subtle().deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

async function wrapBytes(pkcs8, password) {
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const key = await passwordKey(password, salt, PBKDF2_ITERATIONS);
  const ct = await subtle().encrypt({ name: 'AES-GCM', iv }, key, pkcs8);
  return { ct: toBase64(ct), iv: toBase64(iv), salt: toBase64(salt), iterations: PBKDF2_ITERATIONS };
}

async function unwrapBytes(wrapped, password) {
  const key = await passwordKey(password, fromBase64(wrapped.salt), wrapped.iterations);
  try {
    return await subtle().decrypt({ name: 'AES-GCM', iv: fromBase64(wrapped.iv) }, key, fromBase64(wrapped.ct));
  } catch {
    throw Object.assign(new Error('Wrong password for this chat key.'), { code: 'WRONG_PASSWORD' });
  }
}

/** Private keys are kept NON-extractable in the browser: even this page's own code cannot export them. */
const importPrivate = (pkcs8) => subtle().importKey('pkcs8', pkcs8, CURVE, false, ['deriveBits']);

/** A new key pair: { keyId, publicKey (base64 SPKI), wrapped (for the server), privateKey (CryptoKey) } */
export async function createIdentity(password) {
  const pair = await subtle().generateKey(CURVE, true, ['deriveBits']);
  const [spki, pkcs8] = await Promise.all([subtle().exportKey('spki', pair.publicKey), subtle().exportKey('pkcs8', pair.privateKey)]);
  return {
    keyId: newKeyId(),
    publicKey: toBase64(spki),
    wrapped: await wrapBytes(pkcs8, password),
    privateKey: await importPrivate(pkcs8),
  };
}

/** The private key from its wrapped form (throws { code: 'WRONG_PASSWORD' } for a wrong password). */
export async function unwrapPrivateKey(wrapped, password) {
  return importPrivate(await unwrapBytes(wrapped, password));
}

/** Re-locks a wrapped private key with a new password (for "change password"). */
export async function rewrap(wrapped, oldPassword, newPassword) {
  return wrapBytes(await unwrapBytes(wrapped, oldPassword), newPassword);
}

// ---------- conversation keys ----------
const publicCache = new Map();
export async function importPublicKey(b64) {
  if (!publicCache.has(b64)) publicCache.set(b64, subtle().importKey('spki', fromBase64(b64), CURVE, false, []));
  return publicCache.get(b64);
}

/** The AES-GCM key two students share for one conversation (both sides derive the same key). */
export async function conversationKey(myPrivateKey, theirPublicB64, conversationId) {
  const theirs = await importPublicKey(theirPublicB64);
  const secret = await subtle().deriveBits({ name: 'ECDH', public: theirs }, myPrivateKey, 256);
  const hkdf = await subtle().importKey('raw', secret, 'HKDF', false, ['deriveKey']);
  return subtle().deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: new TextEncoder().encode(`conversation:${conversationId}`), info: HKDF_INFO },
    hkdf,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function encryptText(key, text) {
  const iv = randomBytes(12);
  const ct = await subtle().encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(text));
  return { ct: toBase64(ct), iv: toBase64(iv) };
}

export async function decryptText(key, { ct, iv }) {
  const plain = await subtle().decrypt({ name: 'AES-GCM', iv: fromBase64(iv) }, key, fromBase64(ct));
  return new TextDecoder().decode(plain);
}
