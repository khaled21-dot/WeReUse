import { Link } from 'react-router-dom';
import { ArrowRight, MapPin, MessageCircleMore, ShieldCheck, UserCheck, Wallet } from 'lucide-react';
import ReUseAiMark from '../components/ai/ReUseAiMark';
import { useAuth } from '../context/AuthContext';
import { homeFor } from '../utils/format';

const FEATURES = [
  { icon: ShieldCheck, tone: 'bg-blue-50 text-blue-700', title: 'Students only', text: 'Every member has shown a real university ID. Nobody posts or chats before that.' },
  { icon: MessageCircleMore, tone: 'bg-green-50 text-green-700', title: 'Private, encrypted chat', text: 'Messages are end-to-end encrypted: only you and the other student can read them.' },
  { icon: ReUseAiMark, tone: 'bg-blue-50 text-blue-700', title: 'Fair prices', text: 'WeReUse AI Assistant compares an item with similar ones and suggests a fair price range.' },
  { icon: MapPin, tone: 'bg-green-50 text-green-700', title: 'Pickup map', text: 'Choose where to meet on a map of Bangladesh, down to the exact gate.' },
  { icon: Wallet, tone: 'bg-blue-50 text-blue-700', title: 'Demo wallet', text: 'Try paying in a chat or with Buy now, using demo money with no real value.' },
  { icon: UserCheck, tone: 'bg-green-50 text-green-700', title: 'Safe accounts', text: 'Student ID check at sign-up, login locks after wrong passwords, and admins who act on reports.' },
];

export default function Home() {
  const { user } = useAuth();

  return (
    <>
      <section className="relative overflow-hidden border-b border-line bg-brand-soft">
        <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 py-14 sm:px-6 lg:grid-cols-[1.2fr_1fr] lg:py-24">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1 text-[13px] font-semibold text-ink-soft shadow-card">
              <span className="h-2 w-2 rounded-full bg-green-400" aria-hidden="true" />
              For students only
            </p>
            <h1 className="mt-5 text-4xl font-bold leading-[1.08] sm:text-5xl lg:text-[3.5rem]">
              Someone on campus needs what <span className="text-blue-600">you're not using.</span>
            </h1>
            <p className="mt-5 max-w-xl text-lg text-ink-soft">
              WeReUse is a student-only marketplace. Sell, swap or give away books, gadgets and hostel gear, and deal with people who have shown
              a real university ID.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              {user ? (
                <Link to={homeFor(user)} className="btn btn-primary px-6 py-3 text-base">
                  Go to my {user.role === 'admin' ? 'verification queue' : 'dashboard'}
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              ) : (
                <>
                  <Link to="/register" className="btn btn-primary px-6 py-3 text-base">
                    Create your account
                  </Link>
                  <Link to="/login" className="btn btn-secondary px-6 py-3 text-base">
                    Log in
                  </Link>
                </>
              )}
            </div>
          </div>

          <div className="relative mx-auto w-full max-w-xs sm:max-w-sm" aria-hidden="true">
            <div className="absolute inset-6 rounded-full bg-brand opacity-20 blur-3xl" />
            {/* the transparent logo fills the whole circle, no white disc behind it */}
            <img src="/logo.png" alt="" className="relative aspect-square h-full w-full object-contain drop-shadow-xl" />
          </div>
        </div>
      </section>

      <section aria-labelledby="trust-title">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <p className="eyebrow">Why WeReUse</p>
          <h2 id="trust-title" className="mt-2 max-w-2xl text-3xl font-bold">
            Built so you can trust the person on the other side
          </h2>
          <ul className="mt-10 grid gap-x-8 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map(({ icon: Icon, tone, title, text }) => (
              <li key={title} className="flex gap-4">
                <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-lg ${tone}`}>
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </span>
                <div>
                  <h3 className="text-base">{title}</h3>
                  <p className="mt-1 text-[15px] text-ink-soft">{text}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </>
  );
}
