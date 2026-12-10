import { useEffect, useState } from 'react';
import { ExternalLink, Loader2, MapPin, Trash2 } from 'lucide-react';
import PickupSpotForm from './PickupSpotForm';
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
  const [removing, setRemoving] = useState(null);

  useEffect(() => {
    pickupApi
      .list()
      .then((res) => setLocations(res.data.data.pickupLocations))
      .catch((err) => setLoadError(parseApiError(err).message));
  }, []);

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
        <div className="mt-4">
          <PickupSpotForm
            onAdded={(list) => {
              setLocations(list);
              toast.success('Pickup location added.');
            }}
          />
        </div>
      )}
    </section>
  );
}
