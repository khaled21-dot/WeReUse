import { useEffect, useId, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowRight, ImageOff, SendHorizontal, X } from 'lucide-react';
import { aiApi } from '../../api';
import { parseApiError } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { CONDITION_LABELS, imageUrl, priceLabel } from '../../utils/listings';
import { HIDDEN_ON, sellFabShown } from '../SellFab';
import ReUseAiMark from './ReUseAiMark';
import { AI_NAME } from './PriceInsight';

const STARTERS = ['Find a used laptop under 30k', 'Free books', 'How do I get verified?', 'How does payment work?'];
const MAX_LENGTH = 300;

/** One item in an answer: photo, title, price and condition - opens the item page. */
function ResultItem({ listing, onOpen }) {
  const cover = listing.images[0];
  return (
    <li>
      <Link
        to={`/listings/${listing.id}`}
        onClick={onOpen}
        className="flex items-center gap-3 rounded-lg border border-line bg-surface p-2 transition hover:border-blue-300 hover:bg-blue-50/40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-500"
      >
        <span className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-md bg-paper">
          {cover ? <img src={imageUrl(cover)} alt="" loading="lazy" className="h-full w-full object-cover" /> : <ImageOff className="h-5 w-5 text-ink-faint" aria-hidden="true" />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold text-ink">{listing.title}</span>
          <span className="block text-xs text-ink-soft">
            <span className="font-semibold text-ink">{priceLabel(listing)}</span> · {CONDITION_LABELS[listing.condition] || listing.condition}
          </span>
        </span>
      </Link>
    </li>
  );
}

/** A message from the assistant: text, then items and/or links. */
function AssistantMessage({ m, onLink, onSuggestion, busy }) {
  return (
    <div className="flex items-start gap-2">
      <ReUseAiMark className="mt-1 h-6 w-6" />
      <div className="min-w-0 flex-1 space-y-2">
        <p className={`whitespace-pre-line rounded-2xl rounded-tl-sm px-3.5 py-2.5 text-sm ${m.error ? 'bg-coral-50 text-coral-800' : 'bg-paper text-ink'}`}>{m.text}</p>
        {m.listings?.length > 0 && (
          <ul className="space-y-1.5" aria-label="Matching items">
            {m.listings.map((l) => (
              <ResultItem key={l.id} listing={l} onOpen={onLink} />
            ))}
          </ul>
        )}
        {(m.browseLink && m.total > (m.listings?.length || 0)) || m.links?.length ? (
          <div className="flex flex-wrap gap-1.5">
            {m.browseLink && m.total > (m.listings?.length || 0) && (
              <Link to={m.browseLink} onClick={onLink} className="inline-flex items-center gap-1 rounded-full bg-blue-600 px-3 py-1 text-xs font-semibold text-white hover:bg-blue-700">
                See all {m.total} results <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            )}
            {(m.links || [])
              .filter((l) => typeof l.to === 'string' && l.to.startsWith('/') && !l.to.startsWith('//'))
              .map((l) => (
                <Link key={l.to} to={l.to} onClick={onLink} className="inline-flex items-center gap-1 rounded-full border border-blue-200 px-3 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-50">
                  {l.label} <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              ))}
          </div>
        ) : null}
        {m.suggestions?.length > 0 && <Suggestions items={m.suggestions} onPick={onSuggestion} disabled={busy} />}
      </div>
    </div>
  );
}

function Suggestions({ items, onPick, disabled }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {items.map((s) => (
        <button
          key={s}
          type="button"
          disabled={disabled}
          onClick={() => onPick(s)}
          className="rounded-full border border-line bg-surface px-3 py-1 text-xs font-medium text-ink-soft transition hover:border-blue-300 hover:text-blue-700 disabled:opacity-50"
        >
          {s}
        </button>
      ))}
    </div>
  );
}

/**
 * The floating WeReUse AI Assistant button (above the "+"), and its chat panel: describe an item to find it,
 * or ask how WeReUse works. Answers come from the server (POST /api/ai/assistant).
 */
export default function AssistantFab() {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const panelId = useId();
  const titleId = useId();
  const inputRef = useRef(null);
  const buttonRef = useRef(null);
  const listRef = useRef(null);
  const nextId = useRef(0);

  // a different account (or logging out) starts a new conversation
  const userId = user?.id;
  useEffect(() => {
    setMessages([]);
    setOpen(false);
  }, [userId]);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  useEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [messages, busy]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  if (!user || user.mustChangePassword || HIDDEN_ON.some((re) => re.test(pathname))) return null;
  const raised = sellFabShown(user, pathname); // sit above the "+"

  const add = (m) => setMessages((list) => [...list, { id: (nextId.current += 1), ...m }]);

  const send = async (text) => {
    const message = text.trim().slice(0, MAX_LENGTH);
    if (!message || busy) return;
    add({ from: 'me', text: message });
    setDraft('');
    setBusy(true);
    try {
      const { data } = await aiApi.ask(message);
      const d = data.data;
      add({ from: 'ai', text: d.reply, listings: d.listings, total: d.total, browseLink: d.browseLink, links: d.links, suggestions: d.suggestions });
    } catch (err) {
      add({ from: 'ai', error: true, text: parseApiError(err).message || 'Something went wrong. Please try again.' });
    } finally {
      setBusy(false);
      inputRef.current?.focus();
    }
  };

  // on a phone the panel covers the page: close it when a result is opened
  const onLink = () => {
    if (typeof window !== 'undefined' && window.innerWidth < 640) setOpen(false);
  };

  const fullName = (user.name || '').trim().replace(/\s+/g, ' '); // greet by the full name

  return (
    <>
      {open && (
        <section
          id={panelId}
          role="dialog"
          aria-labelledby={titleId}
          className={`fixed right-3 z-[61] flex w-[calc(100vw-1.5rem)] flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-pop sm:right-6 sm:w-96 ${
            raised ? 'bottom-[9.25rem] sm:bottom-[10rem]' : 'bottom-[5.5rem] sm:bottom-24'
          }`}
          style={{ maxHeight: raised ? 'min(36rem, calc(100vh - 11rem))' : 'min(36rem, calc(100vh - 7.5rem))' }}
        >
          <header className="flex items-center gap-2.5 border-b border-line px-4 py-3">
            <ReUseAiMark className="h-7 w-7" />
            <div className="min-w-0 flex-1">
              <h2 id={titleId} className="truncate text-sm font-bold text-ink">
                {AI_NAME}
              </h2>
              <p className="text-xs text-ink-soft">Finds items and answers questions</p>
            </div>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                buttonRef.current?.focus();
              }}
              aria-label="Close the assistant"
              className="rounded-lg p-1.5 text-ink-soft hover:bg-ink/5 hover:text-ink"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </header>

          <div ref={listRef} className="flex-1 space-y-3 overflow-y-auto px-4 py-4" aria-live="polite">
            <AssistantMessage
              m={{
                text: `Hi${fullName ? ` ${fullName}` : ''}! I am ${AI_NAME}. Describe what you are looking for - for example "a calculator for engineering under 1500" - and I will find it. You can also ask me how WeReUse works.`,
                suggestions: messages.length ? [] : STARTERS,
              }}
              onLink={onLink}
              onSuggestion={send}
              busy={busy}
            />
            {messages.map((m) =>
              m.from === 'me' ? (
                <div key={m.id} className="flex justify-end">
                  <p className="max-w-[85%] whitespace-pre-line break-words rounded-2xl rounded-tr-sm bg-blue-600 px-3.5 py-2.5 text-sm text-white">{m.text}</p>
                </div>
              ) : (
                <AssistantMessage key={m.id} m={m} onLink={onLink} onSuggestion={send} busy={busy} />
              )
            )}
            {busy && (
              <div className="flex items-center gap-2 text-sm text-ink-soft" role="status">
                <ReUseAiMark className="h-6 w-6 animate-pulse" />
                Thinking…
              </div>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              send(draft);
            }}
            className="flex items-center gap-2 border-t border-line p-3"
          >
            <label htmlFor={`${panelId}-input`} className="sr-only">
              Ask {AI_NAME}
            </label>
            <input
              id={`${panelId}-input`}
              ref={inputRef}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              maxLength={MAX_LENGTH}
              placeholder="Describe an item or ask a question…"
              autoComplete="off"
              className="input py-2 text-sm"
            />
            <button type="submit" disabled={busy || !draft.trim()} aria-label="Send" className="btn btn-primary shrink-0 px-3 py-2">
              <SendHorizontal className="h-4 w-4" aria-hidden="true" />
            </button>
          </form>
        </section>
      )}

      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={open ? `Close ${AI_NAME}` : `Ask ${AI_NAME}`}
        title={AI_NAME}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        className={`fixed right-5 z-[60] flex h-14 w-14 items-center justify-center rounded-full border border-line bg-surface shadow-lg shadow-blue-900/20 transition hover:scale-105 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-300 active:scale-95 sm:right-6 ${
          raised ? 'bottom-[5.25rem] sm:bottom-[5.75rem]' : 'bottom-5 sm:bottom-6'
        }`}
        style={{ marginBottom: 'env(safe-area-inset-bottom)' }}
      >
        {open ? <X className="h-6 w-6 text-ink-soft" aria-hidden="true" /> : <ReUseAiMark className="h-9 w-9" />}
      </button>
    </>
  );
}
