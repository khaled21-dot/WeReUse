import { useCallback, useEffect, useState } from 'react';
import { adminApi } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { useRealtime, useRealtimeEvent } from '../../context/RealtimeContext';

/** Messages from other admins that this admin has not opened yet (the navbar badge). 0 for students. */
export default function useAdminChatUnread() {
  const { user } = useAuth();
  const { connected } = useRealtime();
  const [count, setCount] = useState(0);
  const isAdmin = Boolean(user && user.role === 'admin');

  const load = useCallback(async () => {
    if (!isAdmin) return;
    try {
      const res = await adminApi.teamUnread();
      setCount(Number(res.data.data.count) || 0);
    } catch {
      /* keep the last number */
    }
  }, [isAdmin]);

  useEffect(() => {
    if (isAdmin) load();
    else setCount(0);
  }, [isAdmin, load]);
  useRealtimeEvent('adminchat:update', (p) => (p && typeof p.unread === 'number' ? setCount(p.unread) : load()));
  useRealtimeEvent('resync', load);
  useEffect(() => {
    if (!isAdmin || connected) return undefined;
    const timer = setInterval(load, 30000);
    return () => clearInterval(timer);
  }, [isAdmin, connected, load]);

  return count;
}
