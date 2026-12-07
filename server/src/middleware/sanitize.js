/**
 * Defence-in-depth against NoSQL operator injection (e.g. {"email": {"$ne": null}}).
 * Removes any key that starts with "$" or contains "." from body, query and params.
 * (Zod validation additionally rejects non-string values, so this is a second layer.)
 */
function clean(obj, depth = 0) {
  if (!obj || typeof obj !== 'object' || depth > 10) return;
  for (const key of Object.keys(obj)) {
    // also keys that could poison object prototypes when merged ("__proto__", "constructor", "prototype")
    if (key.startsWith('$') || key.includes('.') || key === '__proto__' || key === 'constructor' || key === 'prototype') {
      delete obj[key];
    } else {
      clean(obj[key], depth + 1);
    }
  }
}

module.exports = function sanitize(req, res, next) {
  clean(req.body);
  clean(req.query);
  clean(req.params);
  next();
};
