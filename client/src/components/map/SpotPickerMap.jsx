import { useEffect, useMemo, useRef } from 'react';
import { Circle, MapContainer, Marker, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import { pinIcon } from './leafletSetup';
import { BD_BOUNDS, DHAKA, TILE_ATTRIBUTION, TILE_URL, hasSpot, insideBangladesh } from '../../utils/map';

function ClickToPick({ onPick }) {
  useMapEvents({
    click(e) {
      if (insideBangladesh(e.latlng.lat, e.latlng.lng)) onPick(e.latlng.lat, e.latlng.lng);
    },
  });
  return null;
}

/** Moves the view when the spot is set from outside (search result, GPS) */
function FollowSpot({ value, zoom }) {
  const map = useMap();
  const last = useRef(null);
  useEffect(() => {
    if (!hasSpot(value)) return;
    const key = `${value.lat},${value.lng}`;
    if (last.current === key) return;
    last.current = key;
    const target = [value.lat, value.lng];
    if (!map.getBounds().pad(-0.2).contains(target) || map.getZoom() < 15) map.flyTo(target, Math.max(map.getZoom(), zoom), { duration: 0.6 });
  }, [map, value, zoom]);
  return null;
}

/**
 * The map for choosing ONE spot: click anywhere or drag the pin. Restricted to Bangladesh.
 * Loaded lazily (see ./index.jsx) so the map library is only downloaded when a map is shown.
 */
export default function SpotPickerMap({ value, onPick, height = 300, label = 'Map: click to place the pin' }) {
  const start = useMemo(() => (hasSpot(value) ? [value.lat, value.lng] : DHAKA), []); // eslint-disable-line react-hooks/exhaustive-deps
  const icon = useMemo(() => pinIcon('coral', { selected: true }), []);

  return (
    <div className="overflow-hidden rounded-xl border border-line" style={{ height }} role="application" aria-label={label}>
      <MapContainer
        center={start}
        zoom={hasSpot(value) ? 17 : 12}
        minZoom={6}
        maxZoom={19}
        maxBounds={BD_BOUNDS}
        maxBoundsViscosity={1}
        scrollWheelZoom
        style={{ height: '100%', width: '100%' }}
      >
        <TileLayer url={TILE_URL} attribution={TILE_ATTRIBUTION} maxZoom={19} />
        <ClickToPick onPick={onPick} />
        <FollowSpot value={value} zoom={17} />
        {hasSpot(value) && (
          <>
            {value.accuracy != null && value.accuracy > 0 && (
              <Circle center={[value.lat, value.lng]} radius={value.accuracy} pathOptions={{ color: '#0668A8', weight: 1, fillOpacity: 0.12 }} />
            )}
            <Marker
              position={[value.lat, value.lng]}
              icon={icon}
              draggable
              keyboard={false}
              eventHandlers={{
                dragend: (e) => {
                  const { lat, lng } = e.target.getLatLng();
                  if (insideBangladesh(lat, lng)) onPick(lat, lng);
                  else e.target.setLatLng([value.lat, value.lng]);
                },
              }}
            />
          </>
        )}
      </MapContainer>
    </div>
  );
}
