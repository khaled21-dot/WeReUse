import { Mail, MapPin, Phone } from 'lucide-react';
import { FacebookIcon, XIcon } from '../components/BrandIcons';

// The site info changed (an admin saved the About / Contact pages): the footer listens for this
export const SITE_UPDATED_EVENT = 'wereuse:site-updated';

/** Only http(s) links are ever used as a link target (the server stores them that way too). */
const safeUrl = (u) => (/^https:\/\//i.test(u || '') ? u : '');

/** The admins' contact details as clickable links: [{ key, label, href, text, Icon, external }] */
export function contactLinks(contact) {
  const c = contact || {};
  const links = [];
  if (c.email) links.push({ key: 'email', label: `Send an email to ${c.email}`, href: `mailto:${c.email}`, text: c.email, Icon: Mail });
  if (c.phone) links.push({ key: 'phone', label: `Call ${c.phone}`, href: `tel:${c.phone.replace(/[^+0-9]/g, '')}`, text: c.phone, Icon: Phone });
  if (safeUrl(c.facebook)) links.push({ key: 'facebook', label: 'WeReUse on Facebook', href: c.facebook, text: c.facebook.replace(/^https:\/\/(www\.)?/, ''), Icon: FacebookIcon, external: true });
  if (safeUrl(c.twitter)) links.push({ key: 'twitter', label: 'WeReUse on X (Twitter)', href: c.twitter, text: c.twitter.replace(/^https:\/\/(www\.)?/, ''), Icon: XIcon, external: true });
  if (c.address) {
    links.push({ key: 'address', label: `Find us on the map: ${c.address}`, href: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(c.address)}`, text: c.address, Icon: MapPin, external: true });
  }
  return links;
}
