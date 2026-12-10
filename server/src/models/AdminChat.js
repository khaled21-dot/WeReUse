const mongoose = require('mongoose');

const { Schema } = mongoose;

/**
 * A private chat between TWO admins (the admin team's own messages, separate from marketplace chats and
 * from the support inbox). Exactly one per pair: `key` is the two admin ids, sorted, joined with ":".
 * `unread` / `readAt` are keyed by admin id: what that admin has not opened yet / when they last read it.
 */
const adminChatSchema = new Schema(
  {
    members: {
      type: [{ type: Schema.Types.ObjectId, ref: 'Admin' }],
      validate: [(v) => Array.isArray(v) && v.length === 2, 'An admin chat has exactly two admins'],
    },
    key: { type: String, required: true, unique: true },
    lastMessage: {
      text: { type: String, default: '' },
      from: { type: Schema.Types.ObjectId, ref: 'Admin', default: null },
      at: { type: Date, default: null },
    },
    unread: { type: Map, of: Number, default: {} },
    readAt: { type: Map, of: Date, default: {} },
  },
  { timestamps: true }
);

adminChatSchema.index({ members: 1, 'lastMessage.at': -1 });

adminChatSchema.statics.keyFor = (a, b) => [String(a), String(b)].sort().join(':');

module.exports = mongoose.model('AdminChat', adminChatSchema);
