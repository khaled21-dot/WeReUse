import { Camera } from 'lucide-react';

const TIPS = [
  'The whole front of the card, flat and straight, filling most of the photo',
  'Good light, with no glare or shadow over the text',
  'Sharp and in focus: your name, ID number and the barcode must be easy to read',
  'Your real card, not a screenshot, photocopy or edited image',
];

/** What makes an ID card photo WeReUse AI Assistant can read (shown next to the upload box) */
export default function IdPhotoTips() {
  return (
    <div className="mb-3 rounded-xl border border-blue-200 bg-blue-50 p-4" role="note" aria-labelledby="id-tips-title">
      <p id="id-tips-title" className="inline-flex items-center gap-2 font-semibold text-ink">
        <Camera className="h-4 w-4 shrink-0 text-blue-600" aria-hidden="true" />
        Please upload a clear photo of your ID card
      </p>
      <p className="mt-1 text-sm text-ink-soft">WeReUse AI Assistant reads your card to verify you. A clear photo gets you approved in about a minute; a blurry one has to wait for an admin.</p>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-ink-soft marker:text-blue-600">
        {TIPS.map((tip) => (
          <li key={tip}>{tip}</li>
        ))}
      </ul>
    </div>
  );
}
