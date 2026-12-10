import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { LogoMark, Wordmark } from './Logo';
import { siteApi } from '../api';
import { SITE_UPDATED_EVENT, contactLinks } from '../utils/contactLinks';

/** The contact details the admins entered (Contact page), as clickable icons */
function ContactIcons() {
  const [contact, setContact] = useState(null);
  useEffect(() => {
    let alive = true;
    Promise.resolve(siteApi.get())
      .then((res) => alive && res && setContact(res.data.data.contact))
      .catch(() => {}); // the footer works without them
    const onUpdate = (e) => e.detail && setContact(e.detail.contact);
    window.addEventListener(SITE_UPDATED_EVENT, onUpdate);
    return () => {
      alive = false;
      window.removeEventListener(SITE_UPDATED_EVENT, onUpdate);
    };
  }, []);

  const links = contactLinks(contact);
  if (!links.length) return null;
  return (
    <ul className="flex flex-wrap items-center gap-1.5" aria-label="Contact WeReUse">
      {links.map(({ key, label, href, Icon, external }) => (
        <li key={key}>
          <a
            href={href}
            aria-label={label}
            title={label}
            {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
            className="flex h-9 w-9 items-center justify-center rounded-full border border-line text-ink-soft transition hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
          </a>
        </li>
      ))}
    </ul>
  );
}

/** A quiet footer on every page */
export default function Footer() {
  return (
    <footer className="mt-16 border-t border-line bg-surface">
      <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 pt-8 pb-24 text-sm text-ink-soft sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div className="flex items-center gap-2.5">
          <LogoMark size={28} />
          <div>
            <Wordmark className="text-base" />
            <p className="text-[13px] text-ink-faint">The campus marketplace for students.</p>
          </div>
        </div>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-6">
          <ContactIcons />
          <nav className="flex gap-4" aria-label="Footer">
            <Link to="/about" className="hover:text-ink">
              About
            </Link>
            <Link to="/contact" className="hover:text-ink">
              Contact
            </Link>
            <Link to="/support" className="hover:text-ink">
              Help
            </Link>
          </nav>
        </div>
      </div>
    </footer>
  );
}
