import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Clock, Loader2, Mail, MapPin, MessageCircle, Pencil, Phone } from 'lucide-react';
import TextField from '../components/TextField';
import Alert from '../components/Alert';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { siteApi } from '../api';
import { parseApiError } from '../api/client';

const EMPTY_CONTACT = { email: '', phone: '', address: '', hours: '', note: '' };

/** The About + Contact text (one record for both pages), and saving it (admins) */
function useSiteInfo() {
  const [info, setInfo] = useState(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    siteApi
      .get()
      .then((res) => alive && setInfo(res.data.data))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, []);
  return { info, setInfo, failed };
}

function PageShell({ title, intro, children }) {
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <h1 className="text-3xl font-bold sm:text-4xl">{title}</h1>
      {intro && <p className="mt-2 text-ink-soft">{intro}</p>}
      <div className="mt-8">{children}</div>
    </div>
  );
}

function Loading({ failed }) {
  if (failed) return <Alert variant="error">This page could not be loaded. Please check your connection and try again.</Alert>;
  return (
    <p className="flex items-center gap-2 text-ink-soft" role="status">
      <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> Loading…
    </p>
  );
}

function EditButton({ onClick, what }) {
  return (
    <button type="button" onClick={onClick} className="btn btn-secondary !py-2 text-sm">
      <Pencil className="h-4 w-4" aria-hidden="true" />
      Edit {what}
    </button>
  );
}

/** Saves both pages' text; returns the field errors, or null when it worked */
async function save(info, changes, { setInfo, toast }) {
  try {
    const res = await siteApi.update({ about: info.about, contact: info.contact, ...changes });
    setInfo(res.data.data);
    toast.success(res.data.message);
    return null;
  } catch (err) {
    const parsed = parseApiError(err);
    toast.error(parsed.message);
    return parsed.fieldErrors || {};
  }
}

function SaveButtons({ busy, onCancel }) {
  return (
    <div className="flex flex-wrap gap-2">
      <button type="submit" disabled={busy} className="btn btn-primary">
        {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
        {busy ? 'Saving…' : 'Save'}
      </button>
      <button type="button" onClick={onCancel} disabled={busy} className="btn btn-secondary">
        Cancel
      </button>
    </div>
  );
}

// ---------------- About ----------------

export function AboutPage() {
  const { user } = useAuth();
  const toast = useToast();
  const { info, setInfo, failed } = useSiteInfo();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const isAdmin = user?.role === 'admin';

  const start = () => {
    setDraft(info.about);
    setError('');
    setEditing(true);
  };
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    const errors = await save(info, { about: draft }, { setInfo, toast });
    setBusy(false);
    if (errors) setError(errors.about || '');
    else setEditing(false);
  };

  return (
    <PageShell title="About WeReUse">
      {!info ? (
        <Loading failed={failed} />
      ) : editing ? (
        <form onSubmit={submit} className="space-y-4" aria-label="Edit the About page">
          <div>
            <label htmlFor="about-text" className="label">
              About text
            </label>
            <textarea
              id="about-text"
              rows={12}
              maxLength={5000}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              className="input leading-relaxed"
              aria-invalid={error ? 'true' : 'false'}
              aria-describedby="about-text-hint"
            />
            <p id="about-text-hint" className="mt-1.5 text-[13px] text-ink-faint">
              Leave an empty line between paragraphs. {draft.length}/5000
            </p>
            {error && <p className="mt-1.5 text-[13px] font-medium text-coral-600">{error}</p>}
          </div>
          <SaveButtons busy={busy} onCancel={() => setEditing(false)} />
        </form>
      ) : (
        <>
          <div className="space-y-4 text-[17px] leading-relaxed text-ink">
            {info.about
              .split(/\n\s*\n/)
              .filter((p) => p.trim())
              .map((p, i) => (
                <p key={i} className="whitespace-pre-line break-words">
                  {p.trim()}
                </p>
              ))}
          </div>
          {isAdmin && (
            <div className="mt-8">
              <EditButton onClick={start} what="About page" />
            </div>
          )}
        </>
      )}
    </PageShell>
  );
}

// ---------------- Contact ----------------

const CONTACT_FIELDS = [
  { key: 'email', label: 'Email', type: 'email', autoComplete: 'off', hint: 'Where students can write to you.' },
  { key: 'phone', label: 'Phone', type: 'tel', autoComplete: 'off', hint: 'For example +880 1712-345678.' },
  { key: 'address', label: 'Address', hint: 'For example the office or room on campus.' },
  { key: 'hours', label: 'Office hours', hint: 'For example Sunday-Thursday, 9 am - 5 pm.' },
];

function ContactRow({ icon: Icon, label, children }) {
  return (
    <div className="flex gap-3 rounded-xl border border-line bg-surface p-4">
      <Icon className="mt-0.5 h-5 w-5 shrink-0 text-blue-600" aria-hidden="true" />
      <div className="min-w-0">
        <p className="text-[13px] font-semibold uppercase tracking-wide text-ink-faint">{label}</p>
        <div className="mt-0.5 break-words text-ink">{children}</div>
      </div>
    </div>
  );
}

export function ContactPage() {
  const { user } = useAuth();
  const toast = useToast();
  const { info, setInfo, failed } = useSiteInfo();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(EMPTY_CONTACT);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const isAdmin = user?.role === 'admin';
  const isStudent = user?.role === 'student';

  const start = () => {
    setDraft({ ...EMPTY_CONTACT, ...info.contact });
    setErrors({});
    setEditing(true);
  };
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    const result = await save(info, { contact: draft }, { setInfo, toast });
    setBusy(false);
    if (result) {
      // the server names fields "contact.email" etc.
      setErrors(Object.fromEntries(Object.entries(result).map(([k, v]) => [k.replace(/^contact\./, ''), v])));
    } else {
      setEditing(false);
    }
  };

  const c = info?.contact || EMPTY_CONTACT;
  const hasDetails = Boolean(c.email || c.phone || c.address || c.hours || c.note);

  return (
    <PageShell title="Contact us" intro="Questions about WeReUse, your account or a deal? Get in touch.">
      {!info ? (
        <Loading failed={failed} />
      ) : editing ? (
        <form onSubmit={submit} className="space-y-4" aria-label="Edit the contact details" noValidate>
          <p className="text-sm text-ink-soft">Leave a field empty to hide it from the page.</p>
          {CONTACT_FIELDS.map((f) => (
            <TextField
              key={f.key}
              id={`contact-${f.key}`}
              label={f.label}
              type={f.type || 'text'}
              optional
              autoComplete={f.autoComplete}
              hint={f.hint}
              value={draft[f.key]}
              onChange={(e) => setDraft((d) => ({ ...d, [f.key]: e.target.value }))}
              error={errors[f.key]}
            />
          ))}
          <div>
            <label htmlFor="contact-note" className="label">
              Note<span className="ml-1.5 font-normal text-ink-faint">(optional)</span>
            </label>
            <textarea
              id="contact-note"
              rows={4}
              maxLength={1000}
              value={draft.note}
              onChange={(e) => setDraft((d) => ({ ...d, note: e.target.value }))}
              className="input"
              aria-invalid={errors.note ? 'true' : 'false'}
            />
            {errors.note && <p className="mt-1.5 text-[13px] font-medium text-coral-600">{errors.note}</p>}
          </div>
          <SaveButtons busy={busy} onCancel={() => setEditing(false)} />
        </form>
      ) : (
        <>
          {hasDetails ? (
            <div className="grid gap-3 sm:grid-cols-2">
              {c.email && (
                <ContactRow icon={Mail} label="Email">
                  <a href={`mailto:${c.email}`} className="font-semibold text-blue-600 hover:underline">
                    {c.email}
                  </a>
                </ContactRow>
              )}
              {c.phone && (
                <ContactRow icon={Phone} label="Phone">
                  <a href={`tel:${c.phone.replace(/[^+0-9]/g, '')}`} className="font-semibold text-blue-600 hover:underline">
                    {c.phone}
                  </a>
                </ContactRow>
              )}
              {c.address && (
                <ContactRow icon={MapPin} label="Address">
                  <span className="whitespace-pre-line">{c.address}</span>
                </ContactRow>
              )}
              {c.hours && (
                <ContactRow icon={Clock} label="Office hours">
                  {c.hours}
                </ContactRow>
              )}
              {c.note && <p className="whitespace-pre-line break-words text-ink-soft sm:col-span-2">{c.note}</p>}
            </div>
          ) : (
            <p className="text-ink-soft">Contact details will be added here soon.</p>
          )}
          {isStudent && (
            <div className="mt-6 flex flex-wrap items-center gap-2 rounded-xl border border-line bg-surface p-4 text-sm text-ink-soft">
              <MessageCircle className="h-5 w-5 text-blue-600" aria-hidden="true" />
              You can also message the admin team directly in
              <Link to="/support" className="font-semibold text-blue-600 hover:underline">
                Help
              </Link>
              .
            </div>
          )}
          {isAdmin && (
            <div className="mt-8">
              <EditButton onClick={start} what="contact details" />
            </div>
          )}
        </>
      )}
    </PageShell>
  );
}
