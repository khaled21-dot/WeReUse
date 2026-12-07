import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { Crosshair, Loader2, MapPin, Search, X } from 'lucide-react';
import { mapApi } from '../../api';
import { parseApiError } from '../../api/client';
import { formatAccuracy, hasSpot, insideBangladesh } from '../../utils/map';

// The map library (Leaflet) is only downloaded when a map is actually shown
const LazySpotPicker = lazy(() => import('./SpotPickerMap'));
const LazySpotsMap = lazy(() => import('./SpotsMap'));

const MapLoading = ({ height }) => (
  <div className="flex items-center justify-center rounded-xl border border-line bg-paper text-sm text-ink-soft" style={{ height }}>
    <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
    Loading map…
  </div>
);

export function SpotsMap(props) {
  return (
    <Suspense fallback={<MapLoading height={props.height || 380} />}>
      <LazySpotsMap {...props} />
    </Suspense>
  );
}

export function SpotPicker(props) {
  return (
    <Suspense fallback={<MapLoading height={props.height || 300} />}>
      <LazySpotPicker {...props} />
    </Suspense>
  );
}

/**
 * The phone's position, as accurately as it can tell. GPS gets better over the first seconds, so this
 * keeps listening and keeps the BEST reading, until it is within `goodEnough` metres or `maxWaitMs` passed.
 * Returns { locate, stop, busy, best, error }.
 */
export function useAccuratePosition({ goodEnough = 10, maxWaitMs = 20000 } = {}) {
  const [busy, setBusy] = useState(false);
  const [best, setBest] = useState(null);
  const [error, setError] = useState('');
  const watch = useRef(null);
  const timer = useRef(null);
  const onDone = useRef(null);

  const stop = useCallback(() => {
    if (watch.current != null && navigator.geolocation) navigator.geolocation.clearWatch(watch.current);
    watch.current = null;
    clearTimeout(timer.current);
    setBusy(false);
  }, []);

  useEffect(() => stop, [stop]);

  const locate = useCallback(
    (done) => {
      if (!navigator.geolocation) {
        setError('This browser cannot share your location. Search for the place or tap the map instead.');
        return;
      }
      stop();
      setError('');
      setBest(null);
      setBusy(true);
      onDone.current = done;
      let current = null;
      const finish = () => {
        stop();
        if (current && onDone.current) onDone.current(current);
      };
      watch.current = navigator.geolocation.watchPosition(
        (pos) => {
          const reading = { lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy };
          if (!insideBangladesh(reading.lat, reading.lng)) {
            stop();
            setError('Your location looks like it is outside Bangladesh. Search for the place or tap the map instead.');
            return;
          }
          if (!current || reading.accuracy <= current.accuracy) {
            current = reading;
            setBest(reading);
            if (onDone.current) onDone.current(reading, { final: false });
          }
          if (reading.accuracy <= goodEnough) finish();
        },
        (err) => {
          stop();
          setError(
            err.code === 1
              ? 'Location permission was denied. Allow it in your browser settings, or search for the place / tap the map.'
              : 'Could not get your location. Move near a window or outside, or search for the place instead.'
          );
        },
        { enableHighAccuracy: true, maximumAge: 0, timeout: maxWaitMs }
      );
      timer.current = setTimeout(finish, maxWaitMs);
    },
    [goodEnough, maxWaitMs, stop]
  );

  return { locate, stop, busy, best, error };
}

/** Search places in Bangladesh (through our server, which asks OpenStreetMap) */
export function PlaceSearch({ onPick, placeholder = 'Search a place in Bangladesh, e.g. "DIU main gate"', id = 'place-search' }) {
  const [q, setQ] = useState('');
  const [places, setPlaces] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const search = async (e) => {
    if (e) e.preventDefault();
    if (q.trim().length < 2) return setError('Type at least 2 letters');
    setBusy(true);
    setError('');
    try {
      const res = await mapApi.geocode(q.trim());
      setPlaces(res.data.data.places);
    } catch (err) {
      setError(parseApiError(err).message);
      setPlaces(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <div className="flex gap-2">
        <label htmlFor={id} className="sr-only">
          Search for a place
        </label>
        <input
          id={id}
          className="input flex-1"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') search(e); // works inside other forms too
          }}
          placeholder={placeholder}
          maxLength={120}
        />
        <button type="button" onClick={search} disabled={busy} className="btn btn-secondary shrink-0" aria-label="Search places">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Search className="h-4 w-4" aria-hidden="true" />}
        </button>
      </div>
      {error && <p className="mt-1 text-[13px] font-medium text-coral-600">{error}</p>}
      {places && (
        <ul className="mt-2 max-h-48 divide-y divide-line overflow-y-auto rounded-lg border border-line bg-surface" aria-label="Places found">
          {places.length === 0 && <li className="px-3 py-2 text-sm text-ink-faint">No places found. Try other words, or tap the map.</li>}
          {places.map((p) => (
            <li key={`${p.lat},${p.lng}`}>
              <button
                type="button"
                onClick={() => {
                  onPick(p);
                  setPlaces(null);
                }}
                className="block w-full px-3 py-2 text-left hover:bg-blue-50"
              >
                <span className="block text-sm font-semibold">{p.name || p.address.split(',')[0]}</span>
                <span className="block truncate text-xs text-ink-soft">{p.address}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * Choose an exact spot: search a place, use the phone's GPS, or tap / drag the pin on the map.
 * value / onChange: { lat, lng, accuracy, address } or null.
 */
export function MapSpotField({ value, onChange, height = 280, idPrefix = 'spot' }) {
  const { locate, stop, busy, best, error } = useAccuratePosition();
  const reverseFor = useRef('');

  // the address of the chosen spot (to show it, and to make the spot searchable by area name)
  const describe = useCallback(
    async (spot) => {
      const key = `${spot.lat.toFixed(5)},${spot.lng.toFixed(5)}`;
      reverseFor.current = key;
      try {
        const res = await mapApi.reverse(spot.lat, spot.lng);
        const place = res.data.data.place;
        if (reverseFor.current === key) onChange({ ...spot, address: place ? place.address.slice(0, 300) : '' });
      } catch {
        /* the address is optional */
      }
    },
    [onChange]
  );

  const pick = (lat, lng, accuracy = null) => {
    const spot = { lat, lng, accuracy, address: '' };
    onChange(spot);
    describe(spot);
  };

  return (
    <div className="space-y-2.5">
      <PlaceSearch id={`${idPrefix}-search`} onPick={(p) => pick(p.lat, p.lng)} />
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() =>
            busy
              ? stop()
              : locate((reading, meta) => {
                  if (meta && meta.final === false) onChange({ ...reading, address: '' });
                  else pick(reading.lat, reading.lng, reading.accuracy);
                })
          }
          className="btn btn-secondary !py-1.5 text-sm"
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Crosshair className="h-4 w-4" aria-hidden="true" />}
          {busy ? `Finding you… ${best ? formatAccuracy(best.accuracy) : ''} (tap to stop)` : 'Use my current location'}
        </button>
        {hasSpot(value) && (
          <button type="button" onClick={() => onChange(null)} className="btn btn-ghost !py-1.5 text-sm">
            <X className="h-4 w-4" aria-hidden="true" />
            Remove pin
          </button>
        )}
      </div>
      {error && <p className="text-[13px] font-medium text-coral-600">{error}</p>}
      <SpotPicker value={value} onPick={(lat, lng) => pick(lat, lng)} height={height} />
      <p className="text-[13px] text-ink-soft" aria-live="polite">
        {hasSpot(value) ? (
          <span className="inline-flex flex-wrap items-center gap-x-1.5">
            <MapPin className="h-3.5 w-3.5 text-coral-600" aria-hidden="true" />
            <span className="font-mono">
              {value.lat.toFixed(6)}, {value.lng.toFixed(6)}
            </span>
            {value.accuracy != null && <span>· GPS {formatAccuracy(value.accuracy)}</span>}
            {value.address && <span className="text-ink-faint">· {value.address}</span>}
          </span>
        ) : (
          'Tap the map, drag the pin, search, or use your location. Zoom in close for the exact spot (gate, stairs, shop).'
        )}
      </p>
    </div>
  );
}
