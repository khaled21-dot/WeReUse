/** Test helper (not a test file): logs an admin in, both steps - password, then the e-mailed code. */
const { lastCodeFor } = require('../src/utils/mailer');

/** Returns the final response (200 + login cookie on success), or the step-1 response if that failed. */
async function loginAdmin(agent, email, password) {
  const first = await agent.post('/api/auth/login').send({ email, password });
  if (first.status !== 200 || !first.body.data || !first.body.data.codeRequired) return first;
  const code = lastCodeFor(first.body.data.email);
  return agent.post('/api/auth/login/verify-code').send({ ticket: first.body.data.ticket, code });
}

module.exports = { loginAdmin };
