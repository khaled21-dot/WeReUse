import { useEffect, useId, useRef, useState } from 'react';
import Cropper from 'react-easy-crop';
import { Loader2, RotateCw, ZoomIn, ZoomOut } from 'lucide-react';

/**
 * Draws the chosen part of a photo into a new JPEG file (at most `maxSize` pixels on the longest side).
 * `area` is in the photo's own pixels, as react-easy-crop reports it. Browsers apply the phone's EXIF
 * rotation when they decode the photo, so the crop matches what the student saw.
 */
export async function cropToFile(file, area, rotation = 0, maxSize = 1600, name = 'photo.jpg') {
  const bitmap = await createImageBitmap(file);
  // the rotated photo first (only quarter turns), then the chosen area of it
  const turned = rotation % 180 !== 0;
  const rotated = document.createElement('canvas');
  rotated.width = turned ? bitmap.height : bitmap.width;
  rotated.height = turned ? bitmap.width : bitmap.height;
  const rctx = rotated.getContext('2d');
  rctx.translate(rotated.width / 2, rotated.height / 2);
  rctx.rotate((rotation * Math.PI) / 180);
  rctx.drawImage(bitmap, -bitmap.width / 2, -bitmap.height / 2);
  bitmap.close?.();

  const scale = Math.min(1, maxSize / Math.max(area.width, area.height));
  const out = document.createElement('canvas');
  out.width = Math.max(1, Math.round(area.width * scale));
  out.height = Math.max(1, Math.round(area.height * scale));
  const ctx = out.getContext('2d');
  ctx.fillStyle = '#fff'; // a transparent PNG gets a white background in the JPEG
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.drawImage(rotated, area.x, area.y, area.width, area.height, 0, 0, out.width, out.height);
  const blob = await new Promise((resolve) => out.toBlob(resolve, 'image/jpeg', 0.9));
  if (!blob) throw new Error('Could not crop the photo');
  return new File([blob], name.replace(/\.(png|jpe?g)$/i, '') + '.jpg', { type: 'image/jpeg', lastModified: Date.now() });
}

const ASPECTS = [
  { label: '4:3', value: 4 / 3 },
  { label: 'Square', value: 1 },
  { label: '3:4', value: 3 / 4 },
  { label: '16:9', value: 16 / 9 },
];

/**
 * Crop a photo before it is uploaded: drag to move, zoom (slider, buttons, mouse wheel or pinch) and turn it.
 *   round      - a circle guide and a fixed square (profile photos)
 *   aspect     - the starting shape; listing photos can switch between 4:3, square, 3:4 and 16:9
 *   onDone(file) gets the cropped JPEG; onKeep() keeps the photo as it is; onCancel() closes without a change.
 */
export default function PhotoCropDialog({ file, round = false, aspect: startAspect = round ? 1 : 4 / 3, maxSize = 1600, title = 'Crop the photo', doneLabel = 'Use cropped photo', onDone, onKeep, onCancel, keepLabel = 'Keep as is', step }) {
  const [url, setUrl] = useState(null);
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [aspect, setAspect] = useState(startAspect);
  const [area, setArea] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const titleId = useId();
  const zoomId = useId();
  const boxRef = useRef(null);

  useEffect(() => {
    const u = URL.createObjectURL(file);
    setUrl(u);
    setCrop({ x: 0, y: 0 });
    setZoom(1);
    setRotation(0);
    setAspect(startAspect);
    setError('');
    return () => URL.revokeObjectURL(u);
  }, [file, startAspect]);

  const cancelRef = useRef(onCancel);
  cancelRef.current = onCancel;
  useEffect(() => {
    boxRef.current?.focus(); // the Use button is still disabled until the photo has loaded
    const onKey = (e) => e.key === 'Escape' && cancelRef.current();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const finish = async () => {
    if (!area) return;
    setBusy(true);
    setError('');
    try {
      onDone(await cropToFile(file, area, rotation, maxSize, file.name || 'photo.jpg'));
    } catch {
      setError('This photo could not be cropped. You can keep it as it is.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-scrim/70 p-3 sm:p-6" role="presentation">
      <div ref={boxRef} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={titleId} className="flex max-h-full w-full max-w-xl flex-col overflow-hidden rounded-2xl bg-surface shadow-pop outline-none">
        <div className="flex items-baseline justify-between gap-3 border-b border-line px-5 py-3">
          <h2 id={titleId} className="text-base font-bold">
            {title}
          </h2>
          {step && <span className="text-xs text-ink-faint">{step}</span>}
        </div>

        <div className="relative h-[min(60vh,26rem)] bg-[#111]">
          {url && (
            <Cropper
              image={url}
              crop={crop}
              zoom={zoom}
              rotation={rotation}
              aspect={aspect}
              cropShape={round ? 'round' : 'rect'}
              showGrid={!round}
              minZoom={1}
              maxZoom={4}
              zoomSpeed={0.2}
              onCropChange={setCrop}
              onZoomChange={setZoom}
              onCropComplete={(_, pixels) => setArea(pixels)}
            />
          )}
        </div>

        <div className="space-y-3 px-5 py-4">
          <div className="flex items-center gap-3">
            <button type="button" onClick={() => setZoom((z) => Math.max(1, +(z - 0.25).toFixed(2)))} className="rounded-lg p-1.5 text-ink-soft hover:bg-ink/5" aria-label="Zoom out">
              <ZoomOut className="h-5 w-5" aria-hidden="true" />
            </button>
            <label htmlFor={zoomId} className="sr-only">
              Zoom
            </label>
            <input id={zoomId} type="range" min={1} max={4} step={0.05} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} className="flex-1 accent-blue-600" />
            <button type="button" onClick={() => setZoom((z) => Math.min(4, +(z + 0.25).toFixed(2)))} className="rounded-lg p-1.5 text-ink-soft hover:bg-ink/5" aria-label="Zoom in">
              <ZoomIn className="h-5 w-5" aria-hidden="true" />
            </button>
            <button type="button" onClick={() => setRotation((r) => (r + 90) % 360)} className="rounded-lg p-1.5 text-ink-soft hover:bg-ink/5" aria-label="Turn the photo" title="Turn">
              <RotateCw className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>

          {!round && (
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Shape">
              {ASPECTS.map((a) => (
                <button
                  key={a.label}
                  type="button"
                  onClick={() => setAspect(a.value)}
                  aria-pressed={aspect === a.value}
                  className={`rounded-full border px-3 py-1 text-xs font-semibold ${aspect === a.value ? 'border-blue-600 bg-blue-600 text-white' : 'border-line text-ink-soft hover:border-blue-300'}`}
                >
                  {a.label}
                </button>
              ))}
            </div>
          )}

          <p className="text-xs text-ink-faint">Drag the photo to move it. Zoom with the slider, the mouse wheel or two fingers.</p>
          {error && (
            <p className="text-sm font-semibold text-coral-800" role="alert">
              {error}
            </p>
          )}

          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" onClick={onCancel} disabled={busy} className="btn btn-ghost">
              Cancel
            </button>
            {onKeep && (
              <button type="button" onClick={onKeep} disabled={busy} className="btn btn-secondary">
                {keepLabel}
              </button>
            )}
            <button type="button" onClick={finish} disabled={busy || !area} className="btn btn-primary">
              {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              {doneLabel}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
