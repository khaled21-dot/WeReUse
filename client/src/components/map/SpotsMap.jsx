import { useEffect, useMemo } from 'react';
import { Circle, MapContainer, Marker, Popup, TileLayer, useMap } from 'react-leaflet';
import { L, meIcon, pinIcon } from './leafletSetup';
import { BD_BOUNDS, BD_CENTER, TILE_ATTRIBUTION, TILE_URL, hasSpot } from '../../utils/map';

/** Zooms to show every spot (and "me"), whenever the set of spots changes */
function FitToSpots({ spots, me, selectedId }) {
  const map = useMap();
  const key = spots.map((s) => s.id).join(',') + (me ? `|${me.lat},${me.lng}` : '');
  useEffect(() => {
    const points = spots.map((s) => [s.lat, s.lng]);
    if (me) points.push([me.lat, me.lng]);
    if (points.length === 0) return;
    if (points.length === 1) map.setView(points[0], 16);
    else map.fitBounds(L.latLngBounds(points), { padding: [40, 40], maxZoom: 17 });
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  // the selected spot (from the list) comes into view
  useEffect(() => {
    const s = spots.find((x) => x.id === selectedId);
    if (s) map.flyTo([s.lat, s.lng], Math.max(map.getZoom(), 16), { duration: 0.5 });
  }, [selectedId]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

/**
 * Several pickup spots on one map. renderPopup(spot) fills each pin's popup; onSelect(spot) runs when a
 * pin is clicked. `me` = the visitor's own position (optional). Loaded lazily (see ./index.jsx).
 */
export default function SpotsMap({ spots, selectedId, onSelect, renderPopup, me = null, height = 380, label = 'Map of pickup spots', still = false }) {
  const shown = useMemo(() => spots.filter(hasSpot), [spots]);
  const icons = useMemo(() => ({ normal: pinIcon('blue'), selected: pinIcon('coral', { selected: true }), admin: pinIcon('gold') }), []);

  return (
    <div className="overflow-hidden rounded-xl border border-line" style={{ height }} role="region" aria-label={label}>
      {/* still: a small map inside a chat message - it must not catch the page's scrolling or dragging */}
      <MapContainer
        center={BD_CENTER}
        zoom={7}
        minZoom={6}
        maxZoom={19}
        maxBounds={BD_BOUNDS}
        maxBoundsViscosity={1}
        scrollWheelZoom={!still}
        dragging={!still}
        touchZoom={!still}
        doubleClickZoom={!still}
        zoomControl={!still}
        keyboard={!still}
        style={{ height: '100%', width: '100%' }}
      >
        <TileLayer url={TILE_URL} attribution={TILE_ATTRIBUTION} maxZoom={19} />
        <FitToSpots spots={shown} me={me} selectedId={selectedId} />
        {me && (
          <>
            {me.accuracy ? <Circle center={[me.lat, me.lng]} radius={me.accuracy} pathOptions={{ color: '#0880CD', weight: 1, fillOpacity: 0.1 }} /> : null}
            <Marker position={[me.lat, me.lng]} icon={meIcon} keyboard={false} title="You are here" />
          </>
        )}
        {shown.map((s) => (
          <Marker
            key={s.id}
            position={[s.lat, s.lng]}
            icon={s.id === selectedId ? icons.selected : s.owner && s.owner.isAdmin ? icons.admin : icons.normal}
            title={s.label}
            eventHandlers={{ click: () => onSelect && onSelect(s) }}
          >
            {renderPopup && <Popup>{renderPopup(s)}</Popup>}
          </Marker>
        ))}
      </MapContainer>
    </div>
  );
}
