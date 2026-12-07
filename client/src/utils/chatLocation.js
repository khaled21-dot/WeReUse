// A location shared in a chat. It travels as an ordinary (end-to-end encrypted) text message with this
// prefix, so only the two students can see where it is - the server just stores ciphertext.
import { insideBangladesh } from './map';

const PREFIX = 'wereuse:location:';

const round6 = (n) => Math.round(n * 1e6) / 1e6;

/** The text to encrypt for a location */
export function encodeLocation({ lat, lng, accuracy = null, address = '', note = '' }) {
  return (
    PREFIX +
    JSON.stringify({
      lat: round6(lat),
      lng: round6(lng),
      ...(accuracy != null ? { accuracy: Math.round(accuracy) } : {}),
      ...(address ? { address: String(address).slice(0, 200) } : {}),
      ...(note ? { note: String(note).slice(0, 120) } : {}),
    })
  );
}

/** { lat, lng, accuracy, address, note } when the text is a shared location, otherwise null */
export function decodeLocation(text) {
  if (typeof text !== 'string' || !text.startsWith(PREFIX)) return null;
  try {
    const v = JSON.parse(text.slice(PREFIX.length));
    const lat = Number(v.lat);
    const lng = Number(v.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || !insideBangladesh(lat, lng)) return null;
    return {
      lat,
      lng,
      accuracy: Number.isFinite(Number(v.accuracy)) ? Number(v.accuracy) : null,
      address: typeof v.address === 'string' ? v.address : '',
      note: typeof v.note === 'string' ? v.note : '',
    };
  } catch {
    return null;
  }
}

/** How a location shows up in the inbox */
export const LOCATION_PREVIEW = '📍 Shared a location';
