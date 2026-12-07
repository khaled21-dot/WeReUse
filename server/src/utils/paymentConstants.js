// Shared by the models, the validators and the controllers of the demo payment system (wallets, orders).
// All amounts are whole taka. The money is DEMO money: nothing real is ever charged.
exports.MAX_PICKUP_LOCATIONS = 5;
exports.MAX_WALLET_ADJUSTMENT = 1000000; // one admin top-up / deduction
exports.MAX_WALLET_BALANCE = 100000000;

// Ledger entries: what moved money in or out of a wallet
exports.WALLET_TX_TYPES = ['welcome', 'admin_credit', 'admin_debit', 'purchase', 'sale'];

// direct = "Buy now" on the item page, chat = paid from the conversation (possibly at a negotiated price)
exports.ORDER_SOURCES = ['direct', 'chat'];
exports.ORDER_STATUSES = ['completed'];

// Complaint, rating and report constants are in supportConstants.js.
