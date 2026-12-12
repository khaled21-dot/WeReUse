import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { ChevronDown, LogOut, Menu, MessageCircle, MessagesSquare, Plus, X } from 'lucide-react';
import Logo from './Logo';
import NotificationBell from './NotificationBell';
import ThemeToggle from './ThemeToggle';
import AdminBadge from './AdminBadge';
import Avatar from './chat/Avatar';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useRealtime } from '../context/RealtimeContext';
import { homeFor } from '../utils/format';
import { useMediaQuery, useOverlay, useScrollLock } from '../utils/overlay';
import useSupportUnread from './support/useSupportUnread';
import useAdminChatUnread from './adminChat/useAdminChatUnread';

const linkClass = ({ isActive }) =>
  `relative rounded-lg px-3 py-2 text-[15px] font-semibold transition-colors ${isActive ? 'text-blue-700' : 'text-ink-soft hover:text-ink'}`;
// the active page gets a short brand-blue line under it (desktop)
const Underline = ({ isActive }) => (isActive ? <span className="absolute inset-x-3 -bottom-[13px] h-0.5 rounded-full bg-blue-600" aria-hidden="true" /> : null);

const menuItemClass = ({ isActive }) =>
  `flex items-center justify-between rounded-md px-3 py-2 text-[15px] font-medium ${isActive ? 'bg-blue-50 text-blue-700' : 'text-ink hover:bg-paper'}`;

// The Messages link with a count of unread messages
function MessagesLink({ className, underline = false }) {
  const { unread } = useRealtime();
  return (
    <NavLink to="/messages" className={className}>
      {({ isActive }) => (
        <>
          Messages
          {unread > 0 && (
            <span className="ml-1.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-blue-600 px-1.5 text-xs font-bold text-white">
              <span aria-hidden="true">{unread > 9 ? '9+' : unread}</span>
              <span className="sr-only">{unread} unread</span>
            </span>
          )}
          {underline && <Underline isActive={isActive} />}
        </>
      )}
    </NavLink>
  );
}

/** The message icon next to the notification bell: opens Messages, with the unread count */
function MessagesIcon() {
  const { unread } = useRealtime();
  return (
    <NavLink
      to="/messages"
      end
      className={({ isActive }) =>
        `relative rounded-lg p-2 hover:bg-blue-50 hover:text-ink ${isActive ? 'bg-blue-50 text-blue-700' : 'text-ink-soft'}`
      }
      aria-label={unread > 0 ? `Messages, ${unread} unread` : 'Messages'}
      title="Messages"
    >
      <MessageCircle className="h-5 w-5" aria-hidden="true" />
      {unread > 0 && (
        <span className="absolute right-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-blue-600 px-1 text-[10px] font-bold text-white" aria-hidden="true">
          {unread > 9 ? '9+' : unread}
        </span>
      )}
    </NavLink>
  );
}

/** Admins only: their private chats with other admins, with the unread count */
function AdminMessagesIcon() {
  const unread = useAdminChatUnread();
  return (
    <NavLink
      to="/admin/messages"
      className={({ isActive }) =>
        `relative rounded-lg p-2 hover:bg-blue-50 hover:text-ink ${isActive ? 'bg-gold-50 text-gold-900' : 'text-ink-soft'}`
      }
      aria-label={unread > 0 ? `Admin messages, ${unread} unread` : 'Admin messages'}
      title="Admin messages"
    >
      <MessagesSquare className="h-5 w-5" aria-hidden="true" />
      {unread > 0 && (
        <span className="absolute right-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-gold-600 px-1 text-[10px] font-bold text-white" aria-hidden="true">
          {unread > 9 ? '9+' : unread}
        </span>
      )}
    </NavLink>
  );
}

/** "Support": the chat with the admin team (students) / the support inbox (admins), with unread messages */
function SupportLink({ className, to, underline = false }) {
  const count = useSupportUnread();
  return (
    <NavLink to={to} className={className}>
      {({ isActive }) => (
        <>
          Support
          {count > 0 && (
            <span className="ml-1.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-green-600 px-1.5 text-xs font-bold text-white">
              <span aria-hidden="true">{count > 9 ? '9+' : count}</span>
              <span className="sr-only">{count} unread</span>
            </span>
          )}
          {underline && <Underline isActive={isActive} />}
        </>
      )}
    </NavLink>
  );
}

/** A small menu that opens under its button; closes on a click outside, Escape or a page change */
function useMenu(name) {
  const [open, setOpen] = useOverlay(name); // opening it closes any other pop-up (notifications, assistant…)
  const ref = useRef(null);
  const { pathname } = useLocation();
  useEffect(() => setOpen(false), [pathname, setOpen]);
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => ref.current && !ref.current.contains(e.target) && setOpen(false);
    const onKey = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, setOpen]);
  return { open, setOpen, ref };
}

const ADMIN_LINKS = [
  { to: '/admin/categories', label: 'Categories' },
  { to: '/admin/wallets', label: 'Wallets' },
  { to: '/admin/complaints', label: 'Complaints' },
  { to: '/admin/reports', label: 'Reports' },
  { to: '/admin/ai', label: 'WeReUse AI Assistant' },
  { to: '/admin/admins', label: 'Admins' },
];

/** Desktop: the admin pages, in one menu (admins also get every marketplace link) */
function AdminMenu() {
  const { open, setOpen, ref } = useMenu('admin-menu');
  const { pathname } = useLocation();
  const active = ADMIN_LINKS.some((l) => pathname.startsWith(l.to));
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="true"
        className={`inline-flex items-center gap-1 rounded-lg px-3 py-2 text-[15px] font-semibold transition-colors ${active ? 'text-blue-700' : 'text-ink-soft hover:text-ink'}`}
      >
        Admin
        <ChevronDown className={`h-4 w-4 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>
      {open && (
        <div className="absolute right-0 z-50 mt-2 w-52 rounded-xl border border-line bg-surface p-1.5 shadow-pop">
          {ADMIN_LINKS.map((l) => (
            <NavLink key={l.to} to={l.to} className={menuItemClass}>
              {l.label}
            </NavLink>
          ))}
        </div>
      )}
    </div>
  );
}

/** Desktop: everything about "me" behind the avatar */
function AccountMenu({ user, isAdmin, canPay, canEditProfile, onLogout }) {
  const { open, setOpen, ref } = useMenu('account-menu');
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="true"
        aria-label="Account menu"
        className="flex items-center gap-1.5 rounded-full p-0.5 pr-1.5 hover:bg-paper"
      >
        <Avatar name={user.name} src={user.avatar} size="sm" tone={isAdmin ? 'gold' : 'dark'} className="!h-9 !w-9" />
        <ChevronDown className={`h-4 w-4 text-ink-soft transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>
      {open && (
        <div className="absolute right-0 z-50 mt-2 w-64 rounded-xl border border-line bg-surface p-1.5 shadow-pop">
          <div className="flex items-center gap-3 border-b border-line px-3 pb-3 pt-2">
            <Avatar name={user.name} src={user.avatar} size="sm" tone={isAdmin ? 'gold' : 'dark'} />
            <div className="min-w-0">
              <p className="truncate font-semibold">{user.name}</p>
              <p className="truncate text-[13px] text-ink-faint">{user.email}</p>
            </div>
          </div>
          <div className="py-1.5">
            {canEditProfile && (
              <NavLink to="/profile" className={menuItemClass}>
                My profile
              </NavLink>
            )}
            <NavLink to="/listings/mine" className={menuItemClass}>
              My listings
            </NavLink>
            {canPay && (
              <NavLink to="/orders" className={menuItemClass}>
                Orders
              </NavLink>
            )}
            {canPay && (
              <NavLink to="/wallet" className={menuItemClass}>
                Wallet
              </NavLink>
            )}
            {!isAdmin && (
              <NavLink to="/categories" className={menuItemClass}>
                Categories
              </NavLink>
            )}
            {!isAdmin && (
              <NavLink to="/support" className={menuItemClass}>
                Help &amp; complaints
              </NavLink>
            )}
          </div>
          <div className="border-t border-line pt-1.5">
            <button type="button" onClick={onLogout} className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-[15px] font-medium text-ink hover:bg-paper">
              <LogOut className="h-4 w-4 text-ink-soft" aria-hidden="true" />
              Log out
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function Navbar() {
  const { user, logout } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [open, setOpen] = useOverlay('menu'); // the phone / tablet menu
  const wide = useMediaQuery('(min-width: 1024px)'); // lg: the menu does not exist there
  useScrollLock(open && !wide); // it covers the page below the bar: the page must not scroll under it

  useEffect(() => setOpen(false), [pathname, setOpen]);
  useEffect(() => {
    if (wide) setOpen(false);
  }, [wide, setOpen]);
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, setOpen]);

  const handleLogout = async () => {
    try {
      await logout();
    } catch {
      /* the cookie may already be gone - the user is logged out locally either way */
    }
    toast.info('You have been logged out.');
    navigate('/', { replace: true });
  };

  const isAdmin = user?.role === 'admin';
  const homeLabel = isAdmin ? 'Verification queue' : 'My dashboard';
  const canEditProfile = isAdmin || user?.verificationStatus === 'verified'; // verified students and admins only
  // demo wallet + orders: verified students, and admins (they buy and sell through their marketplace account)
  const canPay = isAdmin || user?.verificationStatus === 'verified';
  const canSell = canPay;

  const desktopLink = (to, label, { end = false } = {}) => (
    <NavLink to={to} end={end} className={linkClass}>
      {({ isActive }) => (
        <>
          {label}
          <Underline isActive={isActive} />
        </>
      )}
    </NavLink>
  );

  return (
    <header className="sticky top-0 z-40 border-b border-line bg-surface">
      {/* the logo's blue-to-green loop, as a thin line */}
      <div className="h-[3px] bg-brand" aria-hidden="true" />
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-2 px-3 sm:gap-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-6">
          {/* a little smaller on phones, so the icons beside it always fit (down to 320px wide screens) */}
          <Logo textClass="text-xl sm:text-2xl" markClass="h-9 w-9 sm:h-11 sm:w-11" />
          {/* desktop: the main places */}
          {user && (
            <nav className="hidden items-center gap-0.5 lg:flex" aria-label="Main">
              {desktopLink(homeFor(user), isAdmin ? 'Verifications' : 'Dashboard', { end: true })}
              {desktopLink('/listings', 'Browse', { end: true })}
              {desktopLink('/map', 'Map')}
              <MessagesLink className={linkClass} underline />
              <SupportLink className={linkClass} to={isAdmin ? '/admin/support' : '/support/chat'} underline />
              {isAdmin && <AdminMenu />}
            </nav>
          )}
        </div>

        {user ? (
          <div className="flex shrink-0 items-center gap-0.5 sm:gap-1.5">
            {canSell && (
              <Link to="/listings/new" className="btn btn-primary hidden !px-3.5 !py-2 text-sm lg:inline-flex">
                <Plus className="h-4 w-4" aria-hidden="true" />
                Sell an item
              </Link>
            )}
            {/* phones: the theme switch is in the menu instead */}
            <ThemeToggle className="hidden sm:inline-flex" />
            <MessagesIcon />
            {isAdmin && <AdminMessagesIcon />}
            <NotificationBell refreshKey={user.verificationStatus} />
            {isAdmin && <AdminBadge badge={user.adminBadge} size="sm" className="hidden lg:inline-flex" />}
            <div className="hidden lg:block">
              <AccountMenu user={user} isAdmin={isAdmin} canPay={canPay} canEditProfile={canEditProfile} onLogout={handleLogout} />
            </div>
            <button
              type="button"
              onClick={() => setOpen((o) => !o)}
              className="rounded-lg p-2 text-ink hover:bg-paper lg:hidden"
              aria-label={open ? 'Close menu' : 'Open menu'}
              aria-expanded={open}
            >
              {open ? <X className="h-6 w-6" aria-hidden="true" /> : <Menu className="h-6 w-6" aria-hidden="true" />}
            </button>
          </div>
        ) : (
          <nav className="flex shrink-0 items-center gap-0.5 sm:gap-1" aria-label="Main">
            <ThemeToggle />
            <NavLink to="/login" className={(state) => `${linkClass(state)} max-sm:!px-2`}>
              Log in
            </NavLink>
            <NavLink to="/register" className="btn btn-primary ml-1 !py-2 text-sm max-sm:!px-3">
              {/* the short label on phones, so it fits next to the logo */}
              <span className="sm:hidden">Sign up</span>
              <span className="hidden sm:inline">Create account</span>
            </NavLink>
          </nav>
        )}
      </div>

      {/* phones and tablets: everything in one list */}
      {open && user && (
        // a sheet from just below the bar (3px line + 4rem) to the bottom of the screen; it scrolls on its own
        <nav
          className="fixed inset-x-0 bottom-0 top-[calc(4rem+3px)] overflow-y-auto overscroll-contain border-t border-line bg-surface px-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))] pt-3 lg:hidden"
          aria-label="Mobile"
        >
          <div className="mx-auto flex max-w-xl flex-col gap-0.5">
            <p className="mb-1 flex flex-wrap items-center gap-2 px-3 py-1 text-sm text-ink-faint">
              <Avatar name={user.name} src={user.avatar} size="sm" tone={isAdmin ? 'gold' : 'dark'} />
              Signed in as {user.name}
              {isAdmin && <AdminBadge badge={user.adminBadge} size="sm" />}
            </p>
            {canSell && (
              <Link to="/listings/new" className="btn btn-primary mb-2">
                <Plus className="h-4 w-4" aria-hidden="true" />
                Sell an item
              </Link>
            )}
            <NavLink to={homeFor(user)} end className={menuItemClass}>
              {homeLabel}
            </NavLink>
            <NavLink to="/listings" end className={menuItemClass}>
              Browse
            </NavLink>
            <NavLink to="/map" className={menuItemClass}>
              Map
            </NavLink>
            <MessagesLink className={menuItemClass} />
            <SupportLink className={menuItemClass} to={isAdmin ? '/admin/support' : '/support/chat'} />
            <NavLink to="/listings/mine" className={menuItemClass}>
              My listings
            </NavLink>
            {canPay && (
              <NavLink to="/orders" className={menuItemClass}>
                Orders
              </NavLink>
            )}
            {canPay && (
              <NavLink to="/wallet" className={menuItemClass}>
                Wallet
              </NavLink>
            )}
            {isAdmin && (
              <>
                <p className="mt-2 px-3 text-xs font-bold uppercase tracking-wide text-ink-faint">Admin</p>
                {ADMIN_LINKS.map((l) => (
                  <NavLink key={l.to} to={l.to} className={menuItemClass}>
                    {l.label}
                  </NavLink>
                ))}
              </>
            )}
            {!isAdmin && (
              <NavLink to="/categories" className={menuItemClass}>
                Categories
              </NavLink>
            )}
            {!isAdmin && (
              <NavLink to="/support" className={menuItemClass}>
                Help &amp; complaints
              </NavLink>
            )}
            {canEditProfile && (
              <NavLink to="/profile" className={menuItemClass}>
                My profile
              </NavLink>
            )}
            <ThemeToggle withLabel className="flex w-full items-center gap-2 !rounded-md !px-3 !py-2.5 text-left text-[15px] font-medium !text-ink sm:hidden" />
            <button type="button" onClick={handleLogout} className="btn btn-secondary mt-3">
              <LogOut className="h-4 w-4" aria-hidden="true" />
              Log out
            </button>
          </div>
        </nav>
      )}
    </header>
  );
}
