const mongoose = require('mongoose');
const { WALLET_TX_TYPES } = require('../utils/paymentConstants');

const { Schema } = mongoose;

// The wallet ledger: every change of a student's DEMO balance, with the balance right after it.
const walletTransactionSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    type: { type: String, enum: WALLET_TX_TYPES, required: true },
    amount: { type: Number, required: true }, // positive = money in, negative = money out
    balanceAfter: { type: Number, required: true },
    order: { type: Schema.Types.ObjectId, ref: 'Order', default: null },
    admin: { type: Schema.Types.ObjectId, ref: 'Admin', default: null },
    note: { type: String, trim: true, maxlength: 200, default: '' },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

walletTransactionSchema.index({ user: 1, createdAt: -1 });

module.exports = mongoose.model('WalletTransaction', walletTransactionSchema);
