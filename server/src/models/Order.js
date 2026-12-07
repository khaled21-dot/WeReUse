const mongoose = require('mongoose');
const { ORDER_SOURCES, ORDER_STATUSES } = require('../utils/paymentConstants');

const { Schema } = mongoose;

// One completed purchase of an item with DEMO wallet money: the buyer paid, the seller was credited.
const orderSchema = new Schema(
  {
    listing: { type: Schema.Types.ObjectId, ref: 'Listing', required: true, index: true },
    buyer: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    seller: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    amount: { type: Number, required: true, min: 1 },
    source: { type: String, enum: ORDER_SOURCES, required: true },
    conversation: { type: Schema.Types.ObjectId, ref: 'Conversation', default: null },
    offerMessage: { type: Schema.Types.ObjectId, ref: 'Message', default: null }, // the accepted offer, when the price was negotiated

    // A copy of the seller's pickup spot at the moment of purchase (the seller may edit their list later)
    pickupLocation: {
      label: { type: String, required: true },
      details: { type: String, default: '' },
      suggestedByBuyer: { type: Boolean, default: false }, // not one of the seller's spots - agree on it in the chat
      lat: { type: Number, default: null },
      lng: { type: Number, default: null },
      address: { type: String, default: '' },
    },
    // A copy of the item basics, so the order still makes sense if the item is deleted
    listingSnapshot: {
      title: { type: String, default: '' },
      image: { type: String, default: '' },
    },

    status: { type: String, enum: ORDER_STATUSES, default: 'completed' },
    rated: { type: Boolean, default: false },
  },
  { timestamps: true }
);

orderSchema.index({ buyer: 1, createdAt: -1 });
orderSchema.index({ seller: 1, createdAt: -1 });

module.exports = mongoose.model('Order', orderSchema);
