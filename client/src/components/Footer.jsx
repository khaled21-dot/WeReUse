import { Link } from 'react-router-dom';
import { LogoMark, Wordmark } from './Logo';

/** A quiet footer on every page */
export default function Footer() {
  return (
    <footer className="mt-16 border-t border-line bg-surface">
      <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-8 text-sm text-ink-soft sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div className="flex items-center gap-2.5">
          <LogoMark size={28} />
          <div>
            <Wordmark className="text-base" />
            <p className="text-[13px] text-ink-faint">The campus marketplace for DIU students.</p>
          </div>
        </div>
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
    </footer>
  );
}
