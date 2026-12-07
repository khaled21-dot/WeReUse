const mongoose = require('mongoose');
const { MAX_RATING_COMMENT } = require('../utils/supportConstants');

const { Schema } = mongoose;

/**
 * One student's star rating of another student. Two kinds:
 *   source "order"   - the buyer rates the seller after a demo-wallet purchase (one per order)
 *   source "profile" - rated from the other student's profile page (one per pair, can be changed)
 * Both count towards the rated student's average (users.rating / users.ratingCount).
 * The field names come from the first kind: `seller` = the student who is RATED, `buyer` = who rates.
 */
const ratingSchema = new Schema(
  {
    source: { type: String, enum: ['order', 'profile'], default: 'order' },
    order: { type: Schema.Types.ObjectId, ref: 'Order', default: null },
    seller: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    buyer: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    stars: { type: Number, required: true, min: 1, max: 5 },
    comment: { type: String, trim: true, maxlength: MAX_RATING_COMMENT, default: '' },
  },
  { timestamps: true }
);

// one rating per order (profile ratings have no order)
ratingSchema.index({ order: 1 }, { name: 'one_rating_per_order', unique: true, partialFilterExpression: { order: { $type: 'objectId' } } });
// one profile rating per (rater, rated student)
ratingSchema.index({ seller: 1, buyer: 1 }, { name: 'one_profile_rating_per_pair', unique: true, partialFilterExpression: { source: 'profile' } });
ratingSchema.index({ seller: 1, createdAt: -1 });

module.exports = mongoose.model('Rating', ratingSchema);
