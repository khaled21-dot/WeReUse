const mongoose = require('mongoose');

const { Schema } = mongoose;

/**
 * The text of the public "About" (with "Our vision") and "Contact" pages, edited by the admins.
 * There is only ONE document (key "site").
 */
const siteInfoSchema = new Schema(
  {
    key: { type: String, default: 'site', unique: true, immutable: true },
    about: { type: String, default: '', maxlength: 5000 },
    // "Our vision" box on the About page. null = never written (a default text is shown); '' = hidden
    vision: { type: String, default: null, maxlength: 3000 },
    contact: {
      email: { type: String, default: '', maxlength: 254 },
      phone: { type: String, default: '', maxlength: 40 },
      address: { type: String, default: '', maxlength: 300 },
      hours: { type: String, default: '', maxlength: 200 },
      note: { type: String, default: '', maxlength: 1000 },
      facebook: { type: String, default: '', maxlength: 300 }, // full https link to the Facebook page
      twitter: { type: String, default: '', maxlength: 300 }, //  full https link to the X (Twitter) profile
    },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'Admin', default: null },
  },
  {
    timestamps: true,
    toJSON: {
      versionKey: false,
      transform(doc, ret) {
        delete ret._id;
        delete ret.key;
        delete ret.updatedBy;
        return ret;
      },
    },
  }
);

module.exports = mongoose.model('SiteInfo', siteInfoSchema);
