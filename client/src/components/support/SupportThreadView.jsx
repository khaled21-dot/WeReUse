import { useEffect, useRef, useState } from 'react';
import { CheckCheck, Loader2, Send } from 'lucide-react';
import Avatar from '../chat/Avatar';
import AvatarLink from '../chat/AvatarLink';
import { clock, dayLabel, sameDay } from '../../utils/chat';

const MAX = 2000;
export const SUPPORT_NAME = 'WeReUse Support';
const LOGO = '/logo.png'; // the admin team's avatar is the WeReUse logo

/**
 * The messages of one support conversation and the box to answer.
 *   viewer   "user" (the student) or "admin"
 *   student  { id, name, avatar } - shown with the student's messages; the photo opens their profile
 *   onSend(text) -> Promise ; theirReadAt -> "Seen" under my last message
 */
export default function SupportThreadView({ viewer, student, messages, hasMore, onLoadOlder, loadingOlder, onSend, theirReadAt, placeholder, emptyText, disabled = false }) {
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

  const mineFrom = viewer === 'admin' ? 'admin' : 'user';
  const lastMine = [...messages].reverse().find((m) => m.from === mineFrom);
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
        aria-label="Support messages"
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
        {messages.length === 0 && <p className="py-12 text-center text-ink-faint">{emptyText}</p>}
        {messages.map((m, i) => {
          const mine = m.from === mineFrom;
          const fromSupport = m.from === 'admin';
          const prev = messages[i - 1];
          const newDay = !prev || !sameDay(prev.createdAt, m.createdAt);
          const first = newDay || !prev || prev.from !== m.from || (fromSupport && prev.adminName !== m.adminName);
          const name = fromSupport ? (viewer === 'admin' && m.adminName ? `${SUPPORT_NAME} · ${m.adminName}` : SUPPORT_NAME) : viewer === 'user' ? 'You' : student.name;
          return (
            <div key={m.id}>
              {newDay && <p className="my-2 text-center text-xs font-semibold text-ink-faint">{dayLabel(m.createdAt)}</p>}
              <div className={`flex items-end gap-2 ${mine ? 'flex-row-reverse' : ''} ${first && i > 0 ? 'pt-1.5' : ''}`}>
                {fromSupport ? (
                  <Avatar name={SUPPORT_NAME} src={LOGO} size="sm" className="border border-line bg-white p-0.5" />
                ) : (
                  <AvatarLink
                    to={viewer === 'admin' && student.id ? `/users/${student.id}` : '/profile'}
                    name={student.name}
                    label={viewer === 'admin' ? undefined : 'View your profile'}
                    src={student.avatar}
                    size="sm"
                  />
                )}
                <div className="min-w-0 max-w-[80%]">
                  {first && <p className={`mb-0.5 px-1 text-xs font-semibold text-ink-soft ${mine ? 'text-right' : ''}`}>{name}</p>}
                  <div
                    className={`rounded-2xl px-3.5 py-2 ${
                      mine ? 'rounded-br-md bg-blue-600 text-white' : fromSupport ? 'rounded-bl-md border border-green-200 bg-green-50' : 'rounded-bl-md border border-line bg-surface'
                    }`}
                  >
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

      <form onSubmit={send} aria-label="Send a support message" className="border-t border-line bg-surface p-3">
        <div className="flex items-end gap-2">
          <label htmlFor={`support-draft-${viewer}`} className="sr-only">
            Message
          </label>
          <textarea
            id={`support-draft-${viewer}`}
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
            placeholder={placeholder}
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
