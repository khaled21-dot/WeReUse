/**
 * Passwords that are too easy to guess, even though they pass the length/letter/number rule: the example
 * passwords from this project's own files, and the most common passwords in leaked-password lists.
 * Compared without case, and with the "@"/"!"/"#" symbols removed, so "Admin@12345" == "admin12345".
 */
const LIST = [
  // examples written in this project (README, .env.example, tests)
  'Admin@12345', 'Admin@54321', 'Admin@123', 'Passw0rdOK', 'Brand9NewPass', 'Brandnew123', 'NewPassw0rd',
  // common ones that pass "8+ characters with a letter and a number"
  'password1', 'password12', 'password123', 'password1234', 'passw0rd', 'p@ssw0rd', 'pa55word', 'abc12345', 'abcd1234',
  'qwerty123', 'qwerty12', 'qwerty1234', '1q2w3e4r', '1qaz2wsx', 'zaq12wsx', 'iloveyou1', 'welcome1', 'welcome123',
  'admin123', 'admin1234', 'admin12345', 'administrator1', 'letmein1', 'monkey123', 'dragon123', 'football1',
  'baseball1', 'sunshine1', 'princess1', 'superman1', 'trustno1', 'master123', 'hello123', 'test1234', 'test12345',
  'changeme1', 'changeme123', 'student123', 'student1', 'diu12345', 'daffodil123', 'daffodil1', 'bangladesh1',
  'bangladesh123', 'dhaka1234', 'wereuse123', 'wereuse1', 'a1b2c3d4', '12345678a', '123456789a', 'a12345678',
  'asdf1234', 'zxcv1234', 'computer1', 'internet1', 'samsung123', 'google123',
];

const normalize = (p) => String(p || '').toLowerCase().replace(/[@!#$_.\-\s]/g, '');
const WEAK = new Set(LIST.map(normalize));

// The automated tests use the example passwords above on purpose; they turn the check on only where they test it.
const enabled = () => process.env.NODE_ENV !== 'test' || process.env.WEAK_PASSWORD_CHECK === 'on';

/** true when the password is on the list (or is just the account's e-mail name with a number) */
function isWeakPassword(password, { email } = {}) {
  if (!enabled()) return false;
  const p = normalize(password);
  if (WEAK.has(p)) return true;
  const local = normalize(String(email || '').split('@')[0]);
  return local.length >= 3 && p.replace(/\d+$/, '') === local;
}

module.exports = { isWeakPassword };
