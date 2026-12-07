const mongoose = require('mongoose');

const { Schema } = mongoose;

/** One message in a support chat: from the student, or from an admin (shown to the student as "WeReUse Support") */
const supportMessageSchema = new Schema(
  {
    thread: { type: Schema.Types.ObjectId, ref: 'SupportThread', required: true },
    from: { type: String, enum: ['user', 'admin'], required: true },
    admin: { type: Schema.Types.ObjectId, ref: 'Admin', default: null }, // which admin answered (admins see it)
    text: { type: String, required: true, trim: true, maxlength: 2000 },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

supportMessageSchema.index({ thread: 1, _id: -1 });

module.exports = mongoose.model('SupportMessage', supportMessageSchema);
