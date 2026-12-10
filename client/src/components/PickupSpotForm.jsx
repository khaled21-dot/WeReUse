import { useState } from 'react';
import { Loader2, Map as MapIcon, Plus } from 'lucide-react';
import { MapSpotField } from './map';
import { hasSpot } from '../utils/map';
import { pickupApi } from '../api';
import { parseApiError } from '../api/client';

/**
 * "Add a pickup location": a place name, optional details and an optional pin on the map. Saved to the
 * student's profile. Not a <form> of its own, so it can also sit inside the item form.
 *   onAdded(pickupLocations, added)  - the full new list, and the spot that was just added
 */
export default function PickupSpotForm({ onAdded, idPrefix = 'pickup', addLabel = 'Add' }) {
  const [label, setLabel] = useState('');
  const [details, setDetails] = useState('');
  const [spot, setSpot] = useState(null); // { lat, lng, accuracy, address } - the exact place on the map
  const [showMap, setShowMap] = useState(false);
  const [errors, setErrors] = useState({});
  const [adding, setAdding] = useState(false);

  const add = async () => {
    if (adding) return;
    const name = label.trim();
    if (name.length < 2) {
      setErrors({ label: 'Enter a place name (at least 2 characters)' });
      return;
    }
    setErrors({});
    setAdding(true);
    try {
      const res = await pickupApi.add({ label: name, details: details.trim(), ...(hasSpot(spot) ? spot : {}) });
      const list = res.data.data.pickupLocations;
      setLabel('');
      setDetails('');
      setSpot(null);
      setShowMap(false);
      onAdded(list, list[list.length - 1]);
    } catch (err) {
      const parsed = parseApiError(err);
      const f = parsed.fieldErrors;
      setErrors({ label: f.label, details: f.details, form: f.label || f.details ? '' : f.lat || f.lng || parsed.message });
    } finally {
      setAdding(false);
    }
  };

  // Enter adds the spot (and does not submit a surrounding form)
  const onEnter = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      add();
    }
  };

  return (
    <div>
      <div className="grid gap-3 sm:grid-cols-[1fr_1.4fr_auto] sm:items-start">
        <div className="sm:col-span-3">
          {showMap ? (
            <MapSpotField value={spot} onChange={setSpot} idPrefix={idPrefix} />
          ) : (
            <button type="button" onClick={() => setShowMap(true)} className="btn btn-secondary !py-1.5 text-sm">
              <MapIcon className="h-4 w-4" aria-hidden="true" />
              Pin the exact spot on the map (recommended)
            </button>
          )}
        </div>
        <div>
          <label htmlFor={`${idPrefix}-label`} className="label">
            Place
          </label>
          <input
            id={`${idPrefix}-label`}
            className="input"
            maxLength={60}
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            onKeyDown={onEnter}
            placeholder="e.g. Library main gate"
            aria-invalid={errors.label ? 'true' : 'false'}
            aria-describedby={errors.label ? `${idPrefix}-label-error` : undefined}
          />
          {errors.label && (
            <p id={`${idPrefix}-label-error`} className="mt-1 text-[13px] font-medium text-coral-600">
              {errors.label}
            </p>
          )}
        </div>
        <div>
          <label htmlFor={`${idPrefix}-details`} className="label">
            Details <span className="font-normal text-ink-faint">(optional)</span>
          </label>
          <input
            id={`${idPrefix}-details`}
            className="input"
            aria-invalid={errors.details ? 'true' : 'false'}
            maxLength={200}
            value={details}
            onChange={(e) => setDetails(e.target.value)}
            onKeyDown={onEnter}
            placeholder="e.g. Weekdays after 2 pm"
          />
          {errors.details && <p className="mt-1 text-[13px] font-medium text-coral-600">{errors.details}</p>}
        </div>
        <button type="button" onClick={add} disabled={adding} className="btn btn-secondary sm:mt-[1.85rem]">
          {adding ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Plus className="h-4 w-4" aria-hidden="true" />}
          {addLabel}
        </button>
      </div>
      {errors.form && (
        <p role="alert" className="mt-2 text-[13px] font-medium text-coral-600">
          {errors.form}
        </p>
      )}
    </div>
  );
}
