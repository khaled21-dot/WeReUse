const mongoose = require('mongoose');

const { Schema } = mongoose;

/** How long WeReUse AI Assistant chats are kept. MongoDB deletes older messages by itself (TTL index). */
const KEEP_DAYS = 7;
const KEEP_SECONDS = KEEP_DAYS * 24 * 60 * 60;

/**
 * One message in a student's (or admin's) chat with WeReUse AI Assistant (the floating button).
 * Items found are stored as ids only: when the chat is shown again they are looked up fresh, so a sold,
 * deleted or hidden item is never shown from an old answer.
 */
const assistantMessageSchema = new Schema(
  {
    // the account that chatted: a student (users) or an admin (admins) - ids never clash
    owner: { type: Schema.Types.ObjectId, required: true },
    from: { type: String, enum: ['me', 'ai'], required: true },
    text: { type: String, required: true, maxlength: 2000 },
    // only on answers
    kind: { type: String, default: null }, // search | help | greeting | thanks | unknown
    listingIds: { type: [Schema.Types.ObjectId], default: undefined },
    total: { type: Number, default: undefined },
    browseLink: { type: String, default: undefined, maxlength: 500 },
    links: {
      type: [new Schema({ to: { type: String, maxlength: 200 }, label: { type: String, maxlength: 80 } }, { _id: false })],
      default: undefined,
    },
  },
  { timestamps: { createdAt: true, updatedAt: false }, versionKey: false }
);

// a user's chat, oldest first
assistantMessageSchema.index({ owner: 1, createdAt: 1 });
// auto delete: MongoDB removes each message KEEP_DAYS after it was written (checked about once a minute)
assistantMessageSchema.index({ createdAt: 1 }, { expireAfterSeconds: KEEP_SECONDS });

const AssistantMessage = mongoose.model('AssistantMessage', assistantMessageSchema);
AssistantMessage.KEEP_DAYS = KEEP_DAYS;
AssistantMessage.KEEP_SECONDS = KEEP_SECONDS;

module.exports = AssistantMessage;
