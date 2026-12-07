import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Crosshair, ExternalLink, Loader2, MapPin, Search, X } from 'lucide-react';
import Alert from '../components/Alert';
import Avatar from '../components/chat/Avatar';
import { SpotsMap, useAccuratePosition } from '../components/map';
import { mapApi } from '../api';
import { parseApiError } from '../api/client';
import { directionsLinkFor, formatAccuracy, formatDistance, mapLinkFor } from '../utils/map';

const RADII = [1, 3, 5, 10, 25, 50];

/** Every pickup spot students shared on the map: search by place / student name, or find the ones near you. */
export default function PickupMap() {
  const [q, setQ] = useState('');
  const [near, setNear] = useState(null); // { lat, lng, accuracy }
  const [radiusKm, setRadiusKm] = useState(5);
  const [spots, setSpots] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedId, setSelectedId] = useState(null);
  const { locate, stop, busy, best, error: gpsError } = useAccuratePosition({ goodEnough: 30, maxWaitMs: 12000 });
  const latest = useRef(0);
  const itemRefs = useRef({});

  const search = useCallback(async (query, around, radius) => {
    const id = ++latest.current;
    setLoading(true);
    try {
      const params = { ...(query ? { q: query } : {}), ...(around ? { lat: around.lat, lng: around.lng, radiusKm: radius } : {}) };
      const res = await mapApi.pickupSpots(params);
      if (id !== latest.current) return;
      setSpots(res.data.data.spots);
      setTotal(res.data.data.total);
      setError('');
    } catch (err) {
      if (id === latest.current) setError(parseApiError(err).message);
    } finally {
      if (id === latest.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    search('', null, radiusKm);
  }, [search]); // eslint-disable-line react-hooks/exhaustive-deps

  const submit = (e) => {
    e.preventDefault();
    search(q.trim(), near, radiusKm);
  };

  const findNearMe = () => {
    if (busy) return stop();
    return locate((reading, meta) => {
      if (meta && meta.final === false) return;
      setNear(reading);
      search(q.trim(), reading, radiusKm);
    });
  };

  const select = (spot) => {
    setSelectedId(spot.id);
    const el = itemRefs.current[spot.id];
    if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <header>
        <h1 className="inline-flex items-center gap-2.5 text-3xl font-bold sm:text-4xl">
          <MapPin className="h-8 w-8 text-coral-600" aria-hidden="true" />
          Pickup map
        </h1>
        <p className="mt-1 text-ink-soft">Places where students hand over their items. Search a place or a student, or find the spots near you.</p>
      </header>

      <form onSubmit={submit} className="mt-5 flex flex-col gap-2 rounded-xl border border-line bg-surface p-3 sm:flex-row sm:items-end" role="search">
        <div className="flex-1">
          <label htmlFor="map-q" className="label">
            Place or student
          </label>
          <input id="map-q" className="input" value={q} maxLength={80} onChange={(e) => setQ(e.target.value)} placeholder='e.g. "main gate", "Dhanmondi", "Rahim"' />
        </div>
        {near && (
          <div>
            <label htmlFor="map-radius" className="label">
              Within
            </label>
            <select
              id="map-radius"
              className="input"
              value={radiusKm}
              onChange={(e) => {
                const r = Number(e.target.value);
                setRadiusKm(r);
                search(q.trim(), near, r);
              }}
            >
              {RADII.map((r) => (
                <option key={r} value={r}>
                  {r} km
                </option>
              ))}
            </select>
          </div>
        )}
        <button type="submit" className="btn btn-primary">
          <Search className="h-4 w-4" aria-hidden="true" />
          Search
        </button>
        {near ? (
          <button
            type="button"
            onClick={() => {
              setNear(null);
              search(q.trim(), null, radiusKm);
            }}
            className="btn btn-secondary"
          >
            <X className="h-4 w-4" aria-hidden="true" />
            Anywhere
          </button>
        ) : (
          <button type="button" onClick={findNearMe} className="btn btn-secondary">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Crosshair className="h-4 w-4" aria-hidden="true" />}
            {busy ? `Locating… ${best ? formatAccuracy(best.accuracy) : ''}` : 'Near me'}
          </button>
        )}
      </form>
      {gpsError && (
        <Alert variant="warning" className="mt-3">
          {gpsError}
        </Alert>
      )}
      {error && (
        <Alert variant="error" className="mt-3">
          {error}
        </Alert>
      )}

      <div className="mt-5 grid gap-5 lg:grid-cols-[1fr_24rem]">
        <SpotsMap
          spots={spots}
          me={near}
          selectedId={selectedId}
          onSelect={select}
          height={520}
          renderPopup={(s) => (
            <span className="block min-w-[11rem]">
              <strong>{s.label}</strong>
              {s.details ? <span className="block">{s.details}</span> : null}
              <span className="block">by {s.owner.name}</span>
              <a href={directionsLinkFor(s)} target="_blank" rel="noreferrer">
                Directions
              </a>
            </span>
          )}
        />

        <section aria-labelledby="spots-title">
          <h2 id="spots-title" className="text-lg font-bold">
            {loading ? 'Searching…' : `${total} spot${total === 1 ? '' : 's'}${near ? ` within ${radiusKm} km` : ''}`}
          </h2>
          {!loading && spots.length === 0 && (
            <p className="mt-3 rounded-xl border border-dashed border-line bg-surface p-6 text-center text-ink-soft">
              No shared spots found. Add yours under <Link to="/orders" className="font-semibold text-blue-700 underline">Orders → My pickup locations</Link>.
            </p>
          )}
          <ul className={`mt-3 max-h-[480px] space-y-2 overflow-y-auto pr-1 ${loading ? 'opacity-60' : ''}`}>
            {spots.map((s) => (
              <li key={s.id} ref={(el) => (itemRefs.current[s.id] = el)}>
                <div className={`rounded-xl border bg-surface p-3 ${selectedId === s.id ? 'border-coral-600 ring-1 ring-coral-100' : 'border-line'}`}>
                  <button type="button" onClick={() => setSelectedId(s.id)} className="block w-full text-left">
                    <span className="flex items-start justify-between gap-2">
                      <span className="font-semibold">{s.label}</span>
                      {s.distanceKm != null && <span className="shrink-0 text-xs font-semibold text-blue-700">{formatDistance(s.distanceKm)}</span>}
                    </span>
                    {s.details && <span className="block text-sm text-ink-soft">{s.details}</span>}
                    {s.address && <span className="block truncate text-xs text-ink-faint">{s.address}</span>}
                  </button>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <Link to={`/users/${s.owner.id}`} className="inline-flex min-w-0 items-center gap-2 text-sm font-semibold hover:text-blue-700">
                      <Avatar name={s.owner.name} src={s.owner.avatar} size="sm" />
                      <span className="truncate">{s.owner.name}</span>
                    </Link>
                    {s.owner.isAdmin && <span className="rounded-full bg-gold-100 px-2 py-0.5 text-xs font-semibold text-gold-700">Admin</span>}
                    <span className="text-xs text-ink-faint">
                      {s.owner.activeListings} item{s.owner.activeListings === 1 ? '' : 's'} for sale
                    </span>
                  </div>
                  <div className="mt-2 flex gap-3 text-[13px] font-semibold">
                    <a href={directionsLinkFor(s)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-blue-700 hover:underline">
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      Directions
                    </a>
                    <a href={mapLinkFor(s)} target="_blank" rel="noreferrer" className="text-ink-soft hover:underline">
                      OpenStreetMap
                    </a>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
