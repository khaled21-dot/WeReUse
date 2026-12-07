// Labels and helpers for the demo payment screens (wallet, orders, checkout).
import { formatPrice } from './listings';

/** "৳1,200" - also for 0 and negative numbers ("-৳300") */
export const formatTaka = (amount) => (Number(amount) < 0 ? `-${formatPrice(Math.abs(amount))}` : formatPrice(amount || 0));

/** "+৳300" / "-৳300" for wallet history */
export const signedTaka = (amount) => `${amount >= 0 ? '+' : '-'}${formatPrice(Math.abs(amount))}`;

export const TX_LABELS = {
  welcome: 'Welcome demo balance',
  admin_credit: 'Added by an admin',
  admin_debit: 'Removed by an admin',
  purchase: 'Purchase',
  sale: 'Sale',
};

export const MAX_PICKUP_LOCATIONS = 5;

// Complaint, report and account-status labels are in utils/support.js.
