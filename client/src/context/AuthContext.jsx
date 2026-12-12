import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { authApi } from '../api';
import { SESSION_EXPIRED_EVENT } from '../api/client';
import { clearKeys } from '../crypto/keyStore';
import { clearListingDraft } from '../utils/listingDraft';
import { lastActivityAt, markActive, trackActivity } from '../utils/activity';

const AuthContext = createContext(null);

// The login is ONE httpOnly cookie for the whole browser. Logging in as another student in a second tab
// replaces it, so the first tab would silently start acting as that student while still showing the old
// name (in chat it then looked as if you were talking to yourself). Every tab therefore announces account
// changes here, and a tab that finds itself on the wrong account reloads.
const ACCOUNT_KEY = 'wereuse:account';

function announceAccount(user) {
  try {
    localStorage.setItem(ACCOUNT_KEY, JSON.stringify({ id: user ? user.id : null, at: Date.now() }));
  } catch {
    /* private mode / storage blocked: the focus check below still catches it */
  }
}

// Why the last session ended (shown once on the login page)
export const LOGOUT_REASON_KEY = 'wereuse:logoutReason';
export function takeLogoutReason() {
  try {
    const reason = sessionStorage.getItem(LOGOUT_REASON_KEY);
    sessionStorage.removeItem(LOGOUT_REASON_KEY);
    return reason || '';
  } catch {
    return '';
  }
}
function rememberLogoutReason(reason) {
  try {
    sessionStorage.setItem(LOGOUT_REASON_KEY, reason);
  } catch {
    /* ignore */
  }
}

export const DEFAULT_SESSION_MINUTES = 30;
const WARN_BEFORE_SECONDS = 120; // "You will be logged out in 2:00" - with a button to stay

function reloadPage() {
  window.location.reload();
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true); // true until we know if a session exists
  const [sessionMinutes, setSessionMinutes] = useState(DEFAULT_SESSION_MINUTES);
  const [idleSecondsLeft, setIdleSecondsLeft] = useState(null); // set during the last 2 minutes before the timeout
  const rememberTimeout = (data) => {
    if (data && Number.isFinite(data.sessionTimeoutMinutes)) setSessionMinutes(data.sessionTimeoutMinutes);
  };

  // On every page load, ask the server who we are (the httpOnly cookie is sent automatically)
  // Only "not logged in" (401/403) means no session. If the server is restarting or the database is
  // briefly unreachable (network error / 5xx), try again for a while instead of logging the user out.
  useEffect(() => {
    let active = true;
    let timer = null;
    const attempt = (n) => {
      authApi
        .me()
        .then((res) => {
          if (!active) return;
          setUser(res.data.data.user);
          rememberTimeout(res.data.data);
          setLoading(false);
        })
        .catch((err) => {
          if (!active) return;
          const status = err?.response?.status;
          const temporary = !status || status >= 500;
          if (temporary && n < 6) {
            timer = setTimeout(() => attempt(n + 1), Math.min(8000, 1000 * 2 ** n)); // 1s, 2s, 4s, 8s, 8s, 8s
            return;
          }
          setUser(null);
          setLoading(false);
        });
    };
    attempt(0);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, []);

  // ---- keep every tab on the account that the cookie really belongs to ----
  const userIdRef = useRef(null);
  useEffect(() => {
    userIdRef.current = user ? user.id : null;
  }, [user]);

  /** Asks the server who the cookie belongs to; reloads this tab if that is not who it shows. */
  const syncAccount = useCallback(async () => {
    let serverId = null;
    try {
      const res = await authApi.me();
      serverId = res.data.data.user.id;
    } catch (err) {
      const status = err?.response?.status;
      if (status !== 401 && status !== 403) return; // offline etc.: decide later
    }
    if (serverId !== userIdRef.current) reloadPage();
  }, []);

  useEffect(() => {
    if (loading) return undefined;
    // another tab logged in / out
    const onStorage = (e) => {
      if (e.key !== ACCOUNT_KEY || !e.newValue) return;
      try {
        const { id } = JSON.parse(e.newValue);
        if ((id || null) !== userIdRef.current) reloadPage();
      } catch {
        /* ignore */
      }
    };
    // coming back to this tab (also catches a login in another browser window without storage events)
    const onVisible = () => {
      if (document.visibilityState === 'visible') syncAccount();
    };
    window.addEventListener('storage', onStorage);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener('storage', onStorage);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [loading, syncAccount]);

  const signedIn = useCallback((data) => {
    markActive();
    userIdRef.current = data.user.id;
    setUser(data.user);
    rememberTimeout(data);
    announceAccount(data.user);
    return data.user;
  }, []);

  // Returns the user - or, for admins, { codeRequired: true, ticket, email, ... }: a code was e-mailed and
  // verifyLoginCode(ticket, code) finishes the login.
  const login = useCallback(
    async (email, password) => {
      const res = await authApi.login({ email, password });
      if (res.data.data.codeRequired) return res.data.data;
      return signedIn(res.data.data);
    },
    [signedIn]
  );

  const verifyLoginCode = useCallback(
    async (ticket, code) => {
      const res = await authApi.verifyLoginCode(ticket, code);
      return signedIn(res.data.data);
    },
    [signedIn]
  );

  const resendLoginCode = useCallback(async (ticket) => {
    const res = await authApi.resendLoginCode(ticket);
    return res.data.data?.resendAfterSeconds;
  }, []);

  // Registration is two steps. This is step 1: it only e-mails a code ({ email, expiresInMinutes,
  // resendAfterSeconds }) - there is no account and no login yet.
  const register = useCallback(async (formData) => {
    const res = await authApi.register(formData);
    return res.data.data;
  }, []);

  // Step 2: the right code creates the account and logs the student in
  const verifyEmail = useCallback(
    async (email, code) => {
      const res = await authApi.verifyEmail(email, code);
      return signedIn(res.data.data);
    },
    [signedIn]
  );

  // Returns how many seconds the "resend" button must wait
  const resendCode = useCallback(async (email) => {
    const res = await authApi.resendCode(email);
    return res.data.data?.resendAfterSeconds;
  }, []);

  /** Forgets the login on this device (the server side is handled by the caller). */
  const endSession = useCallback((reason) => {
    if (reason) rememberLogoutReason(reason);
    userIdRef.current = null;
    setUser(null);
    setIdleSecondsLeft(null);
    announceAccount(null);
    clearKeys().catch(() => {}); // the unlocked chat keys do not stay on this device after logging out
    clearListingDraft(); // an unfinished "Post an item" form is forgotten at logout
  }, []);

  const logout = useCallback(
    async (reason) => {
      try {
        await authApi.logout();
      } finally {
        endSession(typeof reason === 'string' ? reason : '');
      }
    },
    [endSession]
  );

  // ---- session timeout: logged out after `sessionMinutes` without clicks, typing or scrolling ----
  useEffect(() => trackActivity(), []);

  useEffect(() => {
    if (!user) return undefined;
    markActive(); // logging in / opening the app counts
    const check = () => {
      const left = Math.round((lastActivityAt() + sessionMinutes * 60 * 1000 - Date.now()) / 1000);
      if (left <= 0) {
        logout(`You were logged out after ${sessionMinutes} minutes without activity. Please log in again.`).catch(() => {});
      } else {
        setIdleSecondsLeft(left <= WARN_BEFORE_SECONDS ? left : null);
      }
    };
    const timer = setInterval(check, 1000);
    // the computer may have slept: check as soon as the tab is shown again
    const onVisible = () => document.visibilityState === 'visible' && check();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [user, sessionMinutes, logout]);

  /** "Stay logged in" in the warning: counts as activity and renews the login on the server. */
  const stayLoggedIn = useCallback(async () => {
    markActive();
    setIdleSecondsLeft(null);
    try {
      await authApi.me();
    } catch {
      /* a real expiry is handled below */
    }
  }, []);

  // The server says the login has ended (e.g. the laptop was asleep for an hour): show the login page
  useEffect(() => {
    const onExpired = (e) => {
      if (!userIdRef.current) return;
      endSession(e.detail?.message || 'Your session has ended. Please log in again.');
    };
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired);
  }, [endSession]);

  // Re-reads the user, e.g. to pick up an admin's decision
  const refreshUser = useCallback(async () => {
    try {
      const res = await authApi.me();
      setUser(res.data.data.user);
      return res.data.data.user;
    } catch (err) {
      const status = err?.response?.status;
      if (status === 401 || status === 403) setUser(null); // session ended or account blocked
      return null;
    }
  }, []);

  const value = useMemo(
    () => ({
      user,
      loading,
      login,
      verifyLoginCode,
      resendLoginCode,
      register,
      verifyEmail,
      resendCode,
      logout,
      refreshUser,
      setUser,
      syncAccount,
      sessionMinutes,
      idleSecondsLeft,
      stayLoggedIn,
    }),
    [user, loading, login, verifyLoginCode, resendLoginCode, register, verifyEmail, resendCode, logout, refreshUser, syncAccount, sessionMinutes, idleSecondsLeft, stayLoggedIn]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
