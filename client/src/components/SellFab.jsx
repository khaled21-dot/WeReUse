import { Link, useLocation } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

// Pages where a floating button would cover something (the message box at the bottom of a chat), or
// that already are the item form.
export const HIDDEN_ON = [/^\/listings\/new\/?$/, /^\/listings\/[^/]+\/edit\/?$/, /^\/messages\/[^/]+/, /^\/support\/chat/, /^\/admin\/support/, /^\/admin\/messages/];

/** Is the "+" shown for this user on this page? (The assistant button sits above it when it is.) */
export const sellFabShown = (user, pathname) =>
  Boolean(user && (user.role === 'admin' || user.verificationStatus === 'verified')) &&
  !user.mustChangePassword &&
  !HIDDEN_ON.some((re) => re.test(pathname));

/** The round "+" in the bottom-right corner: post an item from any page (for people who may sell). */
export default function SellFab() {
  const { user } = useAuth();
  const { pathname } = useLocation();
  if (!sellFabShown(user, pathname)) return null;

  return (
    <Link
      to="/listings/new"
      aria-label="Sell an item"
      title="Sell an item"
      className="group fixed bottom-5 right-5 z-[60] flex h-14 w-14 items-center justify-center rounded-full bg-blue-600 text-white shadow-lg shadow-blue-900/25 transition hover:scale-105 hover:bg-blue-700 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-300 active:scale-95 sm:bottom-6 sm:right-6"
      style={{ marginBottom: 'env(safe-area-inset-bottom)' }}
    >
      <Plus className="h-7 w-7 transition-transform group-hover:rotate-90" aria-hidden="true" strokeWidth={2.5} />
    </Link>
  );
}
