// Leaflet's styles and our map pins. Pins are inline SVG (divIcon), so they never depend on image
// files that the bundler would have to find.
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

const COLORS = { blue: '#0668A8', green: '#2D8035', coral: '#C0392B', gold: '#B8860B' };

export function pinIcon(color = 'blue', { selected = false } = {}) {
  const fill = COLORS[color] || color;
  const size = selected ? [36, 50] : [28, 40];
  const html = `<svg xmlns="http://www.w3.org/2000/svg" width="${size[0]}" height="${size[1]}" viewBox="0 0 28 40" aria-hidden="true">
    <path d="M14 0C6.3 0 0 6.2 0 13.9 0 24.3 14 40 14 40s14-15.7 14-26.1C28 6.2 21.7 0 14 0z" fill="${fill}" stroke="#fff" stroke-width="2"/>
    <circle cx="14" cy="14" r="5.2" fill="#fff"/></svg>`;
  return L.divIcon({ className: 'wereuse-pin', html, iconSize: size, iconAnchor: [size[0] / 2, size[1]], popupAnchor: [0, -size[1] + 6] });
}

/** A pulsing dot for "you are here" */
export const meIcon = L.divIcon({
  className: 'wereuse-me',
  html: '<span style="display:block;width:16px;height:16px;border-radius:50%;background:#0880CD;border:3px solid #fff;box-shadow:0 0 0 2px rgba(8,128,205,.35)"></span>',
  iconSize: [16, 16],
  iconAnchor: [8, 8],
});

export { L };
