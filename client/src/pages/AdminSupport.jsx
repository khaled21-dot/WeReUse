import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Headset, Search } from 'lucide-react';
import Alert from '../components/Alert';
import Spinner from '../components/Spinner';
import Avatar from '../components/chat/Avatar';
import AvatarLink from '../components/chat/AvatarLink';
import StatusBadge from '../components/StatusBadge';
import SupportThreadView from '../components/support/SupportThreadView';
import { useToast } from '../context/ToastContext';
import { useRealtime, useRealtimeEvent } from '../context/RealtimeContext';
import { adminApi } from '../api';
import { parseApiError } from '../api/client';
import { mergeMessages } from '../utils/chat';
import { timeAgo } from '../utils/format';

const TABS = [
  { key: 'open', label: 'Open' },
  { key: 'closed', label: 'Closed' },
  { key: 'all', label: 'All' },
];

/** One conversation (right side) */
function ThreadPane({ id, onChanged: onChangedProp, onBack }) {
  const toast = useToast();
  // the list's refresh function changes while searching: keep the latest without reloading this pane
  const changedRef = useRef(onChangedProp);
  changedRef.current = onChangedProp;
  const onChanged = useCallback(() => changedRef.current(), []);
  const [thread, setThread] = useState(null);
  const [messages, setMessages] = useState([]);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState('');
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await adminApi.supportThread(id);
      setThread(res.data.data.thread);
      setMessages((list) => mergeMessages(list, res.data.data.messages));
      setHasMore(res.data.data.hasMore);
      setError('');
      if (res.data.data.thread.unread) adminApi.supportRead(id).then(onChanged).catch(() => {});
    } catch (err) {
      setError(parseApiError(err).message);
    }
  }, [id, onChanged]);

  useEffect(() => {
    setThread(null);
    setMessages([]);
    load();
  }, [load]);

  useRealtimeEvent('support:message', ({ threadId, message }) => {
    if (threadId !== id) return;
    setMessages((list) => mergeMessages(list, [message]));
    if (message.from === 'user') adminApi.supportRead(id).then(onChanged).catch(() => {});
  });
  useRealtimeEvent('support:read', ({ threadId, readAt }) => threadId === id && setThread((t) => (t ? { ...t, theirReadAt: readAt } : t)));

  const reply = async (text) => {
    try {
      const res = await adminApi.supportReply(id, text);
      setMessages((list) => mergeMessages(list, [res.data.data.message]));
      setThread((t) => (t ? { ...t, status: 'open' } : t));
      onChanged();
    } catch (err) {
      const parsed = parseApiError(err);
      throw new Error(parsed.fieldErrors.text || parsed.message);
    }
  };

  const setStatus = async (status) => {
    setBusy(true);
    try {
      const res = await adminApi.supportStatus(id, status);
      toast.success(res.data.message);
      setThread((t) => (t ? { ...t, status } : t));
      onChanged();
    } catch (err) {
      toast.error(parseApiError(err).message);
    } finally {
      setBusy(false);
    }
  };

  const loadOlder = async () => {
    setLoadingOlder(true);
    try {
      const res = await adminApi.supportThread(id, { before: messages[0].id });
      setMessages((list) => mergeMessages(list, res.data.data.messages));
      setHasMore(res.data.data.hasMore);
    } finally {
      setLoadingOlder(false);
    }
  };

  if (error) return <Alert variant="error" className="m-4">{error}</Alert>;
  if (!thread) {
    return (
      <div className="flex flex-1 items-center justify-center">
        <Spinner className="h-7 w-7 text-blue-600" label="Loading conversation" />
      </div>
    );
  }
  const u = thread.user;
  return (
    <>
      <div className="flex items-center gap-3 border-b border-line px-4 py-3">
        <button type="button" onClick={onBack} className="rounded-lg p-1.5 text-ink-soft hover:bg-paper lg:hidden" aria-label="Back to the list">
          <ArrowLeft className="h-5 w-5" aria-hidden="true" />
        </button>
        <AvatarLink to={`/users/${u.id}`} name={u.name} src={u.avatar} />
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-2 font-semibold">
            <Link to={`/users/${u.id}`} className="truncate hover:text-blue-700 hover:underline">
              {u.name}
            </Link>
            {u.verificationStatus && <StatusBadge status={u.verificationStatus} />}
          </p>
          <p className="truncate text-[13px] text-ink-faint">
            {[u.email, u.universityRegNumber, u.department].filter(Boolean).join(' · ')}
          </p>
        </div>
        {thread.status === 'open' ? (
          <button type="button" onClick={() => setStatus('closed')} disabled={busy} className="btn btn-secondary !py-1.5 text-sm">
            Close
          </button>
        ) : (
          <button type="button" onClick={() => setStatus('open')} disabled={busy} className="btn btn-secondary !py-1.5 text-sm">
            Reopen
          </button>
        )}
      </div>
      <SupportThreadView
        viewer="admin"
        student={{ id: u.id, name: u.name, avatar: u.avatar }}
        messages={messages}
        hasMore={hasMore}
        loadingOlder={loadingOlder}
        onLoadOlder={loadOlder}
        onSend={reply}
        theirReadAt={thread.theirReadAt}
        placeholder={`Reply to ${u.name.split(' ')[0]} as WeReUse Support…`}
        emptyText="No messages yet."
      />
    </>
  );
}

/** Admins: every student's support conversation, newest and unanswered first */
export default function AdminSupport() {
  const [params, setParams] = useSearchParams();
  const status = TABS.some((t) => t.key === params.get('status')) ? params.get('status') : 'open';
  const selected = params.get('t');
  const { connected } = useRealtime();
  const [data, setData] = useState(null);
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const latest = useRef(0);

  const load = useCallback(async () => {
    const id = ++latest.current;
    try {
      const res = await adminApi.supportThreads({ status, ...(search.trim() ? { search: search.trim() } : {}) });
      if (id !== latest.current) return;
      setData(res.data.data);
      setError('');
    } catch (err) {
      if (id === latest.current) setError(parseApiError(err).message);
    }
  }, [status, search]);

  useEffect(() => {
    const timer = setTimeout(load, search ? 250 : 0);
    return () => clearTimeout(timer);
  }, [load, search]);
  useRealtimeEvent('support:message', load);
  useRealtimeEvent('support:update', load);
  useEffect(() => {
    if (connected) return undefined;
    const timer = setInterval(load, 15000);
    return () => clearInterval(timer);
  }, [connected, load]);

  const open = (id) => setParams((p) => ({ ...Object.fromEntries(p), t: id }));
  const close = () => setParams((p) => {
    const next = Object.fromEntries(p);
    delete next.t;
    return next;
  });

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <h1 className="inline-flex items-center gap-2.5 text-3xl font-bold">
        <Headset className="h-7 w-7 text-blue-600" aria-hidden="true" />
        Support inbox
      </h1>
      <p className="mt-1 text-ink-soft">Students' messages to the admin team. Your replies appear to them as "WeReUse Support" with the WeReUse logo.</p>
      {error && <Alert variant="error" className="mt-4">{error}</Alert>}

      <div className="card mt-6 grid h-[min(75vh,46rem)] overflow-hidden lg:grid-cols-[22rem_1fr]">
        <aside className={`flex min-h-0 flex-col border-line lg:border-r ${selected ? 'hidden lg:flex' : 'flex'}`} aria-label="Support conversations">
          <div className="space-y-3 border-b border-line p-3">
            <div role="tablist" aria-label="Conversation status" className="flex gap-1.5">
              {TABS.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  role="tab"
                  aria-selected={status === t.key}
                  onClick={() => setParams(t.key === 'open' ? {} : { status: t.key })}
                  className={`rounded-full px-3 py-1 text-sm font-semibold ${status === t.key ? 'bg-blue-600 text-white' : 'text-ink-soft hover:bg-paper'}`}
                >
                  {t.label}
                  {data && <span className="ml-1 opacity-80">{data.counts[t.key] ?? 0}</span>}
                </button>
              ))}
            </div>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint" aria-hidden="true" />
              <label htmlFor="support-search" className="sr-only">
                Search students
              </label>
              <input id="support-search" className="input !py-2 pl-9 text-sm" placeholder="Search name, email or reg. number" value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
          </div>
          <ul className="min-h-0 flex-1 divide-y divide-line overflow-y-auto">
            {!data && <li className="p-6 text-center text-sm text-ink-faint">Loading…</li>}
            {data && data.threads.length === 0 && <li className="p-6 text-center text-sm text-ink-faint">No conversations here.</li>}
            {data &&
              data.threads.map((t) => (
                <li key={t.id}>
                  <button
                    type="button"
                    onClick={() => open(t.id)}
                    aria-current={selected === t.id ? 'true' : undefined}
                    className={`flex w-full gap-3 px-3 py-3 text-left hover:bg-paper ${selected === t.id ? 'bg-blue-50' : ''}`}
                  >
                    <Avatar name={t.user.name} src={t.user.avatar} size="sm" className="!h-10 !w-10" />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline justify-between gap-2">
                        <span className={`truncate ${t.unread ? 'font-bold' : 'font-semibold'}`}>{t.user.name}</span>
                        {t.lastMessage && <span className="shrink-0 text-xs text-ink-faint">{timeAgo(t.lastMessage.at)}</span>}
                      </span>
                      <span className="mt-0.5 flex items-center justify-between gap-2">
                        <span className={`truncate text-sm ${t.unread ? 'text-ink' : 'text-ink-soft'}`}>
                          {t.lastMessage ? `${t.lastMessage.from === 'admin' ? 'Support: ' : ''}${t.lastMessage.text}` : ''}
                        </span>
                        {t.unread > 0 && (
                          <span className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-blue-600 px-1.5 text-xs font-bold text-white" aria-label={`${t.unread} unread`}>
                            {t.unread > 9 ? '9+' : t.unread}
                          </span>
                        )}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
          </ul>
        </aside>

        <section className={`min-h-0 flex-col ${selected ? 'flex' : 'hidden lg:flex'}`} aria-label="Conversation">
          {selected ? (
            <ThreadPane key={selected} id={selected} onChanged={load} onBack={close} />
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center p-8 text-center text-ink-faint">
              <Headset className="h-10 w-10" aria-hidden="true" />
              <p className="mt-3">Choose a conversation to read and reply.</p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
