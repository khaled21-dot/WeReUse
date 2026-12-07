const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const { BCRYPT_ROUNDS } = require('../config/env');
const { toRegKey } = require('../utils/regKey');

const { Schema } = mongoose;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const userSchema = new Schema(
  {
    name: { type: String, required: [true, 'Name is required'], trim: true, minlength: 2, maxlength: 80 },
    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: 254,
      match: [EMAIL_RE, 'Enter a valid email address'],
    },
    passwordHash: { type: String, required: true, select: false }, // bcrypt hash, never the password
    department: { type: String, trim: true, maxlength: 80, default: '' },
    batch: { type: String, trim: true, maxlength: 20, default: '' },

    // ---- University verification ----
    universityRegNumber: {
      type: String,
      required: [true, 'University registration number is required'],
      unique: true,
      uppercase: true,
      trim: true,
      maxlength: 30, // students: max 25 (validators); an admin's marketplace account: STAFF + the admin's id
    },
    // Letters+digits only (241-35-032 == 24135032). UNIQUE: this is what guarantees one account per number.
    regKey: { type: String, required: true, unique: true },
    // Reference to the PRIVATE file (local file name now; a Cloudinary/S3 key later).
    // It is stripped from every JSON response - see toJSON below.
    idCardImageUrl: { type: String, default: null },
    verificationStatus: {
      type: String,
      enum: ['pending', 'verified', 'rejected'],
      default: 'pending',
    },
    rejectionReason: { type: String, default: '', maxlength: 500 },
    verificationSubmittedAt: { type: Date, default: Date.now },
    reviewedAt: { type: Date, default: null },
    reviewedBy: { type: Schema.Types.ObjectId, ref: 'Admin', default: null }, // the admin who decided

    // The automatic ID-card check (see utils/autoVerify). All empty when the feature is off.
    autoVerification: {
      state: { type: String, enum: ['queued', 'processing', 'done', 'failed', 'awaiting_face'], default: null }, // awaiting_face: old face check, re-queued at start
      decision: { type: String, enum: ['approved', 'rejected', 'review', 'retry_face'], default: null }, // retry_face: old face check
      attempts: { type: Number, default: 0 }, // automatic checks done so far
      summary: { type: String, default: '', maxlength: 300 }, // one line for the admin
      processedAt: { type: Date, default: null },
      checks: {
        readable: { type: Boolean, default: null },
        regNumber: { type: String, default: null }, // exact | near | none
        nameScore: { type: Number, default: null }, // 0..1
        university: { type: Boolean, default: null },
        barcode: { type: String, default: null }, // match | other_id | mismatch | none
      },
    },

    // ReUse AI's overall confidence that the ID card belongs to this student (0-100)
    aiConfidence: { type: Number, default: null },

    // ---- Account ----
    rating: { type: Number, default: 0, min: 0, max: 5 }, // average of the sellers' ratings (see models/Rating)
    ratingCount: { type: Number, default: 0, min: 0 },

    // ---- Demo payments ----
    // DEMO money only. Changed exclusively with atomic $inc updates (see controllers/orderController),
    // never by saving the document, so two purchases at once can never overspend.
    walletBalance: { type: Number, default: 0, min: 0 },
    // Where buyers can collect this student's items (a buyer picks one when paying)
    pickupLocations: {
      type: [
        new Schema(
          {
            label: { type: String, required: true, trim: true, minlength: 2, maxlength: 60 },
            details: { type: String, trim: true, maxlength: 200, default: '' },
            // Optional exact spot on the map (WGS84). accuracy = the GPS accuracy in metres, when shared from a phone
            lat: { type: Number, min: -90, max: 90, default: null },
            lng: { type: Number, min: -180, max: 180, default: null },
            accuracy: { type: Number, min: 0, max: 100000, default: null },
            address: { type: String, trim: true, maxlength: 300, default: '' },
          },
          { timestamps: false }
        ),
      ],
      default: [],
    },

    // Set only on the marketplace account that belongs to an ADMIN (admins buy and sell through it, so every
    // listing, chat, order and wallet keeps pointing at a student-style account). Nobody logs in to it directly.
    staffOf: { type: Schema.Types.ObjectId, ref: 'Admin', default: null },

    // suspended = blocked by an admin until suspendedUntil (lifted automatically), banned = removed for good
    status: { type: String, enum: ['active', 'suspended', 'banned'], default: 'active' },
    suspendedUntil: { type: Date, default: null },
    moderationReason: { type: String, trim: true, maxlength: 300, default: '' }, // shown to the student when they try to log in
    lastLoginAt: { type: Date, default: null },

    // A pending e-mail change: the new address only becomes the login e-mail after its code is confirmed
    emailChange: {
      newEmail: { type: String, lowercase: true, trim: true, default: null },
      codeHash: { type: String, default: null },
      expiresAt: { type: Date, default: null },
      attempts: { type: Number, default: 0 },
      sentAt: { type: Date, default: null },
    },
    // Profile photo (file name in server/storage/avatars). Shown as the account's avatar; null = initials.
    avatar: { type: String, default: null },
    emailVerifiedAt: { type: Date, default: null }, // null for accounts created before e-mail verification existed
    passwordChangedAt: { type: Date, default: null }, // logins issued before this moment stop working
    // logged in with a weak / example password: only "change password" works until it is changed
    mustChangePassword: { type: Boolean, default: false },
    // Forgot password: a 6-digit code e-mailed to the account (only a keyed hash is stored)
    passwordReset: {
      codeHash: { type: String, default: null },
      expiresAt: { type: Date, default: null },
      attempts: { type: Number, default: 0 },
      sentAt: { type: Date, default: null },
    },
  },
  {
    timestamps: true,
    toJSON: {
      virtuals: true,
      versionKey: false,
      transform(doc, ret) {
        // Never leak secrets or the private file reference.
        ret.hasIdCard = Boolean(ret.idCardImageUrl);
        ret.isStaff = Boolean(ret.staffOf);
        ret.pendingEmail = (ret.emailChange && ret.emailChange.newEmail) || null;
        delete ret.emailChange;
        delete ret.passwordReset;
        delete ret.regKey;
        delete ret.passwordChangedAt;
        delete ret.idCardImageUrl;
        delete ret.passwordHash;
        delete ret._id;
        return ret;
      },
    },
  }
);

userSchema.pre('validate', function setRegKey() {
  if (this.universityRegNumber) this.regKey = toRegKey(this.universityRegNumber);
});

// Every document in `users` is a student. (Administrators are stored in the separate `admins` collection.)
userSchema.virtual('role').get(() => 'student');

// "Verified Student" badge is derived from the verification status (FR6).
userSchema.virtual('isVerifiedBadge').get(function isVerifiedBadge() {
  return this.verificationStatus === 'verified';
});

// one marketplace account per admin
userSchema.index({ staffOf: 1 }, { unique: true, partialFilterExpression: { staffOf: { $type: 'objectId' } } });

// Admin verification queue: filter by status, oldest submissions first.
userSchema.index({ verificationStatus: 1, verificationSubmittedAt: 1 });

userSchema.statics.hashPassword = function hashPassword(plain) {
  return bcrypt.hash(plain, BCRYPT_ROUNDS);
};

// Needs the document to be loaded with .select('+passwordHash')
userSchema.methods.comparePassword = function comparePassword(plain) {
  return bcrypt.compare(plain, this.passwordHash);
};

module.exports = mongoose.model('User', userSchema);