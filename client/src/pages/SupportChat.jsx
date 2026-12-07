import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Headset, Info } from 'lucide-react';
import Alert from '../components/Alert';
import Spinner from '../components/Spinner';
import { LogoMark } from '../components/Logo';
import SupportThreadView, { SUPPORT_NAME } from '../components/support/SupportThreadView';
import { useAuth } from '../context/AuthContext';
import { useRealtime, useRealtimeEvent } from '../context/RealtimeContext';
import { supportApi } from '../api';
import { parseApiError } from '../api/client';
import { mergeMessages } from '../utils/chat';

/** A student's conversation with the admin team */
export default function SupportChat() {
  const { user } = useAuth();
  const { connected } = useRealtime();
  const [thread, setThread] = useState(null);
  const [messages, setMessages] = useState([]);
  const [hasMore, setHasMore] = useState(false);
  const [state, setState] = useState('loading'); // loading | ready | error
  const [problem, setProblem] = useState('');
  const [loadingOlder, setLoadingOlder] = useState(false);

  const markRead = useCallback(() => {
    if (document.visibilityState !== 'hidden') supportApi.markRead().catch(() => {});
  }, []);

  const load = useCallback(async () => {
    try {
      const res = await supportApi.get();
      setThread(res.data.data.thread);
      setMessages((list) => mergeMessages(list, res.data.data.messages));
      setHasMore(res.data.data.hasMore);
      setState('ready');
      if (res.data.data.thread && res.data.data.thread.unread) markRead();
    } catch (err) {
      setProblem(parseApiError(err).message);
      setState('error');
    }
  }, [markRead]);

  useEffect(() => {
    load();
  }, [load]);

  // live: a reply from the team, or "seen"
  useRealtimeEvent('support:message', ({ message }) => {
    setMessages((list) => mergeMessages(list, [message]));
    if (message.from === 'admin') markRead();
  });
  useRealtimeEvent('support:read', ({ readAt }) => setThread((t) => (t ? { ...t, theirReadAt: readAt } : t)));
  useRealtimeEvent('support:status', ({ status }) => setThread((t) => (t ? { ...t, status } : t)));
  useRealtimeEvent('resync', load);
  // without a live connection (e.g. before verification), check every 10 seconds
  useEffect(() => {
    if (connected) return undefined;
    const timer = setInterval(load, 10000);
    return () => clearInterval(timer);
  }, [connected, load]);

  const send = async (text) => {
    try {
      const res = await supportApi.send(text);
      setThread(res.data.data.thread);
      setMessages((list) => mergeMessages(list, [res.data.data.message]));
    } catch (err) {
      throw new Error(parseApiError(err).fieldErrors.text || parseApiError(err).message);
    }
  };

  const loadOlder = async () => {
    if (!messages.length) return;
    setLoadingOlder(true);
    try {
      const res = await supportApi.get({ before: messages[0].id });
      setMessages((list) => mergeMessages(list, res.data.data.messages));
      setHasMore(res.data.data.hasMore);
    } finally {
      setLoadingOlder(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="inline-flex items-center gap-2.5 text-3xl font-bold">
            <Headset className="h-7 w-7 text-blue-600" aria-hidden="true" />
            Support
          </h1>
          <p className="mt-1 text-ink-soft">Message the WeReUse admin team about anything: your account, a purchase, or a problem with the site.</p>
        </div>
        <Link to="/support" className="btn btn-secondary !py-2 text-sm">
          Report a scam formally
        </Link>
      </header>

      <div className="card mt-6 flex h-[min(70vh,40rem)] flex-col overflow-hidden">
        <div className="flex items-center gap-3 border-b border-line px-4 py-3">
          <span className="rounded-full border border-line bg-white p-0.5">
            <LogoMark size={36} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-semibold">{SUPPORT_NAME}</p>
            <p className="text-[13px] text-ink-faint">The admin team usually replies within a day.</p>
          </div>
          {thread && (
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${thread.status === 'open' ? 'bg-green-100 text-green-800' : 'bg-paper text-ink-soft'}`}>
              {thread.status === 'open' ? 'Open' : 'Closed'}
            </span>
          )}
        </div>

        {state === 'loading' && (
          <div className="flex flex-1 items-center justify-center">
            <Spinner className="h-7 w-7 text-blue-600" label="Loading your support chat" />
          </div>
        )}
        {state === 'error' && (
          <div className="p-4">
            <Alert variant="error">{problem}</Alert>
          </div>
        )}
        {state === 'ready' && (
          <SupportThreadView
            viewer="user"
            student={{ name: user.name, avatar: user.avatar }}
            messages={messages}
            hasMore={hasMore}
            loadingOlder={loadingOlder}
            onLoadOlder={loadOlder}
            onSend={send}
            theirReadAt={thread && thread.theirReadAt}
            placeholder={thread && thread.status === 'closed' ? 'Write to open the conversation again…' : 'Write your message…'}
            emptyText="Ask us anything - we are here to help."
          />
        )}
      </div>
      <p className="mt-3 inline-flex items-start gap-1.5 text-[13px] text-ink-faint">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        Support messages are read by the WeReUse admin team (unlike your chats with other students, which are end-to-end encrypted). Never
        send your password.
      </p>
    </div>
  );
}
