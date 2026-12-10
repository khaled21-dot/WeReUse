#!/bin/sh
# Security scan, run before every deploy (the git pre-push hook calls it for the "deploy" remote).
# Usage:  sh scripts/security-scan.sh            (from the WeReUse folder; MongoDB must be running)
# Fails (exit 1) on: a tracked secret .env file, a secret-looking value in tracked files,
# a failing security test, or a high/critical vulnerability in packages that reach production.

cd "$(dirname "$0")/.." || exit 1
fail=0
step() { printf '\n== %s\n' "$1"; }

step "1. No secret .env files in git"
bad=$(git ls-files | grep -E '(^|/)\.env' | grep -vE '(^|/)\.env\.example$|^client/\.env\.production$')
if [ -n "$bad" ]; then echo "FAIL: tracked env files:"; echo "$bad"; fail=1; else echo "ok"; fi
if git ls-files --error-unmatch client/.env.production >/dev/null 2>&1 &&
   grep -vE '^(VITE_[A-Z_]+=|#|$)' client/.env.production | grep -q .; then
  echo "FAIL: client/.env.production may only hold public VITE_ settings"; fail=1
fi

step "2. No secrets in tracked files"
hits=$(git grep -nIE 'mongodb(\+srv)?://[^:@/ ]+:[^@ ]{3,}@|sk_(live|test)_[A-Za-z0-9]{10,}|AKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY|(JWT_SECRET|PROXY_SHARED_SECRET|SMTP_PASS|MAIL_PASS)=[^ ]{8,}' -- . ':!**/*.example' \
  | grep -vE 'change-me|mongodb(\+srv)?://user:pass@|your-|example' )
if [ -n "$hits" ]; then echo "FAIL: possible secrets:"; echo "$hits" | cut -c1-120; fail=1; else echo "ok"; fi

step "3. Security tests (URL/ID access, injection, scripts, uploads, passwords, headers)"
out=$(cd server && node --test --test-force-exit tests/security.test.js tests/securityChecks.test.js \
  tests/clientIp.test.js tests/loginLock.test.js tests/session.test.js 2>&1)
code=$?
echo "$out" | grep -E '^(ℹ (tests|pass|fail)|not ok)'
[ "$code" -eq 0 ] || { echo "FAIL: security tests (is MongoDB running?)"; fail=1; }

step "4. No high/critical vulnerabilities in production packages"
for d in server client; do
  if (cd "$d" && npm audit --omit=dev --audit-level=high >/dev/null 2>&1); then echo "$d: ok"
  else echo "FAIL: $d (run: cd $d && npm audit --omit=dev)"; fail=1; fi
done

if [ "$fail" -ne 0 ]; then printf '\nSECURITY SCAN FAILED - fix the items above before deploying.\n'; exit 1; fi
printf '\nSECURITY SCAN PASSED\n'
