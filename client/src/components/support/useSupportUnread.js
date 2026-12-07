import { useCallback, useEffect, useState } from 'react';
import { adminApi, supportApi } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { useRealtime, useRealtimeEvent } from '../../context/RealtimeContext';

/** Unread support messages: replies for a student, waiting student messages for an admin (navbar badge). */
export default function useSupportUnread() {
  const { user } = useAuth();
  const { connected } = useRealtime();
  const [count, setCount] = useState(0);
  const role = user ? user.role : null;

  const load = useCallback(async () => {
    if (!role) return;
    try {
      const res = role === 'admin' ? await adminApi.supportUnread() : await supportApi.unreadCount();
      setCount(Number(res.data.data.count) || 0);
    } catch {
      /* keep the last number */
    }
  }, [role]);

  useEffect(() => {
    load();
  }, [load]);
  useRealtimeEvent('support:update', (p) => (p && typeof p.unread === 'number' ? setCount(p.unread) : load()));
  useRealtimeEvent('support:message', load);
  useEffect(() => {
    if (connected) return undefined;
    const timer = setInterval(load, 30000);
    return () => clearInterval(timer);
  }, [connected, load]);

  return count;
}
