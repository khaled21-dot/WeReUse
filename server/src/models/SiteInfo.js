const mongoose = require('mongoose');

const { Schema } = mongoose;

/**
 * The text of the public "About" and "Contact" pages, edited by the admins.
 * There is only ONE document (key "site").
 */
const siteInfoSchema = new Schema(
  {
    key: { type: String, default: 'site', unique: true, immutable: true },
    about: { type: String, default: '', maxlength: 5000 },
    contact: {
      email: { type: String, default: '', maxlength: 254 },
      phone: { type: String, default: '', maxlength: 40 },
      address: { type: String, default: '', maxlength: 300 },
      hours: { type: String, default: '', maxlength: 200 },
      note: { type: String, default: '', maxlength: 1000 },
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
