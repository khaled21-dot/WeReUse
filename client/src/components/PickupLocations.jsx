import { useEffect, useState } from 'react';
import { ExternalLink, Loader2, Map as MapIcon, MapPin, Plus, Trash2 } from 'lucide-react';
import { MapSpotField } from './map';
import { formatAccuracy, hasSpot, mapLinkFor } from '../utils/map';
import Alert from './Alert';
import { useToast } from '../context/ToastContext';
import { pickupApi } from '../api';
import { parseApiError } from '../api/client';
import { MAX_PICKUP_LOCATIONS } from '../utils/payments';

/** A seller's pickup spots: buyers choose one of them when they pay. */
export default function PickupLocations() {
  const toast = useToast();
  const [locations, setLocations] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [label, setLabel] = useState('');
  const [details, setDetails] = useState('');
  const [spot, setSpot] = useState(null); // { lat, lng, accuracy, address } - the exact place on the map
  const [showMap, setShowMap] = useState(false);
  const [errors, setErrors] = useState({});
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState(null);

  useEffect(() => {
    pickupApi
      .list()
      .then((res) => setLocations(res.data.data.pickupLocations))
      .catch((err) => setLoadError(parseApiError(err).message));
  }, []);

  const add = async (e) => {
    e.preventDefault();
    const name = label.trim();
    if (name.length < 2) return setErrors({ label: 'Enter a place name (at least 2 characters)' });
    setErrors({});
    setAdding(true);
    try {
      const res = await pickupApi.add({ label: name, details: details.trim(), ...(hasSpot(spot) ? spot : {}) });
      setLocations(res.data.data.pickupLocations);
      setLabel('');
      setDetails('');
      setSpot(null);
      setShowMap(false);
      toast.success('Pickup location added.');
    } catch (err) {
      const parsed = parseApiError(err);
      const f = parsed.fieldErrors;
      setErrors({ label: f.label, details: f.details, form: f.label || f.details ? '' : f.lat || f.lng || parsed.message });
    } finally {
      setAdding(false);
    }
    return undefined;
  };

  const remove = async (id) => {
    setRemoving(id);
    try {
      const res = await pickupApi.remove(id);
      setLocations(res.data.data.pickupLocations);
    } catch (err) {
      toast.error(parseApiError(err).message);
    } finally {
      setRemoving(null);
    }
  };

  const full = locations && locations.length >= MAX_PICKUP_LOCATIONS;

  return (
    <section className="rounded-xl border border-line bg-surface p-5" aria-labelledby="pickup-title">
      <h2 id="pickup-title" className="inline-flex items-center gap-2 text-lg font-bold">
        <MapPin className="h-5 w-5 text-blue-600" aria-hidden="true" />
        My pickup locations
      </h2>
      <p className="mt-1 text-sm text-ink-soft">
        Where buyers can collect your items. They choose one of these when they pay (up to {MAX_PICKUP_LOCATIONS}).
      </p>

      {loadError && (
        <Alert variant="error" className="mt-3">
          {loadError}
        </Alert>
      )}

      {locations && locations.length > 0 && (
        <ul className="mt-4 space-y-2">
          {locations.map((p) => (
            <li key={p.id} className="flex items-start gap-3 rounded-lg border border-line p-3">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-ink-faint" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{p.label}</p>
                {p.details && <p className="break-words text-sm text-ink-soft">{p.details}</p>}
                {hasSpot(p) ? (
                  <a href={mapLinkFor(p)} target="_blank" rel="noreferrer" className="mt-0.5 inline-flex items-center gap-1 text-[13px] font-semibold text-blue-700 hover:underline">
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    Pinned on the map{p.accuracy != null ? ` (${formatAccuracy(p.accuracy)})` : ''}
                  </a>
                ) : (
                  <p className="text-[13px] text-ink-faint">No map pin</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => remove(p.id)}
                disabled={removing === p.id}
                className="btn btn-ghost !p-2 !text-coral-600"
                aria-label={`Remove ${p.label}`}
              >
                {removing === p.id ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Trash2 className="h-4 w-4" aria-hidden="true" />}
              </button>
            </li>
          ))}
        </ul>
      )}
      {locations && locations.length === 0 && (
        <p className="mt-4 rounded-lg bg-amber-50 px-3 py-2.5 text-sm text-amber-800">
          Add at least one pickup location - buyers cannot pay for your items until you do.
        </p>
      )}

      {locations && !full && (
        <form onSubmit={add} noValidate className="mt-4 grid gap-3 sm:grid-cols-[1fr_1.4fr_auto] sm:items-start">
          <div className="sm:col-span-3">
            {showMap ? (
              <MapSpotField value={spot} onChange={setSpot} idPrefix="pickup" />
            ) : (
              <button type="button" onClick={() => setShowMap(true)} className="btn btn-secondary !py-1.5 text-sm">
                <MapIcon className="h-4 w-4" aria-hidden="true" />
                Pin the exact spot on the map (recommended)
              </button>
            )}
          </div>
          <div>
            <label htmlFor="pickup-label" className="label">
              Place
            </label>
            <input
              id="pickup-label"
              className="input"
              maxLength={60}
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="e.g. Library main gate"
              aria-invalid={errors.label ? 'true' : 'false'}
              aria-describedby={errors.label ? 'pickup-label-error' : undefined}
            />
            {errors.label && (
              <p id="pickup-label-error" className="mt-1 text-[13px] font-medium text-coral-600">
                {errors.label}
              </p>
            )}
          </div>
          <div>
            <label htmlFor="pickup-details" className="label">
              Details <span className="font-normal text-ink-faint">(optional)</span>
            </label>
            <input
              id="pickup-details"
              className="input"
              aria-invalid={errors.details ? 'true' : 'false'}
              maxLength={200}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              placeholder="e.g. Weekdays after 2 pm"
            />
            {errors.details && <p className="mt-1 text-[13px] font-medium text-coral-600">{errors.details}</p>}
          </div>
          <button type="submit" disabled={adding} className="btn btn-secondary sm:mt-[1.85rem]">
            {adding ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Plus className="h-4 w-4" aria-hidden="true" />}
            Add
          </button>
        </form>
      )}
      {errors.form && (
        <p role="alert" className="mt-2 text-[13px] font-medium text-coral-600">
          {errors.form}
        </p>
      )}
    </section>
  );
}
