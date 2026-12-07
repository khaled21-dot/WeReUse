import { Lock, Recycle, ShieldCheck } from 'lucide-react';
import { LogoMark, Wordmark } from './Logo';

const POINTS = [
  { icon: ShieldCheck, tone: 'bg-blue-50 text-blue-700', title: 'Verified students only', text: 'ReUse AI checks every university ID card before anyone can post or chat.' },
  { icon: Lock, tone: 'bg-green-50 text-green-700', title: 'Private by design', text: 'Your ID photo is never public, and chats are end-to-end encrypted.' },
  { icon: Recycle, tone: 'bg-blue-50 text-blue-700', title: 'Reuse beats waste', text: 'Sell, swap or give away things you no longer need.' },
];

export default function AuthLayout({ title, subtitle, children, footer }) {
  return (
    <div className="grid min-h-[calc(100vh-4rem-3px)] lg:grid-cols-[5fr_7fr]">
      <aside className="relative hidden overflow-hidden border-r border-line bg-brand-soft p-12 lg:flex lg:flex-col lg:justify-between">
        {/* the logo, very large and faint, as a background */}
        <img src="/logo.png" alt="" aria-hidden="true" className="pointer-events-none absolute -bottom-24 -right-24 w-[26rem] opacity-[0.07]" />
        <div className="relative">
          <div className="flex items-center gap-3">
            <LogoMark size={52} />
            <Wordmark className="text-2xl" />
          </div>
          <p className="mt-10 max-w-md text-4xl font-bold leading-[1.12] tracking-tight text-ink">Trade with students you can trust.</p>
          <p className="mt-4 max-w-md text-lg text-ink-soft">A campus-only marketplace for Daffodil International University. Everyone here has shown a real student ID.</p>
        </div>
        <ul className="relative mt-12 space-y-5">
          {POINTS.map(({ icon: Icon, tone, title: t, text }) => (
            <li key={t} className="flex gap-3.5">
              <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${tone}`}>
                <Icon className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <p className="font-semibold text-ink">{t}</p>
                <p className="text-sm text-ink-soft">{text}</p>
              </div>
            </li>
          ))}
        </ul>
      </aside>

      <div className="flex items-start justify-center bg-surface px-5 py-10 sm:px-10 lg:items-center lg:py-14">
        <div className="w-full max-w-lg">
          <h1 className="text-3xl font-bold">{title}</h1>
          <p className="mt-2 text-ink-soft">{subtitle}</p>
          <div className="mt-8">{children}</div>
          {footer && <p className="mt-6 text-center text-sm text-ink-soft">{footer}</p>}
        </div>
      </div>
    </div>
  );
}
