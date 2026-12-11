// A stand-in for src/api/index.js used by the tests (no real network calls).
import { vi } from 'vitest';

export const authApi = { register: vi.fn(), verifyEmail: vi.fn(), resendCode: vi.fn(), login: vi.fn(), verifyLoginCode: vi.fn(), resendLoginCode: vi.fn(), logout: vi.fn(), me: vi.fn(), forgotPassword: vi.fn(), resetPassword: vi.fn() };
export const verificationApi = { resubmit: vi.fn(), idCard: vi.fn() };
export const siteApi = { get: vi.fn(), update: vi.fn() };
export const adminApi = {
  stats: vi.fn(),
  idCard: vi.fn(),
  list: vi.fn(),
  approve: vi.fn(),
  reject: vi.fn(),
  promote: vi.fn(),
  admins: vi.fn(),
  removeAdmin: vi.fn(),
  teamChats: vi.fn(),
  teamUnread: vi.fn(),
  teamChat: vi.fn(),
  teamSend: vi.fn(),
  teamRead: vi.fn(),
  wallets: vi.fn(),
  walletHistory: vi.fn(),
  adjustWallet: vi.fn(),
  complaints: vi.fn(),
  updateComplaint: vi.fn(),
  reports: vi.fn(),
  updateReport: vi.fn(),
  moderate: vi.fn(),
  deleteUser: vi.fn(),
  supportThreads: vi.fn(),
  supportUnread: vi.fn(),
  supportThread: vi.fn(),
  supportReply: vi.fn(),
  supportRead: vi.fn(),
  supportStatus: vi.fn(),
};
export const profileApi = {
  update: vi.fn(),
  changePassword: vi.fn(),
  requestEmailChange: vi.fn(),
  confirmEmailChange: vi.fn(),
  resendEmailChange: vi.fn(),
  cancelEmailChange: vi.fn(),
  uploadAvatar: vi.fn(),
  removeAvatar: vi.fn(),
};
export const notificationApi = { list: vi.fn(), markRead: vi.fn(), markAllRead: vi.fn() };
export const categoryApi = { list: vi.fn(), create: vi.fn(), update: vi.fn(), remove: vi.fn(), listActive: vi.fn() };
export const chatApi = { start: vi.fn(), list: vi.fn(), unreadCount: vi.fn(), get: vi.fn(), messages: vi.fn(), send: vi.fn(), answer: vi.fn(), markRead: vi.fn() };
export const listingApi = { list: vi.fn(), mine: vi.fn(), get: vi.fn(), create: vi.fn(), update: vi.fn(), setStatus: vi.fn(), remove: vi.fn() };
export const walletApi = { get: vi.fn() };
export const orderApi = { checkout: vi.fn(), create: vi.fn(), list: vi.fn(), rate: vi.fn() };
export const ratingApi = { forSeller: vi.fn() };
export const pickupApi = { list: vi.fn(), add: vi.fn(), remove: vi.fn() };
export const complaintApi = { create: vi.fn(), mine: vi.fn() };
export const aiApi = { checkListing: vi.fn(), estimate: vi.fn(), model: vi.fn(), retrain: vi.fn(), ask: vi.fn(), history: vi.fn(), clearHistory: vi.fn() };
export const userApi = { profile: vi.fn(), rate: vi.fn(), removeRating: vi.fn(), report: vi.fn(), myReports: vi.fn() };
export const e2eeApi = { myKeys: vi.fn(), createKey: vi.fn(), publicKeys: vi.fn(), userKey: vi.fn() };
export const supportApi = { get: vi.fn(), unreadCount: vi.fn(), send: vi.fn(), markRead: vi.fn() };
export const mapApi = { pickupSpots: vi.fn(), geocode: vi.fn(), reverse: vi.fn() };

export const ok = (data) => Promise.resolve({ data: { success: true, data } });
export const fail = (status, body = {}) =>
  Promise.reject({ response: { status, data: { success: false, ...body } } });

export function resetApiMocks() {
  [authApi, verificationApi, siteApi, adminApi, profileApi, notificationApi, categoryApi, listingApi, chatApi, walletApi, orderApi, ratingApi, pickupApi, complaintApi, userApi, aiApi, e2eeApi, mapApi, supportApi].forEach((group) =>
    Object.values(group).forEach((fn) => fn.mockReset())
  );
  authApi.me.mockImplementation(() => fail(401, { message: 'Please log in to continue.' }));
  authApi.resendCode.mockImplementation(() => ok({ resendAfterSeconds: 60 }));
  authApi.logout.mockImplementation(() => Promise.resolve({ data: { success: true } }));
  verificationApi.idCard.mockImplementation(() => Promise.resolve({ data: new Blob(['img']) }));
  adminApi.idCard.mockImplementation(() => Promise.resolve({ data: new Blob(['admin-img']) }));
  notificationApi.list.mockImplementation(() => ok({ notifications: [], unreadCount: 0 }));
  aiApi.checkListing.mockImplementation(() => fail(400, { code: 'NOT_FOR_SALE', message: 'WeReUse AI Assistant only checks prices of items for sale.' }));
  ratingApi.forSeller.mockImplementation(() => ok({ summary: { average: 0, count: 0 }, ratings: [] }));
  // end-to-end encryption: no chat keys yet (the chat asks to unlock) - see readyChat() in helpers
  e2eeApi.myKeys.mockImplementation(() => ok({ keys: [] }));
  e2eeApi.publicKeys.mockImplementation(() => ok({ keys: [] }));
  supportApi.unreadCount.mockImplementation(() => ok({ count: 0 }));
  adminApi.supportUnread.mockImplementation(() => ok({ count: 0 }));
  adminApi.teamUnread.mockImplementation(() => ok({ count: 0 }));
  siteApi.get.mockImplementation(() => ok({ about: 'About WeReUse', vision: '', contact: {} })); // the footer loads it
  pickupApi.list.mockImplementation(() => ok({ pickupLocations: [] }));
  aiApi.history.mockImplementation(() => ok({ messages: [], keepDays: 7 })); // the assistant's saved chat
  aiApi.clearHistory.mockImplementation(() => ok({ deleted: 0 }));
  // the Listings page (the home page after login) loads both on open
  categoryApi.listActive.mockImplementation(() => ok({ categories: [] }));
  listingApi.list.mockImplementation(() => ok({ listings: [], pagination: { page: 1, pages: 1, total: 0 } }));
  mapApi.pickupSpots.mockImplementation(() => ok({ spots: [], total: 0 }));
  adminApi.stats.mockImplementation(() => ok({ stats: { pending: 0, verified: 0, rejected: 0, total: 0 } }));
}