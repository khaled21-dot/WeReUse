import { useEffect, useId, useRef, useState } from 'react';
import { X } from 'lucide-react';
import Avatar from './chat/Avatar';
import { avatarUrl } from '../utils/listings';

/**
 * A profile photo that opens full size when clicked. Close the view with the X, Esc or a click outside
 * the photo. People without a photo just show their initials (nothing to open).
 */
export default function ProfilePhoto({ name, src, size = 'xl', className = '', tone }) {
  const [open, setOpen] = useState(false);
  const [broken, setBroken] = useState(false);
  const titleId = useId();
  const closeRef = useRef(null);
  const openerRef = useRef(null);

  useEffect(() => setBroken(false), [src]);
  useEffect(() => {
    if (!open) return undefined;
    closeRef.current?.focus();
    const onKey = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('keydown', onKey);
    const opener = openerRef.current;
    return () => {
      document.removeEventListener('keydown', onKey);
      opener?.focus();
    };
  }, [open]);

  if (!src || broken) return <Avatar name={name} src={src} size={size} className={className} tone={tone} />;
  const url = /^(blob:|data:|https?:|\/)/.test(src) ? src : avatarUrl(src);

  return (
    <>
      <button
        ref={openerRef}
        type="button"
        onClick={() => setOpen(true)}
        className="shrink-0 cursor-zoom-in rounded-full transition hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
        aria-label={`View ${name}'s profile photo`}
      >
        <Avatar name={name} src={src} size={size} className={className} tone={tone} />
      </button>

      {open && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center bg-scrim/80 p-4" onClick={() => setOpen(false)} role="presentation">
          <div role="dialog" aria-modal="true" aria-labelledby={titleId} className="relative flex max-h-full flex-col items-center" onClick={(e) => e.stopPropagation()}>
            <h2 id={titleId} className="sr-only">
              {name}&apos;s profile photo
            </h2>
            <img
              src={url}
              alt={`${name}'s profile photo`}
              onError={() => {
                setBroken(true);
                setOpen(false);
              }}
              className="max-h-[80vh] w-[min(80vw,32rem)] rounded-2xl bg-paper object-contain shadow-pop"
            />
            <p className="mt-3 text-sm font-semibold text-white">{name}</p>
            <button
              ref={closeRef}
              type="button"
              onClick={() => setOpen(false)}
              className="absolute -right-3 -top-3 rounded-full bg-surface p-2 text-ink shadow-pop hover:bg-paper"
              aria-label="Close photo"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
    </>
  );
}
