import { ExternalLink, MapPin, Navigation } from 'lucide-react';
import { SpotsMap } from '../map';
import { directionsLinkFor, formatAccuracy, mapLinkFor } from '../../utils/map';
import { clock } from '../../utils/chat';

/** A location shared in the chat: a small map with the pin, the address, and links to navigate there */
export default function LocationMessage({ location, mine, createdAt, id }) {
  return (
    <div className={`w-[17rem] max-w-full overflow-hidden rounded-2xl border ${mine ? 'rounded-br-md border-blue-200 bg-blue-50' : 'rounded-bl-md border-line bg-surface'}`}>
      <SpotsMap spots={[{ id: `loc-${id}`, lat: location.lat, lng: location.lng, label: location.note || 'Shared location' }]} height={140} still label="Shared location on the map" />
      <div className="px-3 py-2">
        <p className="inline-flex items-center gap-1.5 text-sm font-semibold">
          <MapPin className="h-4 w-4 text-coral-600" aria-hidden="true" />
          {location.note || (mine ? 'You shared a location' : 'Shared location')}
        </p>
        {location.address && <p className="mt-0.5 line-clamp-2 text-[13px] text-ink-soft">{location.address}</p>}
        {location.accuracy != null && <p className="text-xs text-ink-faint">GPS accuracy {formatAccuracy(location.accuracy)}</p>}
        <div className="mt-2 flex gap-3 text-[13px] font-semibold">
          <a href={directionsLinkFor(location)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-blue-700 hover:underline">
            <Navigation className="h-3.5 w-3.5" aria-hidden="true" />
            Directions
          </a>
          <a href={mapLinkFor(location)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-ink-soft hover:underline">
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            Open map
          </a>
        </div>
        <p className="mt-1 text-right text-[11px] text-ink-faint">{clock(createdAt)}</p>
      </div>
    </div>
  );
}
