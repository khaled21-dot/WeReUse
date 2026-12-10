const mongoose = require('mongoose');

const { Schema } = mongoose;

/** One message in a chat between two admins (models/AdminChat.js) */
const adminChatMessageSchema = new Schema(
  {
    chat: { type: Schema.Types.ObjectId, ref: 'AdminChat', required: true },
    from: { type: Schema.Types.ObjectId, ref: 'Admin', required: true },
    text: { type: String, required: true, trim: true, maxlength: 2000 },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

adminChatMessageSchema.index({ chat: 1, _id: -1 });

module.exports = mongoose.model('AdminChatMessage', adminChatMessageSchema);
