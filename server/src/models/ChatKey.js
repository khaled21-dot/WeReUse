const mongoose = require('mongoose');

const { Schema } = mongoose;

/**
 * End-to-end encryption keys for the chat (one ECDH P-256 key pair per student; a new one after a password reset).
 *  - publicKey: anyone may read it (it is how other students encrypt messages to this student)
 *  - wrapped:   the PRIVATE key, encrypted in the student's browser with a key derived from their password
 *               (PBKDF2 + AES-GCM). The server never sees the private key or anything that can unlock it.
 */
const chatKeySchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    keyId: { type: String, required: true, unique: true, maxlength: 64 },
    publicKey: { type: String, required: true, maxlength: 400 }, // base64 SPKI
    wrapped: {
      ct: { type: String, required: true, maxlength: 1000 },
      iv: { type: String, required: true, maxlength: 32 },
      salt: { type: String, required: true, maxlength: 64 },
      iterations: { type: Number, required: true, min: 100000, max: 5000000 },
    },
    active: { type: Boolean, default: true }, // the key others encrypt NEW messages to
    // true after a password reset: the private key was locked with the old password, which is gone
    locked: { type: Boolean, default: false },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

chatKeySchema.index({ user: 1, createdAt: -1 });

module.exports = mongoose.model('ChatKey', chatKeySchema);
