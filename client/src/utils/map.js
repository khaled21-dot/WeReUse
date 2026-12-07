// Shared map settings (Leaflet + OpenStreetMap), limited to Bangladesh.

// The country with a little margin: the map cannot be dragged far outside it
export const BD_BOUNDS = [
  [20.3, 87.9],
  [26.8, 92.8],
];
export const BD_CENTER = [23.685, 90.3563];
export const DHAKA = [23.8103, 90.4125];

export const TILE_URL = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
export const TILE_ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

export const insideBangladesh = (lat, lng) => lat >= BD_BOUNDS[0][0] && lat <= BD_BOUNDS[1][0] && lng >= BD_BOUNDS[0][1] && lng <= BD_BOUNDS[1][1];

export const hasSpot = (p) => p && p.lat != null && p.lng != null;

/** A link that opens the spot on openstreetmap.org (works on any phone) */
export const mapLinkFor = (p) => (hasSpot(p) ? `https://www.openstreetmap.org/?mlat=${p.lat}&mlon=${p.lng}#map=18/${p.lat}/${p.lng}` : '');

/** Directions from wherever the person is, in Google Maps (the app most students have) */
export const directionsLinkFor = (p) => (hasSpot(p) ? `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}` : '');

export const formatAccuracy = (m) => (m == null ? '' : m < 1000 ? `±${Math.round(m)} m` : `±${(m / 1000).toFixed(1)} km`);
export const formatDistance = (km) => (km == null ? '' : km < 1 ? `${Math.round(km * 1000)} m away` : `${km.toFixed(1)} km away`);
