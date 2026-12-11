import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, CheckCheck, Loader2, MessagesSquare, Search, Send } from 'lucide-react';
import Alert from '../components/Alert';
import Avatar from '../components/chat/Avatar';
import AvatarLink from '../components/chat/AvatarLink';
import AdminBadge from '../components/AdminBadge';
import { useAuth } from '../context/AuthContext';
import { useRealtime, useRealtimeEvent } from '../context/RealtimeContext';
import { adminApi } from '../api';
import { parseApiError } from '../api/client';
import { clock, dayLabel, mergeMessages, sameDay } from '../utils/chat';
import { timeAgo } from '../utils/format';
import { ChatSkeleton } from '../components/Skeleton';

const MAX = 2000;

/** The messages of one admin-to-admin chat and the box to write */
function ChatView({ me, person, messages, hasMore, loadingOlder, onLoadOlder, onSend, theirReadAt, disabled }) {
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const endRef = useRef(null);
  const listRef = useRef(null);
  const stick = useRef(true);

  useEffect(() => {
    if (stick.current && endRef.current && endRef.current.scrollIntoView) endRef.current.scrollIntoView({ block: 'end' });
  }, [messages]);

  const send = async (e) => {
    if (e) e.preventDefault();
    const text = draft.trim();
    if (!text || sending) return;
    setSending(true);
    setError('');
    try {
      await onSend(text);
      setDraft('');
      stick.current = true;
    } catch (err) {
      setError(err.message || 'Could not send the message.');
    } finally {
      setSending(false);
    }
  };

  const lastMine = [...messages].reverse().find((m) => m.from === me.id);
  const seen = lastMine && theirReadAt && new Date(theirReadAt) >= new Date(lastMine.createdAt);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div
        ref={listRef}
        onScroll={() => {
          const el = listRef.current;
          if (el) stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
        }}
        role="log"
        aria-live="polite"
        aria-label={`Messages with ${person.name}`}
        className="min-h-0 flex-1 space-y-2.5 overflow-y-auto bg-paper/60 p-4"
      >
        {hasMore && (
          <div className="text-center">
            <button type="button" onClick={onLoadOlder} disabled={loadingOlder} className="btn btn-ghost !py-1.5 text-sm">
              {loadingOlder && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              Load earlier messages
            </button>
          </div>
        )}
        {messages.length === 0 && <p className="py-12 text-center text-ink-faint">No messages yet. Say hello to {person.name.split(' ')[0]}.</p>}
        {messages.map((m, i) => {
          const mine = m.from === me.id;
          const prev = messages[i - 1];
          const newDay = !prev || !sameDay(prev.createdAt, m.createdAt);
          const first = newDay || prev.from !== m.from;
          const name = mine ? 'You' : person.name;
          return (
            <div key={m.id}>
              {newDay && <p className="my-2 text-center text-xs font-semibold text-ink-faint">{dayLabel(m.createdAt)}</p>}
              <div className={`flex items-end gap-2 ${mine ? 'flex-row-reverse' : ''} ${first && i > 0 ? 'pt-1.5' : ''}`}>
                {!mine && person.profileId ? (
                  <AvatarLink to={`/users/${person.profileId}`} name={person.name} src={person.avatar} size="sm" tone="gold" />
                ) : (
                  <Avatar name={mine ? me.name : person.name} src={mine ? me.avatar : person.avatar} size="sm" tone="gold" />
                )}
                <div className="min-w-0 max-w-[80%]">
                  {first && <p className={`mb-0.5 px-1 text-xs font-semibold text-ink-soft ${mine ? 'text-right' : ''}`}>{name}</p>}
                  <div className={`rounded-2xl px-3.5 py-2 ${mine ? 'rounded-br-md bg-blue-600 text-white' : 'rounded-bl-md border border-line bg-surface'}`}>
                    <span className="sr-only">{name}: </span>
                    <p className="whitespace-pre-line break-words text-[15px]">{m.text}</p>
                    <p className={`mt-0.5 text-right text-[11px] ${mine ? 'text-blue-100' : 'text-ink-faint'}`}>{clock(m.createdAt)}</p>
                  </div>
                </div>
              </div>
              {lastMine && lastMine.id === m.id && seen && (
                <p className="mt-0.5 flex items-center justify-end gap-1 pr-10 text-[11px] text-ink-faint">
                  <CheckCheck className="h-3.5 w-3.5 text-blue-500" aria-hidden="true" />
                  Seen
                </p>
              )}
            </div>
          );
        })}
        <div ref={endRef} />
      </div>

      <form onSubmit={send} aria-label={`Send a message to ${person.name}`} className="border-t border-line bg-surface p-3">
        {disabled && <p className="mb-2 text-[13px] text-ink-faint">{person.name}&apos;s admin account is disabled, so you cannot send new messages.</p>}
        <div className="flex items-end gap-2">
          <label htmlFor="admin-chat-draft" className="sr-only">
            Message
          </label>
          <textarea
            id="admin-chat-draft"
            rows={2}
            maxLength={MAX}
            value={draft}
            disabled={disabled}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                send();
              }
            }}
            placeholder={`Message ${person.name.split(' ')[0]}…`}
            className="input flex-1 resize-none"
            aria-invalid={error ? 'true' : 'false'}
          />
          <button type="submit" disabled={disabled || sending || !draft.trim()} className="btn btn-primary h-[3.1rem]" aria-label="Send message">
            {sending ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> : <Send className="h-5 w-5" aria-hidden="true" />}
          </button>
        </div>
        {error && (
          <p role="alert" className="mt-1.5 text-[13px] font-medium text-coral-600">
            {error}
          </p>
        )}
      </form>
    </div>
  );
}

/** One conversation (right side) */
function ChatPane({ withId, me, onChanged: onChangedProp, onBack }) {
  const changedRef = useRef(onChangedProp);
  changedRef.current = onChangedProp;
  const onChanged = useCallback(() => changedRef.current(), []);
  const [person, setPerson] = useState(null);
  const [chat, setChat] = useState(null);
  const [messages, setMessages] = useState([]);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState('');
  const [loadingOlder, setLoadingOlder] = useState(false);

  const markRead = useCallback(() => adminApi.teamRead(withId).then(onChanged).catch(() => {}), [withId, onChanged]);

  const load = useCallback(async () => {
    try {
      const res = await adminApi.teamChat(withId);
      const d = res.data.data;
      setPerson(d.with);
      setChat(d.chat);
      setMessages((list) => mergeMessages(list, d.messages));
      setHasMore(d.hasMore);
      setError('');
      if (d.chat && d.chat.unread) markRead();
    } catch (err) {
      setError(parseApiError(err).message);
    }
  }, [withId, markRead]);

  useEffect(() => {
    load();
  }, [load]);
  useRealtimeEvent('resync', load);

  useRealtimeEvent('adminchat:message', ({ withId: other, message }) => {
    if (other !== withId) return;
    setMessages((list) => mergeMessages(list, [message]));
    if (message.from !== me.id) markRead();
  });
  useRealtimeEvent('adminchat:read', ({ withId: other, readAt }) => other === withId && setChat((c) => (c ? { ...c, theirReadAt: readAt } : c)));

  const send = async (text) => {
    try {
      const res = await adminApi.teamSend(withId, text);
      setMessages((list) => mergeMessages(list, [res.data.data.message]));
      setChat(res.data.data.chat);
      onChanged();
    } catch (err) {
      const parsed = parseApiError(err);
      throw new Error(parsed.fieldErrors.text || parsed.message);
    }
  };

  const loadOlder = async () => {
    setLoadingOlder(true);
    try {
      const res = await adminApi.teamChat(withId, { before: messages[0].id });
      setMessages((list) => mergeMessages(list, res.data.data.messages));
      setHasMore(res.data.data.hasMore);
    } finally {
      setLoadingOlder(false);
    }
  };

  if (error) return <Alert variant="error" className="m-4">{error}</Alert>;
  if (!person) {
    return (
      <ChatSkeleton className="flex-1 p-4" />
    );
  }
  return (
    <>
      <div className="flex items-center gap-3 border-b border-line px-4 py-3">
        <button type="button" onClick={onBack} className="rounded-lg p-1.5 text-ink-soft hover:bg-paper lg:hidden" aria-label="Back to the list">
          <ArrowLeft className="h-5 w-5" aria-hidden="true" />
        </button>
        {/* the photo and the name open the admin's profile, as in student chats */}
        {person.profileId ? (
          <AvatarLink to={`/users/${person.profileId}`} name={person.name} src={person.avatar} tone="gold" />
        ) : (
          <Avatar name={person.name} src={person.avatar} tone="gold" />
        )}
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-2 font-semibold">
            {person.profileId ? (
              <Link to={`/users/${person.profileId}`} className="truncate hover:text-blue-700 hover:underline">
                {person.name}
              </Link>
            ) : (
              <span className="truncate">{person.name}</span>
            )}
            <AdminBadge badge={person.adminBadge} size="sm" />
          </p>
          <p className="truncate text-[13px] text-ink-faint">{person.email}</p>
        </div>
      </div>
      <ChatView
        me={me}
        person={person}
        messages={messages}
        hasMore={hasMore}
        loadingOlder={loadingOlder}
        onLoadOlder={loadOlder}
        onSend={send}
        theirReadAt={chat ? chat.theirReadAt : null}
        disabled={person.status !== 'active'}
      />
    </>
  );
}

/** Admins: private messages with the other admins (separate from marketplace messages and the support inbox) */
export default function AdminMessages() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const selected = params.get('with');
  const { connected } = useRealtime();
  const [chats, setChats] = useState(null);
  const [team, setTeam] = useState(null);
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');

  const loadChats = useCallback(async () => {
    try {
      const res = await adminApi.teamChats();
      setChats(res.data.data.chats);
      setError('');
    } catch (err) {
      setError(parseApiError(err).message);
    }
  }, []);

  useEffect(() => {
    loadChats();
    adminApi
      .admins()
      .then((res) => setTeam(res.data.data.admins))
      .catch((err) => setError(parseApiError(err).message));
  }, [loadChats]);
  useRealtimeEvent('adminchat:message', loadChats);
  useRealtimeEvent('adminchat:update', loadChats);
  useRealtimeEvent('resync', loadChats);
  useEffect(() => {
    if (connected) return undefined;
    const timer = setInterval(loadChats, 15000);
    return () => clearInterval(timer);
  }, [connected, loadChats]);

  // everyone I can message: the admins I already talk to (newest first), then the rest of the team A-Z
  const rows = useMemo(() => {
    if (!chats || !team) return null;
    const byId = new Map(chats.map((c) => [c.with.id, c]));
    const people = new Map();
    team.filter((a) => !a.isYou).forEach((a) => people.set(a.id, { person: a, chat: byId.get(a.id) || null }));
    chats.forEach((c) => !people.has(c.with.id) && people.set(c.with.id, { person: c.with, chat: c }));
    const q = search.trim().toLowerCase();
    return [...people.values()]
      .filter(({ person }) => !q || person.name.toLowerCase().includes(q) || (person.email || '').toLowerCase().includes(q))
      .sort((a, b) => {
        const at = a.chat && a.chat.lastMessage ? new Date(a.chat.lastMessage.at).getTime() : 0;
        const bt = b.chat && b.chat.lastMessage ? new Date(b.chat.lastMessage.at).getTime() : 0;
        return bt - at || a.person.name.localeCompare(b.person.name);
      });
  }, [chats, team, search]);

  const open = (id) => setParams({ with: id });
  const close = () => setParams({});

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <h1 className="inline-flex items-center gap-2.5 text-3xl font-bold">
        <MessagesSquare className="h-7 w-7 text-gold-600" aria-hidden="true" />
        Admin messages
      </h1>
      <p className="mt-1 text-ink-soft">Private chats with the other admins. Students never see these.</p>
      {error && <Alert variant="error" className="mt-4">{error}</Alert>}

      <div className="card mt-6 grid h-[min(75vh,46rem)] overflow-hidden lg:grid-cols-[22rem_1fr]">
        <aside className={`flex min-h-0 flex-col border-line lg:border-r ${selected ? 'hidden lg:flex' : 'flex'}`} aria-label="Admins">
          <div className="border-b border-line p-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint" aria-hidden="true" />
              <label htmlFor="admin-chat-search" className="sr-only">
                Search admins
              </label>
              <input id="admin-chat-search" className="input !py-2 pl-9 text-sm" placeholder="Search admins" value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
          </div>
          <ul className="min-h-0 flex-1 divide-y divide-line overflow-y-auto">
            {!rows && <li className="p-6 text-center text-sm text-ink-faint">Loading…</li>}
            {rows && rows.length === 0 && <li className="p-6 text-center text-sm text-ink-faint">{search.trim() ? 'No admins match.' : 'You are the only admin so far.'}</li>}
            {rows &&
              rows.map(({ person, chat }) => (
                <li key={person.id}>
                  <button
                    type="button"
                    onClick={() => open(person.id)}
                    aria-current={selected === person.id ? 'true' : undefined}
                    className={`flex w-full gap-3 px-3 py-3 text-left hover:bg-paper ${selected === person.id ? 'bg-blue-50' : ''}`}
                  >
                    <Avatar name={person.name} src={person.avatar} size="sm" tone="gold" className="!h-10 !w-10" />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline justify-between gap-2">
                        <span className={`truncate ${chat && chat.unread ? 'font-bold' : 'font-semibold'}`}>{person.name}</span>
                        {chat && chat.lastMessage && <span className="shrink-0 text-xs text-ink-faint">{timeAgo(chat.lastMessage.at)}</span>}
                      </span>
                      <span className="mt-0.5 flex items-center justify-between gap-2">
                        <span className={`truncate text-sm ${chat && chat.unread ? 'text-ink' : 'text-ink-soft'}`}>
                          {chat && chat.lastMessage ? `${chat.lastMessage.mine ? 'You: ' : ''}${chat.lastMessage.text}` : <span className="text-ink-faint">Start a conversation</span>}
                        </span>
                        {chat && chat.unread > 0 && (
                          <span className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-blue-600 px-1.5 text-xs font-bold text-white" aria-label={`${chat.unread} unread`}>
                            {chat.unread > 9 ? '9+' : chat.unread}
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
            <ChatPane key={selected} withId={selected} me={user} onChanged={loadChats} onBack={close} />
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center p-8 text-center text-ink-faint">
              <MessagesSquare className="h-10 w-10" aria-hidden="true" />
              <p className="mt-3">Choose an admin to message.</p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
