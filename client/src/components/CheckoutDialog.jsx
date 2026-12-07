import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ExternalLink, ImageOff, Loader2, Map as MapIcon, MapPin, ShieldCheck, Wallet, X } from 'lucide-react';
import { MapSpotField, SpotsMap } from './map';
import { directionsLinkFor, hasSpot } from '../utils/map';
import Alert from './Alert';
import Spinner from './Spinner';
import { orderApi } from '../api';
import { parseApiError } from '../api/client';
import { imageUrl } from '../utils/listings';
import { formatTaka } from '../utils/payments';

const REFRESH_CODES = ['PRICE_CHANGED', 'INSUFFICIENT_BALANCE'];
const CUSTOM = 'custom'; // "suggest another place" instead of one of the seller's spots

/**
 * The "confirm and pay" window, used by the Buy now button (item page) and the Pay button (chat).
 * The server decides the price: the item's price, or the price agreed in the buyer's chat.
 * onPaid(order, newBalance) runs after a successful payment.
 */
export default function CheckoutDialog({ listingId, conversationId, onClose, onPaid }) {
  const [data, setData] = useState(null);
  const [state, setState] = useState('loading'); // loading | ready | error
  const [problem, setProblem] = useState('');
  const [pickup, setPickup] = useState('');
  const [place, setPlace] = useState('');
  const [placeDetails, setPlaceDetails] = useState('');
  const [placeSpot, setPlaceSpot] = useState(null); // the suggested meeting place, pinned on the map
  const [placeMap, setPlaceMap] = useState(false);
  const [paying, setPaying] = useState(false);
  const [payError, setPayError] = useState('');
  const dialogRef = useRef(null);
  const closeRef = useRef(null);

  const load = useCallback(async () => {
    setState('loading');
    try {
      const res = await orderApi.checkout({ listingId, ...(conversationId ? { conversationId } : {}) });
      const checkout = res.data.data.checkout;
      setData(checkout);
      setPickup((current) => {
        if (current === CUSTOM || checkout.pickupLocations.some((p) => p.id === current)) return current;
        if (checkout.pickupLocations.length === 0) return CUSTOM; // the seller has no spots: the buyer suggests one
        return checkout.pickupLocations.length === 1 ? checkout.pickupLocations[0].id : '';
      });
      setState('ready');
    } catch (err) {
      setProblem(parseApiError(err).message);
      setState('error');
    }
  }, [listingId, conversationId]);

  useEffect(() => {
    load();
  }, [load]);

  // Escape closes; focus starts inside the window and the page behind does not scroll
  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e) => {
      if (e.key === 'Escape' && !paying) onClose();
    };
    document.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
    };
  }, [onClose, paying]);

  const pay = async () => {
    if (!pickup) {
      setPayError('Choose where you will pick the item up.');
      return;
    }
    if (pickup === CUSTOM && place.trim().length < 2) {
      setPayError('Enter a meeting place (at least 2 characters).');
      return;
    }
    setPaying(true);
    setPayError('');
    try {
      const res = await orderApi.create({
        listingId,
        ...(pickup === CUSTOM ? { customPickup: { label: place.trim(), details: placeDetails.trim(), ...(hasSpot(placeSpot) ? placeSpot : {}) } } : { pickupLocationId: pickup }),
        expectedAmount: data.amount,
        ...(conversationId ? { conversationId } : {}),
      });
      onPaid(res.data.data.order, res.data.data.balance);
    } catch (err) {
      const parsed = parseApiError(err);
      setPayError(parsed.fieldErrors.pickupLocationId || parsed.fieldErrors['customPickup.label'] || parsed.fieldErrors['customPickup.details'] || parsed.message);
      if (REFRESH_CODES.includes(parsed.code)) load();
      setPaying(false);
    }
  };

  const noPickup = data && data.pickupLocations.length === 0;
  const canPay = state === 'ready' && data.canAfford;

  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-scrim/40 p-0 sm:items-center sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && !paying && onClose()}>
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="checkout-title"
        className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-surface p-5 shadow-xl sm:rounded-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="checkout-title" className="text-xl font-bold">
              Confirm and pay
            </h2>
            <p className="mt-0.5 inline-flex items-center gap-1.5 text-[13px] text-ink-faint">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Demo payment - no real money is used.
            </p>
          </div>
          <button ref={closeRef} type="button" onClick={onClose} disabled={paying} className="rounded-lg p-1.5 text-ink-soft hover:bg-paper" aria-label="Close">
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {state === 'loading' && (
          <div className="flex justify-center py-10">
            <Spinner className="h-7 w-7 text-blue-600" label="Loading checkout" />
          </div>
        )}

        {state === 'error' && (
          <div className="mt-4 space-y-3">
            <Alert variant="error">{problem}</Alert>
            <button type="button" onClick={onClose} className="btn btn-secondary w-full">
              Close
            </button>
          </div>
        )}

        {state === 'ready' && (
          <div className="mt-4 space-y-4">
            {/* the item */}
            <div className="flex items-center gap-3 rounded-xl border border-line p-3">
              <span className="h-14 w-16 shrink-0 overflow-hidden rounded-lg bg-paper" aria-hidden="true">
                {data.listing.image ? (
                  <img src={imageUrl(data.listing.image)} alt="" className="h-full w-full object-cover" />
                ) : (
                  <span className="flex h-full items-center justify-center text-ink-faint">
                    <ImageOff className="h-5 w-5" />
                  </span>
                )}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{data.listing.title}</p>
                <p className="text-sm text-ink-soft">Sold by {data.seller.name}</p>
              </div>
            </div>

            {/* money */}
            <dl className="space-y-1.5 rounded-xl bg-paper p-3.5 text-[15px]">
              <div className="flex justify-between gap-3">
                <dt className="text-ink-soft">{data.negotiated ? 'Agreed price' : 'Price'}</dt>
                <dd className="font-bold">
                  {data.negotiated && data.listing.price !== data.amount && (
                    <span className="mr-2 text-sm font-normal text-ink-faint line-through">{formatTaka(data.listing.price)}</span>
                  )}
                  {formatTaka(data.amount)}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="inline-flex items-center gap-1.5 text-ink-soft">
                  <Wallet className="h-4 w-4" aria-hidden="true" />
                  Your wallet
                </dt>
                <dd className="font-semibold">{formatTaka(data.balance)}</dd>
              </div>
              <div className="flex justify-between gap-3 border-t border-line pt-1.5">
                <dt className="text-ink-soft">After paying</dt>
                <dd className={`font-semibold ${data.canAfford ? '' : 'text-coral-600'}`}>{formatTaka(data.balanceAfter)}</dd>
              </div>
            </dl>
            {data.negotiated && <p className="-mt-2 text-[13px] text-ink-faint">The price you agreed with the seller in the chat.</p>}

            {!data.canAfford && (
              <Alert variant="warning">
                Your demo balance is too low for this item. Ask an admin to add demo balance, then try again.{' '}
                <Link to="/wallet" className="font-semibold underline">
                  Open my wallet
                </Link>
              </Alert>
            )}

            {/* where to collect it */}
            <fieldset>
              <legend className="label inline-flex items-center gap-1.5">
                <MapPin className="h-4 w-4" aria-hidden="true" />
                Pickup location
              </legend>
              {noPickup && (
                <p className="mb-2 rounded-lg bg-blue-50 px-3 py-2 text-[13px] text-blue-800">
                  {data.seller.name} has not saved any pickup spots yet. Suggest a meeting place - you can confirm it with them in the chat.
                </p>
              )}
              {data.pickupLocations.some(hasSpot) && (
                <div className="mb-3">
                  <SpotsMap
                    height={220}
                    label={`${data.seller.name}'s pickup spots`}
                    spots={data.pickupLocations.filter(hasSpot)}
                    selectedId={pickup}
                    onSelect={(s) => setPickup(s.id)}
                    renderPopup={(s) => (
                      <span>
                        <strong>{s.label}</strong>
                        {s.details ? <><br />{s.details}</> : null}
                      </span>
                    )}
                  />
                  <p className="mt-1 text-xs text-ink-faint">Tap a pin to choose it.</p>
                </div>
              )}
              <div className="space-y-2">
                {data.pickupLocations.map((p) => (
                  <label
                    key={p.id}
                    className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 transition-colors ${
                      pickup === p.id ? 'border-blue-500 bg-blue-50' : 'border-line hover:border-blue-300'
                    }`}
                  >
                    <input type="radio" name="pickup" value={p.id} checked={pickup === p.id} onChange={() => setPickup(p.id)} className="mt-1 h-4 w-4 accent-blue-600" />
                    <span className="min-w-0">
                      <span className="block font-semibold">{p.label}</span>
                      {p.details && <span className="block break-words text-sm text-ink-soft">{p.details}</span>}
                      {hasSpot(p) && (
                        <a href={directionsLinkFor(p)} target="_blank" rel="noreferrer" className="mt-0.5 inline-flex items-center gap-1 text-[13px] font-semibold text-blue-700 hover:underline">
                          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                          Directions
                        </a>
                      )}
                    </span>
                  </label>
                ))}
                <div className={`rounded-lg border p-3 transition-colors ${pickup === CUSTOM ? 'border-blue-500 bg-blue-50' : 'border-line hover:border-blue-300'}`}>
                  <label className="flex cursor-pointer items-start gap-3">
                    <input type="radio" name="pickup" value={CUSTOM} checked={pickup === CUSTOM} onChange={() => setPickup(CUSTOM)} className="mt-1 h-4 w-4 accent-blue-600" />
                    <span>
                      <span className="block font-semibold">{noPickup ? 'Suggest a meeting place' : 'Somewhere else'}</span>
                      <span className="block text-sm text-ink-soft">Agree on it with the seller in the chat.</span>
                    </span>
                  </label>
                  {pickup === CUSTOM && (
                    <div className="mt-3 grid gap-2 pl-7 sm:grid-cols-2">
                      <div>
                        <label htmlFor="custom-place" className="sr-only">
                          Meeting place
                        </label>
                        <input id="custom-place" className="input" maxLength={60} value={place} onChange={(e) => setPlace(e.target.value)} placeholder="e.g. Library main gate" />
                      </div>
                      <div>
                        <label htmlFor="custom-place-details" className="sr-only">
                          When / details (optional)
                        </label>
                        <input id="custom-place-details" className="input" maxLength={200} value={placeDetails} onChange={(e) => setPlaceDetails(e.target.value)} placeholder="When? (optional)" />
                      </div>
                      <div className="sm:col-span-2">
                        {placeMap ? (
                          <MapSpotField value={placeSpot} onChange={setPlaceSpot} height={220} idPrefix="checkout" />
                        ) : (
                          <button type="button" onClick={() => setPlaceMap(true)} className="btn btn-ghost !px-2 !py-1 text-sm">
                            <MapIcon className="h-4 w-4" aria-hidden="true" />
                            Share the exact spot on the map
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </fieldset>

            {payError && (
              <p role="alert" className="text-[13px] font-medium text-coral-600">
                {payError}
              </p>
            )}

            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button type="button" onClick={onClose} disabled={paying} className="btn btn-secondary">
                Cancel
              </button>
              <button type="button" onClick={pay} disabled={!canPay || paying} className="btn btn-primary">
                {paying ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Wallet className="h-4 w-4" aria-hidden="true" />}
                Pay {formatTaka(data.amount)}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
