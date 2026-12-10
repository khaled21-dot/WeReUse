import { useState } from 'react';
import { Check, ExternalLink, MapPin, Plus } from 'lucide-react';
import PickupSpotForm from './PickupSpotForm';
import { hasSpot, mapLinkFor } from '../utils/map';
import { MAX_PICKUP_LOCATIONS } from '../utils/payments';

/**
 * "Pickup location" in the item form: tick the saved spots where buyers can collect this item, or add a
 * new spot (saved to the profile and ticked at once).
 *   spots     the student's saved pickup locations (null = still loading)
 *   selected  ids of the ticked spots
 */
export default function ListingPickupField({ spots, onSpotsChange, selected, onChange, error, loadError }) {
  const [adding, setAdding] = useState(false);
  const toggle = (id) => onChange(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
  const full = spots && spots.length >= MAX_PICKUP_LOCATIONS;
  const showAdder = spots && !full && (adding || spots.length === 0);

  return (
    <fieldset aria-describedby={error ? 'pickup-spots-error' : undefined}>
      <legend className="label inline-flex items-center gap-1.5">
        <MapPin className="h-4 w-4 text-blue-600" aria-hidden="true" />
        Pickup location
      </legend>
      <p className="-mt-0.5 mb-2.5 text-[13px] text-ink-faint">Where can buyers collect this item? They choose one of these when they pay.</p>

      {loadError && <p className="text-[13px] font-medium text-coral-600">{loadError}</p>}
      {spots === null && !loadError && <p className="text-sm text-ink-soft">Loading your pickup locations…</p>}

      {spots && spots.length > 0 && (
        <ul className="grid gap-2 sm:grid-cols-2">
          {spots.map((p) => {
            const on = selected.includes(p.id);
            return (
              <li key={p.id}>
                <label
                  className={`flex cursor-pointer items-start gap-2.5 rounded-lg border p-3 transition ${
                    on ? 'border-blue-500 bg-blue-50' : 'border-line hover:border-blue-300'
                  }`}
                >
                  <input type="checkbox" checked={on} onChange={() => toggle(p.id)} className="peer sr-only" />
                  <span
                    className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded border peer-focus-visible:ring-2 peer-focus-visible:ring-blue-500 ${
                      on ? 'border-blue-600 bg-blue-600 text-white' : 'border-line bg-surface'
                    }`}
                    aria-hidden="true"
                  >
                    {on && <Check className="h-3.5 w-3.5" />}
                  </span>
                  <span className="min-w-0">
                    <span className={`block font-semibold ${on ? 'text-blue-800' : ''}`}>{p.label}</span>
                    {p.details && <span className="block break-words text-[13px] text-ink-soft">{p.details}</span>}
                    {hasSpot(p) && (
                      <a
                        href={mapLinkFor(p)}
                        target="_blank"
                        rel="noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="mt-0.5 inline-flex items-center gap-1 text-[13px] font-semibold text-blue-700 hover:underline"
                      >
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                        View on map
                      </a>
                    )}
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
      )}

      {spots && spots.length === 0 && (
        <p className="mb-3 rounded-lg bg-amber-50 px-3 py-2.5 text-sm text-amber-800">
          You have no pickup locations yet. Add one below - otherwise buyers have to suggest a meeting place.
        </p>
      )}

      {error && (
        <p id="pickup-spots-error" className="mt-1.5 text-[13px] font-medium text-coral-600">
          {error}
        </p>
      )}

      {showAdder ? (
        <div className="mt-3 rounded-lg border border-dashed border-line p-3">
          <p className="mb-2 text-sm font-semibold">New pickup location</p>
          <PickupSpotForm
            idPrefix="listing-pickup"
            addLabel="Add place"
            onAdded={(list, added) => {
              onSpotsChange(list);
              if (added) onChange([...selected, added.id]);
              setAdding(false);
            }}
          />
          {spots.length > 0 && (
            <button type="button" onClick={() => setAdding(false)} className="mt-2 text-sm font-semibold text-ink-soft hover:underline">
              Cancel
            </button>
          )}
        </div>
      ) : (
        spots &&
        !full && (
          <button type="button" onClick={() => setAdding(true)} className="mt-2.5 inline-flex items-center gap-1 text-sm font-semibold text-blue-600 hover:underline">
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add a new pickup location
          </button>
        )
      )}
    </fieldset>
  );
}
