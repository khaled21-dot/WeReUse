import { useEffect, useState } from 'react';
import { Loader2, MapPin, X } from 'lucide-react';
import { MapSpotField } from '../map';
import { hasSpot } from '../../utils/map';

/** "Share location" in a chat: pick a spot (GPS, search or tap the map), add a short note, send it encrypted */
export default function ShareLocationDialog({ otherName, onSend, onClose }) {
  const [spot, setSpot] = useState(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && !busy && onClose();
    document.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
    };
  }, [busy, onClose]);

  const send = async () => {
    if (!hasSpot(spot)) return setError('Choose the place on the map first.');
    setBusy(true);
    setError('');
    try {
      await onSend({ ...spot, note: note.trim() });
      onClose();
    } catch (err) {
      setError(err.message || 'Could not send the location.');
      setBusy(false);
    }
    return undefined;
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-scrim/40 sm:items-center sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div role="dialog" aria-modal="true" aria-labelledby="share-location-title" className="max-h-[94vh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-surface p-5 shadow-xl sm:rounded-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="share-location-title" className="inline-flex items-center gap-2 text-xl font-bold">
              <MapPin className="h-5 w-5 text-coral-600" aria-hidden="true" />
              Share a location
            </h2>
            <p className="mt-0.5 text-[13px] text-ink-faint">Only {otherName} can see it - it is end-to-end encrypted like your messages.</p>
          </div>
          <button type="button" onClick={onClose} disabled={busy} className="rounded-lg p-1.5 text-ink-soft hover:bg-paper" aria-label="Close">
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-4">
          <MapSpotField value={spot} onChange={setSpot} height={260} idPrefix="chat-location" />
        </div>
        <div className="mt-3">
          <label htmlFor="chat-location-note" className="label">
            Note <span className="font-normal text-ink-faint">(optional)</span>
          </label>
          <input id="chat-location-note" className="input" maxLength={120} value={note} onChange={(e) => setNote(e.target.value)} placeholder='e.g. "I am at the library gate"' />
        </div>
        {error && (
          <p role="alert" className="mt-2 text-[13px] font-medium text-coral-600">
            {error}
          </p>
        )}
        <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" onClick={onClose} disabled={busy} className="btn btn-secondary">
            Cancel
          </button>
          <button type="button" onClick={send} disabled={busy || !hasSpot(spot)} className="btn btn-primary">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <MapPin className="h-4 w-4" aria-hidden="true" />}
            Send location
          </button>
        </div>
      </div>
    </div>
  );
}
