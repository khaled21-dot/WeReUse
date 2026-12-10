import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, Loader2, MailCheck } from 'lucide-react';
import AuthLayout from '../components/AuthLayout';
import TextField from '../components/TextField';
import PasswordField from '../components/PasswordField';
import PasswordStrength from '../components/PasswordStrength';
import Alert from '../components/Alert';
import { useToast } from '../context/ToastContext';
import { authApi } from '../api';
import { parseApiError } from '../api/client';
import { validateCode, validateConfirmPassword, validateEmail, validatePassword } from '../utils/validators';

/**
 * Forgot password, in two steps:
 *  1. the e-mail address -> we e-mail a 6-digit code (the answer is the same whether or not an account exists)
 *  2. the code + a new password -> the password is changed and every device is logged out
 */
export default function ForgotPassword() {
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();

  const [step, setStep] = useState('email'); // email | reset
  const [email, setEmail] = useState(location.state?.email || '');
  const [notice, setNotice] = useState('');
  const [values, setValues] = useState({ code: '', newPassword: '', confirmPassword: '' });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const timer = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const requestCode = async (e) => {
    if (e) e.preventDefault();
    const problem = validateEmail(email);
    setErrors(problem ? { email: problem } : {});
    if (problem) return;
    setBusy(true);
    setFormError('');
    try {
      const res = await authApi.forgotPassword(email.trim());
      setNotice(res.data.message);
      setCooldown(res.data.data?.resendAfterSeconds || 60);
      setStep('reset');
    } catch (err) {
      const parsed = parseApiError(err);
      setFormError(parsed.fieldErrors.email || parsed.message);
    } finally {
      setBusy(false);
    }
  };

  const change = (name) => (e) => {
    const value = name === 'code' ? e.target.value.replace(/\D/g, '').slice(0, 6) : e.target.value;
    setValues((v) => ({ ...v, [name]: value }));
    if (errors[name]) setErrors((er) => ({ ...er, [name]: '' }));
  };

  const reset = async (e) => {
    e.preventDefault();
    const found = {};
    const codeProblem = validateCode(values.code);
    const passwordProblem = validatePassword(values.newPassword);
    const confirmProblem = validateConfirmPassword(values.confirmPassword, values.newPassword);
    if (codeProblem) found.code = codeProblem;
    if (passwordProblem) found.newPassword = passwordProblem;
    if (confirmProblem) found.confirmPassword = confirmProblem;
    setErrors(found);
    if (Object.keys(found).length) return;

    setBusy(true);
    setFormError('');
    try {
      const res = await authApi.resetPassword({ email: email.trim(), ...values });
      toast.success(res.data.message);
      navigate('/login', { replace: true });
    } catch (err) {
      const parsed = parseApiError(err);
      if (Object.keys(parsed.fieldErrors).length) setErrors(parsed.fieldErrors);
      else setFormError(parsed.message);
    } finally {
      setBusy(false);
    }
  };

  const footer = (
    <Link to="/login" className="inline-flex items-center gap-1.5 font-semibold text-blue-600 hover:underline">
      <ArrowLeft className="h-4 w-4" aria-hidden="true" />
      Back to log in
    </Link>
  );

  if (step === 'email') {
    return (
      <AuthLayout title="Forgot your password?" subtitle="Enter the email address you registered with. We will send you a code to choose a new password." footer={footer}>
        <form onSubmit={requestCode} noValidate className="space-y-5">
          {formError && <Alert variant="error">{formError}</Alert>}
          <TextField
            id="reset-email"
            type="email"
            inputMode="email"
            label="Email address"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              if (errors.email) setErrors({});
            }}
            error={errors.email}
            autoComplete="username"
            autoFocus
          />
          <button type="submit" disabled={busy} className="btn btn-primary w-full py-3 text-base">
            {busy && <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />}
            Send reset code
          </button>
        </form>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title="Choose a new password" subtitle="Enter the 6-digit code from the email and your new password." footer={footer}>
      <form onSubmit={reset} noValidate className="space-y-5">
        <Alert variant="info">
          <span className="inline-flex items-start gap-2">
            <MailCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{notice} Check your spam folder too.</span>
          </span>
        </Alert>
        {formError && <Alert variant="error">{formError}</Alert>}

        <TextField
          id="reset-code"
          label="6-digit code"
          inputMode="numeric"
          autoComplete="one-time-code"
          placeholder="******"
          value={values.code}
          onChange={change('code')}
          error={errors.code}
          inputClassName="tracking-[0.4em] font-semibold"
          autoFocus
        />
        <PasswordField
          id="reset-new-password"
          label="New password"
          value={values.newPassword}
          onChange={change('newPassword')}
          error={errors.newPassword}
          autoComplete="new-password"
          below={<PasswordStrength value={values.newPassword} />}
        />
        <PasswordField
          id="reset-confirm-password"
          label="Confirm new password"
          value={values.confirmPassword}
          onChange={change('confirmPassword')}
          error={errors.confirmPassword}
          autoComplete="new-password"
        />
        <p className="text-[13px] text-ink-soft">
          Your chats are end-to-end encrypted with a key locked by your old password. After a reset, messages from before it can no longer be
          read on your account; new messages work as usual.
        </p>

        <button type="submit" disabled={busy} className="btn btn-primary w-full py-3 text-base">
          {busy && <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />}
          Reset password
        </button>
        <div className="flex flex-wrap justify-between gap-2 text-sm">
          <button type="button" onClick={() => requestCode()} disabled={busy || cooldown > 0} className="font-semibold text-blue-600 hover:underline disabled:text-ink-faint disabled:no-underline">
            {cooldown > 0 ? `Send a new code in ${cooldown}s` : 'Send a new code'}
          </button>
          <button type="button" onClick={() => setStep('email')} className="font-semibold text-ink-soft hover:underline">
            Use a different email
          </button>
        </div>
      </form>
    </AuthLayout>
  );
}
