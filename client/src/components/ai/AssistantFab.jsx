import { useEffect, useId, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowRight, ImageOff, Maximize2, Minimize2, SendHorizontal, Trash2, X } from 'lucide-react';
import { aiApi } from '../../api';
import { parseApiError } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { CONDITION_LABELS, imageUrl, priceLabel } from '../../utils/listings';
import { HIDDEN_ON, sellFabShown } from '../SellFab';
import ReUseAiMark from './ReUseAiMark';
import { PHONE, useActiveOverlay, useMediaQuery, useOverlay, useScrollLock } from '../../utils/overlay';
import { AI_NAME } from './PriceInsight';

const STARTERS = ['Find a used laptop under 30k', 'Free books', 'How do I get verified?', 'How does payment work?'];
const MAX_LENGTH = 300;
const EXPANDED_KEY = 'wereuse:assistantExpanded'; // the student's size choice, kept between visits
const MAX_INPUT_HEIGHT = 140; // px: the message box grows with the text up to about 6 lines

/** "Today", "Yesterday" or "Mon, 7 Dec" - the date line above each day's messages */
function dayLabel(date) {
  const d = new Date(date);
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return 'Today';
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
}

const savedExpanded = () => {
  try {
    return localStorage.getItem(EXPANDED_KEY) === '1';
  } catch {
    return false;
  }
};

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
function AssistantMessage({ m, onLink, onSuggestion, busy, wide = false }) {
  return (
    <div className="flex items-start gap-2">
      <ReUseAiMark className="mt-1 h-6 w-6" />
      <div className="min-w-0 flex-1 space-y-2">
        <p className={`whitespace-pre-line rounded-2xl rounded-tl-sm px-3.5 py-2.5 text-sm ${m.error ? 'bg-coral-50 text-coral-800' : 'bg-paper text-ink'}`}>{m.text}</p>
        {m.listings?.length > 0 && (
          <ul className={`grid gap-1.5 ${wide ? 'sm:grid-cols-2' : ''}`} aria-label="Matching items">
            {m.listings.map((l) => (
              <ResultItem key={l.id} listing={l} onOpen={onLink} />
            ))}
          </ul>
        )}
        {m.gone > 0 && (
          <p className="text-xs text-ink-faint">
            {m.gone === 1 ? '1 item from this answer is' : `${m.gone} items from this answer are`} no longer available.
          </p>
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
  const [open, setOpen] = useOverlay('assistant'); // opening it closes the phone menu / notifications
  const otherOverlay = useActiveOverlay();
  const phone = useMediaQuery(PHONE);
  useScrollLock(open && phone); // on a phone the chat fills the screen: the page behind must not scroll
  // the icon turns half a circle each time the chat opens or closes, always the same way round:
  // open = 180°, closed again = 360° (back where it started). Nothing turns when the page loads.
  const [turns, setTurns] = useState(0);
  const wasOpen = useRef(open);
  useEffect(() => {
    if (wasOpen.current === open) return; // the first render (and React's dev double-run) changes nothing
    wasOpen.current = open;
    setTurns((t) => t + 1);
  }, [open]);
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [expanded, setExpanded] = useState(savedExpanded);
  // the saved chat (last 7 days) is loaded the first time the panel opens
  const [saved, setSaved] = useState({ status: 'idle', keepDays: 7 });
  const [confirmClear, setConfirmClear] = useState(false);
  const panelId = useId();
  const titleId = useId();
  const inputRef = useRef(null);
  const buttonRef = useRef(null);
  const listRef = useRef(null);
  const nextId = useRef(0);
  const loadedFor = useRef(null); // the account whose saved chat was requested

  // a different account (or logging out) starts a new conversation
  const userId = user?.id;
  useEffect(() => {
    setMessages([]);
    setOpen(false);
    setSaved({ status: 'idle', keepDays: 7 });
    setConfirmClear(false);
    loadedFor.current = null;
  }, [userId]);

  useEffect(() => {
    if (!open || !userId || loadedFor.current === userId) return;
    loadedFor.current = userId;
    let active = true;
    let done = false;
    setSaved((v) => ({ ...v, status: 'loading' }));
    aiApi
      .history()
      .then(({ data }) => {
        done = true;
        if (!active || loadedFor.current !== userId) return;
        const old = data.data.messages || [];
        // anything typed while it was loading stays after the saved chat
        setMessages((list) => [...old, ...list.filter((m) => m.local)]);
        setSaved({ status: 'ready', keepDays: data.data.keepDays || 7 });
      })
      .catch(() => {
        done = true;
        if (active && loadedFor.current === userId) setSaved((v) => ({ ...v, status: 'error' }));
      });
    return () => {
      active = false;
      // closed before it arrived: load it again next time the panel opens
      if (!done && loadedFor.current === userId) {
        loadedFor.current = null;
        setSaved((v) => ({ ...v, status: 'idle' }));
      }
    };
  }, [open, userId]);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  // the message box grows with what is typed (and shrinks again after sending)
  useEffect(() => {
    const box = inputRef.current;
    if (!box) return;
    box.style.height = 'auto';
    box.style.height = `${Math.min(box.scrollHeight, MAX_INPUT_HEIGHT)}px`;
  }, [draft, open]);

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

  const add = (m) => setMessages((list) => [...list, { id: `local-${(nextId.current += 1)}`, local: true, createdAt: new Date().toISOString(), ...m }]);

  const clearChat = async () => {
    try {
      await aiApi.clearHistory();
      setMessages([]);
    } catch (err) {
      add({ from: 'ai', error: true, text: parseApiError(err).message || 'Could not clear the chat. Please try again.' });
    } finally {
      setConfirmClear(false);
      inputRef.current?.focus();
    }
  };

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

  const toggleSize = () => {
    setExpanded((v) => {
      try {
        localStorage.setItem(EXPANDED_KEY, v ? '0' : '1');
      } catch {
        /* private mode: just for this visit */
      }
      return !v;
    });
    inputRef.current?.focus();
  };

  // normal: a chat-sized box. Expanded: most of the screen (on a phone, the whole width and height).
  const room = raised ? '11rem' : '7.5rem'; // space for the round buttons below the panel
  // expanded: from just below the navbar (4rem + its 3px line) down to the round buttons
  // (dvh = the height that is really visible, without the phone browser's address bar)
  const size = phone
    ? // phones: the whole screen, like a chat app (it has its own close button; the keyboard pushes the box up)
      { cls: 'inset-0 h-[100dvh] w-full rounded-none border-0', style: { paddingBottom: 'env(safe-area-inset-bottom)', paddingTop: 'env(safe-area-inset-top)' } }
    : expanded
      ? { cls: `right-6 w-[min(52rem,calc(100vw-3rem))] ${raised ? 'bottom-[10rem]' : 'bottom-24'}`, style: { height: `calc(100dvh - ${room} - 4.75rem)` } }
      : { cls: `right-6 w-[26rem] ${raised ? 'bottom-[10rem]' : 'bottom-24'}`, style: { maxHeight: `min(40rem, calc(100dvh - ${room} - 4.75rem))` } }; // never over the navbar

  return (
    <>
      {open && (
        <section
          id={panelId}
          role="dialog"
          aria-labelledby={titleId}
          data-size={expanded ? 'expanded' : 'normal'}
          aria-modal={phone ? 'true' : undefined}
          className={`fixed flex flex-col overflow-hidden bg-surface ${phone ? 'z-[80]' : 'z-[61] rounded-2xl border border-line shadow-pop transition-[width,height] duration-200'} ${size.cls}`}
          style={size.style}
        >
          <header className="flex items-center gap-2.5 border-b border-line px-4 py-3">
            <ReUseAiMark className="h-7 w-7" />
            <div className="min-w-0 flex-1">
              <h2 id={titleId} className="truncate text-sm font-bold text-ink">
                {AI_NAME}
              </h2>
              <p className="text-xs text-ink-soft">Finds items and answers questions</p>
            </div>
            {messages.some((m) => !m.error) && (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                aria-label="Clear chat"
                title="Clear chat"
                className="rounded-lg p-1.5 text-ink-soft hover:bg-ink/5 hover:text-coral-700"
              >
                <Trash2 className="h-[18px] w-[18px]" aria-hidden="true" />
              </button>
            )}
            {!phone && (
            <button
              type="button"
              onClick={toggleSize}
              aria-label={expanded ? 'Make the chat smaller' : 'Make the chat bigger'}
              title={expanded ? 'Smaller' : 'Bigger'}
              aria-pressed={expanded}
              className="rounded-lg p-1.5 text-ink-soft hover:bg-ink/5 hover:text-ink"
            >
              {expanded ? <Minimize2 className="h-[18px] w-[18px]" aria-hidden="true" /> : <Maximize2 className="h-[18px] w-[18px]" aria-hidden="true" />}
            </button>
            )}
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                buttonRef.current?.focus();
              }}
              aria-label={`Close the ${AI_NAME} chat`}
              className="rounded-lg p-1.5 text-ink-soft hover:bg-ink/5 hover:text-ink"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </header>

          {confirmClear && (
            <div className="flex flex-wrap items-center gap-2 border-b border-line bg-coral-50 px-4 py-2.5 text-sm text-coral-800" role="alertdialog" aria-label="Clear chat">
              <span className="flex-1">Delete this whole chat now?</span>
              <button type="button" onClick={clearChat} className="btn btn-danger px-3 py-1 text-xs">
                Delete
              </button>
              <button type="button" onClick={() => setConfirmClear(false)} className="btn btn-secondary px-3 py-1 text-xs">
                Cancel
              </button>
            </div>
          )}

          <div ref={listRef} className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-4 py-4" aria-live="polite">
            <p className="text-center text-[11px] text-ink-faint">Your chat is kept for {saved.keepDays} days, then deleted automatically.</p>
            <AssistantMessage
              m={{
                text: `Hi${fullName ? ` ${fullName}` : ''}! I am ${AI_NAME}. Describe what you are looking for - for example "a calculator for engineering under 1500" - and I will find it. You can also ask me how WeReUse works.`,
                suggestions: messages.length ? [] : STARTERS,
              }}
              onLink={onLink}
              onSuggestion={send}
              busy={busy}
            />
            {saved.status === 'loading' && (
              <p className="text-center text-xs text-ink-soft" role="status">
                Loading your earlier chat…
              </p>
            )}
            {saved.status === 'error' && <p className="text-center text-xs text-ink-soft">Your earlier chat could not be loaded.</p>}
            {messages.map((m, i) => {
              const day = m.createdAt ? dayLabel(m.createdAt) : null;
              const newDay = day && (i === 0 || !messages[i - 1].createdAt || dayLabel(messages[i - 1].createdAt) !== day);
              return (
                <div key={m.id} className="space-y-3">
                  {newDay && (
                    <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wide text-ink-faint">
                      <span className="h-px flex-1 bg-line" aria-hidden="true" />
                      {day}
                      <span className="h-px flex-1 bg-line" aria-hidden="true" />
                    </p>
                  )}
                  {m.from === 'me' ? (
                    <div className="flex justify-end">
                      <p className="max-w-[85%] whitespace-pre-line break-words rounded-2xl rounded-tr-sm bg-blue-600 px-3.5 py-2.5 text-sm text-white">{m.text}</p>
                    </div>
                  ) : (
                    <AssistantMessage m={m} onLink={onLink} onSuggestion={send} busy={busy} wide={expanded} />
                  )}
                </div>
              );
            })}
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
            className="flex items-end gap-2 border-t border-line p-3"
          >
            <label htmlFor={`${panelId}-input`} className="sr-only">
              Ask {AI_NAME}
            </label>
            {/* Enter sends; Shift+Enter starts a new line. The box grows with the text. */}
            <textarea
              id={`${panelId}-input`}
              ref={inputRef}
              rows={1}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  send(draft);
                }
              }}
              maxLength={MAX_LENGTH}
              placeholder="Describe an item or ask a question…"
              autoComplete="off"
              className="input max-h-[140px] resize-none overflow-y-auto py-2 text-sm leading-5"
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
        className={`fixed right-5 z-[60] h-14 w-14 ${otherOverlay === 'menu' ? 'hidden' : 'flex'} items-center justify-center rounded-full border border-line bg-surface shadow-lg shadow-blue-900/20 transition hover:scale-105 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-300 active:scale-95 sm:right-6 ${
          raised ? 'bottom-[5.25rem] sm:bottom-[5.75rem]' : 'bottom-5 sm:bottom-6'
        }`}
        style={{ marginBottom: 'env(safe-area-inset-bottom)' }}
      >
        {/* the mark's ring spans about 19 of its 24 units: drawn at 64px it fills the 56px circle (about 51px) */}
        <ReUseAiMark
          className="pointer-events-none h-16 w-16 max-w-none transition-transform duration-500 ease-out motion-reduce:transition-none"
          style={{ transform: `rotate(${turns * 180}deg)` }}
        />
      </button>
    </>
  );
}
