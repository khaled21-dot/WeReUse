const AppError = require('./AppError');
const { sendStoredFile } = require('./fileStore');

/**
 * Sends a private ID card image. Authorisation (who may see it) must already have been checked by the caller.
 */
function sendIdCard(res, next, filename) {
  return sendStoredFile(res, next, 'id-cards', filename, {
    cacheControl: 'private, no-store',
    notFound: () => new AppError('ID card not found.', 404),
  });
}

module.exports = sendIdCard;
