import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import AuthLayout from '../components/AuthLayout';
import TextField from '../components/TextField';
import PasswordField from '../components/PasswordField';
import Alert from '../components/Alert';
import EmailCodeForm from '../components/EmailCodeForm';
import { takeLogoutReason, useAuth } from '../context/AuthContext';
import { useE2EE } from '../context/E2EEContext';
import { useToast } from '../context/ToastContext';
import { parseApiError } from '../api/client';
import { validateEmail } from '../utils/validators';
import { firstName } from '../utils/format';

export default function Login() {
  const { login, verifyLoginCode, resendLoginCode } = useAuth();
  const { unlock } = useE2EE();
  const toast = useToast();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [lockedUntil, setLockedUntil] = useState(null); // too many wrong passwords: logins paused until then
  const [now, setNow] = useState(Date.now());
  const [codeStep, setCodeStep] = useState(null); // admins: { ticket, email, expiresInMinutes, resendAfterSeconds }
  const [logoutReason] = useState(takeLogoutReason); // e.g. "logged out after 30 minutes without activity"

  // the countdown while logins are paused
  useEffect(() => {
    if (!lockedUntil) return undefined;
    const timer = setInterval(() => {
      setNow(Date.now());
      if (Date.now() >= lockedUntil) {
        setLockedUntil(null);
        setFormError('');
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [lockedUntil]);
  const secondsLeft = lockedUntil ? Math.max(0, Math.ceil((lockedUntil - now) / 1000)) : 0;
  const countdown =
    secondsLeft >= 3600
      ? `${Math.floor(secondsLeft / 3600)}h ${String(Math.floor((secondsLeft % 3600) / 60)).padStart(2, '0')}m`
      : `${Math.floor(secondsLeft / 60)}:${String(secondsLeft % 60).padStart(2, '0')}`;

  const welcome = (user) => {
    toast.success(`Welcome back, ${firstName(user.name)}.`);
    // unlock (or set up) end-to-end encrypted chat with the password just typed - in the background
    unlock(password, user.marketplaceId || user.id).catch(() => {});
  };

  const onSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    setFormError('');

    const found = {};
    const emailError = validateEmail(email);
    if (emailError) found.email = emailError;
    if (!password) found.password = 'Password is required';
    setErrors(found);
    if (Object.keys(found).length) {
      document.getElementById(found.email ? 'email' : 'password')?.focus();
      return;
    }

    setSubmitting(true);
    try {
      // On success the user becomes logged in and <GuestRoute> redirects to the right page.
      const result = await login(email.trim(), password);
      if (result.codeRequired) {
        setCodeStep(result); // admins: a code was e-mailed; the password stays here to unlock chat afterwards
        return;
      }
      welcome(result);
    } catch (err) {
      const parsed = parseApiError(err);
      setFormError(parsed.message);
      if (parsed.code === 'LOGIN_LOCKED' && parsed.details.retryAfterSeconds) {
        setNow(Date.now());
        setLockedUntil(Date.now() + parsed.details.retryAfterSeconds * 1000);
      }
      if (parsed.fieldErrors && Object.keys(parsed.fieldErrors).length) setErrors(parsed.fieldErrors);
    } finally {
      setSubmitting(false);
    }
  };

  if (codeStep) {
    return (
      <AuthLayout title="Check your email" subtitle="Admin accounts confirm every login with a code sent to the admin's email address.">
        <EmailCodeForm
          email={codeStep.email}
          expiresInMinutes={codeStep.expiresInMinutes}
          initialCooldown={codeStep.resendAfterSeconds}
          submitLabel="Log in"
          onVerify={async (code) => {
            try {
              welcome(await verifyLoginCode(codeStep.ticket, code));
            } catch (err) {
              const parsed = parseApiError(err);
              // the login attempt has ended (too many wrong codes, expired): start again with the password
              if (parsed.code === 'LOGIN_CODE_EXPIRED' || parsed.code === 'TOO_MANY_ATTEMPTS') {
                setCodeStep(null);
                setPassword('');
                setFormError(parsed.message);
                return;
              }
              throw err;
            }
          }}
          onResend={() => resendLoginCode(codeStep.ticket)}
          onBack={() => {
            setCodeStep(null);
            setPassword('');
          }}
          backLabel="Back to login"
        />
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title="Welcome back"
      subtitle="Log in to check your verification status and manage your account."
      footer={
        <>
          New to WeReUse?{' '}
          <Link to="/register" className="font-semibold text-blue-600 hover:underline">
            Create an account
          </Link>
        </>
      }
    >
      <form onSubmit={onSubmit} noValidate className="space-y-5">
        {logoutReason && !formError && <Alert variant="info">{logoutReason}</Alert>}
        {formError && (
          <Alert variant="error" title={lockedUntil ? `Try again in ${countdown}` : undefined}>
            {formError}
            {lockedUntil && (
              <>
                {' '}
                <Link to="/forgot-password" state={{ email: email.trim() }} className="font-semibold underline">
                  Reset your password
                </Link>
              </>
            )}
          </Alert>
        )}

        <TextField
          id="email"
          name="email"
          type="email"
          inputMode="email"
          label="Email address"
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            if (errors.email) setErrors((er) => ({ ...er, email: '' }));
            if (lockedUntil) {
              setLockedUntil(null); // the pause is for one e-mail address only
              setFormError('');
            }
          }}
          error={errors.email}
          autoComplete="username"
        />

        <PasswordField
          id="password"
          name="password"
          label="Password"
          value={password}
          onChange={(e) => {
            setPassword(e.target.value);
            if (errors.password) setErrors((er) => ({ ...er, password: '' }));
          }}
          error={errors.password}
          autoComplete="current-password"
          below={
            <p className="mt-1.5 text-right text-sm">
              <Link to="/forgot-password" state={{ email: email.trim() }} className="font-semibold text-blue-600 hover:underline">
                Forgot password?
              </Link>
            </p>
          }
        />

        <button type="submit" disabled={submitting || Boolean(lockedUntil)} className="btn btn-primary w-full py-3 text-base">
          {submitting ? (
            <>
              <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
              Logging in...
            </>
          ) : (
            'Log in'
          )}
        </button>
      </form>
    </AuthLayout>
  );
}
