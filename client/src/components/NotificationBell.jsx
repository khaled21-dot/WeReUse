import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, Volume2, VolumeX } from 'lucide-react';
import { chimeFor, isSoundOn, playChime, setSoundOn, unlockAudio } from '../utils/notificationSound';
import { useRealtimeEvent } from '../context/RealtimeContext';
import { useAuth } from '../context/AuthContext';
import { notificationApi } from '../api';
import { timeAgo } from '../utils/format';
import { useOverlay } from '../utils/overlay';

export default function NotificationBell({ refreshKey }) {
  const [items, setItems] = useState([]);
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useOverlay('notifications'); // opening it closes the menu / assistant
  const [soundOn, setSoundState] = useState(isSoundOn);
  const wrapRef = useRef(null);
  const seenRef = useRef(null); // ids already shown (null until the first load: old notifications never chime)

  const load = useCallback(async () => {
    try {
      const res = await notificationApi.list();
      const list = res.data.data.notifications;
      // a sound for unread notifications that were not there before
      if (seenRef.current) {
        const fresh = list.filter((n) => !n.isRead && !seenRef.current.has(n.id));
        if (fresh.length) chimeFor(fresh[0].id);
      }
      seenRef.current = new Set(list.map((n) => n.id));
      setItems(list);
      setUnread(res.data.data.unreadCount);
    } catch {
      /* the bell is not critical - ignore temporary errors */
    }
  }, []);

  // browsers only allow sound after the first click or key press on the page
  useEffect(() => {
    const unlock = () => unlockAudio();
    window.addEventListener('pointerdown', unlock, { once: true, capture: true });
    window.addEventListener('keydown', unlock, { once: true, capture: true });
    return () => {
      window.removeEventListener('pointerdown', unlock, { capture: true });
      window.removeEventListener('keydown', unlock, { capture: true });
    };
  }, []);

  // the setting changed in another tab
  useEffect(() => {
    const onStorage = (e) => e.key === 'wereuse:notificationSound' && setSoundState(isSoundOn());
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const toggleSound = () => {
    const next = !soundOn;
    setSoundOn(next);
    setSoundState(next);
    if (next) playChime(); // let the person hear what it sounds like
  };

  const navigate = useNavigate();
  const { user } = useAuth();

  // Load now, then every 30 seconds, and again whenever refreshKey changes
  useEffect(() => {
    load();
    const timer = setInterval(load, 30000);
    return () => clearInterval(timer);
  }, [load, refreshKey]);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => wrapRef.current && !wrapRef.current.contains(e.target) && setOpen(false);
    const onKey = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, setOpen]);

  const markAll = async () => {
    try {
      await notificationApi.markAllRead();
      setItems((list) => list.map((n) => ({ ...n, isRead: true })));
      setUnread(0);
    } catch {
      /* ignore */
    }
  };

  // The server says something new happened (a message, an offer, ...): reload right away
  useRealtimeEvent('notification:new', load);

  // A chat notification opens that conversation
  const openNotification = (n) => {
    markOne(n);
    if ((n.type === 'message' || n.type === 'offer') && n.relatedId) {
      setOpen(false);
      navigate(`/messages/${n.relatedId}`);
    } else if (n.type === 'rating' && user) {
      setOpen(false);
      navigate(`/users/${user.marketplaceId || user.id}`);
    } else if (n.type === 'order') {
      setOpen(false);
      navigate('/orders');
    } else if (n.type === 'wallet') {
      setOpen(false);
      navigate('/wallet');
    } else if (n.type === 'support') {
      setOpen(false);
      navigate('/support/chat');
    } else if (n.type === 'complaint_update' || n.type === 'report_update') {
      setOpen(false);
      navigate('/support');
    }
  };

  const markOne = async (n) => {
    if (n.isRead) return;
    try {
      await notificationApi.markRead(n.id);
      setItems((list) => list.map((x) => (x.id === n.id ? { ...x, isRead: true } : x)));
      setUnread((c) => Math.max(0, c - 1));
    } catch {
      /* ignore */
    }
  };

  return (
    <div className="relative" ref={wrapRef}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="relative rounded-lg p-2 text-ink-soft hover:bg-blue-50 hover:text-ink"
        aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}
        aria-expanded={open}
        aria-haspopup="true"
      >
        <Bell className="h-5 w-5" aria-hidden="true" />
        {unread > 0 && (
          <span className="absolute right-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-coral-600 px-1 text-[10px] font-bold text-white">
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 z-50 mt-2 w-80 max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-line bg-surface shadow-lg max-sm:fixed max-sm:inset-x-3 max-sm:top-[calc(4rem+3px+0.5rem)] max-sm:mt-0 max-sm:w-auto max-sm:max-w-none">
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <h2 className="font-display text-base font-bold">Notifications</h2>
            <div className="flex items-center gap-1">
              {unread > 0 && (
                <button type="button" onClick={markAll} className="mr-1 text-sm font-semibold text-blue-600 hover:underline">
                  Mark all as read
                </button>
              )}
              <button
                type="button"
                onClick={toggleSound}
                aria-pressed={soundOn}
                aria-label={soundOn ? 'Notification sound on. Turn sound off' : 'Notification sound off. Turn sound on'}
                title={soundOn ? 'Sound on - click to mute' : 'Sound off - click to turn on'}
                className={`rounded-lg p-1.5 hover:bg-paper ${soundOn ? 'text-blue-600' : 'text-ink-faint'}`}
              >
                {soundOn ? <Volume2 className="h-[18px] w-[18px]" aria-hidden="true" /> : <VolumeX className="h-[18px] w-[18px]" aria-hidden="true" />}
              </button>
            </div>
          </div>
          {items.length === 0 ? (
            <p className="px-4 py-8 text-center text-sm text-ink-faint">Nothing here yet. Updates about your account will show up here.</p>
          ) : (
            <ul className="max-h-80 divide-y divide-line overflow-y-auto overscroll-contain max-sm:max-h-[calc(100dvh-10rem)]">
              {items.map((n) => (
                <li key={n.id}>
                  <button
                    type="button"
                    onClick={() => openNotification(n)}
                    className={`flex w-full gap-3 px-4 py-3 text-left hover:bg-paper ${n.isRead ? '' : 'bg-blue-50/60'}`}
                  >
                    <span
                      className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${n.isRead ? 'bg-transparent' : 'bg-blue-500'}`}
                      aria-hidden="true"
                    />
                    <span className="min-w-0">
                      <span className="block text-sm text-ink">{n.message}</span>
                      <span className="mt-0.5 block text-xs text-ink-faint">{timeAgo(n.createdAt)}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}