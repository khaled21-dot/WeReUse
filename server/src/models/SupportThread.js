const mongoose = require('mongoose');

const { Schema } = mongoose;

/**
 * Support chat: ONE conversation per student with the admin team ("WeReUse Support"). Any admin can read
 * and answer it. Unlike student-to-student chats it is not end-to-end encrypted, because the whole admin
 * team must be able to read it - the page says so.
 */
const supportThreadSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    status: { type: String, enum: ['open', 'closed'], default: 'open' },
    lastMessage: {
      text: { type: String, default: '' },
      from: { type: String, enum: ['user', 'admin'], default: 'user' },
      at: { type: Date, default: null },
    },
    // messages the other side has not opened yet
    unreadUser: { type: Number, default: 0, min: 0 }, //  admin replies the student has not seen
    unreadAdmin: { type: Number, default: 0, min: 0 }, // student messages no admin has seen
    userReadAt: { type: Date, default: null },
    adminReadAt: { type: Date, default: null },
    closedBy: { type: Schema.Types.ObjectId, ref: 'Admin', default: null },
  },
  { timestamps: true }
);

supportThreadSchema.index({ status: 1, 'lastMessage.at': -1 });
supportThreadSchema.index({ unreadAdmin: 1 });

module.exports = mongoose.model('SupportThread', supportThreadSchema);
