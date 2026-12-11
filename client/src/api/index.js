import api from './client.js';

export const authApi = {
  register: (formData) => api.post('/auth/register', formData),
  verifyEmail: (email, code) => api.post('/auth/verify-email', { email, code }), // step 2: creates the account
  resendCode: (email) => api.post('/auth/resend-code', { email }),
  login: (body) => api.post('/auth/login', body), // admins: answers { codeRequired, ticket } (step 1 of 2)
  verifyLoginCode: (ticket, code) => api.post('/auth/login/verify-code', { ticket, code }), // admins: step 2
  resendLoginCode: (ticket) => api.post('/auth/login/resend-code', { ticket }),
  logout: () => api.post('/auth/logout'),
  me: () => api.get('/auth/me'),
  forgotPassword: (email) => api.post('/auth/forgot-password', { email }), //  step 1: e-mails a 6-digit code
  resetPassword: (body) => api.post('/auth/reset-password', body), //          { email, code, newPassword, confirmPassword }
};

export const verificationApi = {
  resubmit: (formData) => api.post('/verification/resubmit', formData),
  // Returns the image as a Blob. It needs the login cookie, so it cannot be a plain <img src>.
  idCard: (userId) => api.get(`/verification/id-card/${userId}`, { responseType: 'blob' }),
};

// The public About and Contact pages (admins edit them)
export const siteApi = {
  get: () => api.get('/site'),
  update: (body) => api.put('/admin/site', body), // { about, contact: { email, phone, address, hours, note } }
};

export const adminApi = {
  stats: () => api.get('/admin/stats'),
  admins: () => api.get('/admin/admins'), // the admin team (every admin can see it)
  // another admin, never yourself. mode: 'student' (stays as a student, default) | 'delete' (account removed)
  removeAdmin: (adminId, { mode = 'student', reason = '' } = {}) => api.delete(`/admin/admins/${adminId}`, { data: { mode, reason } }),
  // admin messages: private chats between admins
  teamChats: () => api.get('/admin/team-chats'),
  teamUnread: () => api.get('/admin/team-chats/unread-count'),
  teamChat: (adminId, params) => api.get(`/admin/team-chats/${adminId}`, { params }),
  teamSend: (adminId, text) => api.post(`/admin/team-chats/${adminId}/messages`, { text }),
  teamRead: (adminId) => api.post(`/admin/team-chats/${adminId}/read`),
  idCard: (adminId) => api.get(`/admin/id-card/${adminId}`, { responseType: 'blob' }), // the admin's own ID card
  list: (params) => api.get('/admin/verifications', { params }),
  approve: (id) => api.patch(`/admin/verifications/${id}/approve`),
  promote: (studentId, phone) => api.post(`/admin/students/${studentId}/promote`, { phone }), // student -> admin
  reject: (id, reason) => api.patch(`/admin/verifications/${id}/reject`, { reason }),
  // demo wallets
  wallets: (params) => api.get('/admin/wallets', { params }), //                      { search, page, limit }
  walletHistory: (userId) => api.get(`/admin/wallets/${userId}/transactions`),
  adjustWallet: (userId, body) => api.post(`/admin/wallets/${userId}/adjust`, body), // { type: credit|debit, amount, note? }
  // complaint box
  complaints: (params) => api.get('/admin/complaints', { params }), //                { status, page, limit }
  updateComplaint: (id, body) => api.patch(`/admin/complaints/${id}`, body), //       { status, adminResponse? }
  // report box + blocking / removing students
  reports: (params) => api.get('/admin/reports', { params }), //                      { status, page, limit }
  updateReport: (id, body) => api.patch(`/admin/reports/${id}`, body), //             { status, adminNote? }
  moderate: (userId, body) => api.post(`/admin/users/${userId}/moderate`, body), //   { action: suspend|ban|restore, days?, reason?, reportId? }
  deleteUser: (userId, reason) => api.delete(`/admin/users/${userId}`, { data: { reason } }),
  // support chat with students
  supportThreads: (params) => api.get('/admin/support', { params }), //   { status: open|closed|all, search }
  supportUnread: () => api.get('/admin/support/unread-count'),
  supportThread: (id, params) => api.get(`/admin/support/${id}`, { params }),
  supportReply: (id, text) => api.post(`/admin/support/${id}/messages`, { text }),
  supportRead: (id) => api.post(`/admin/support/${id}/read`),
  supportStatus: (id, status) => api.patch(`/admin/support/${id}`, { status }),
};

export const notificationApi = {
  list: () => api.get('/notifications'),
  markRead: (id) => api.patch(`/notifications/${id}/read`),
  markAllRead: () => api.patch('/notifications/read-all'),
};

export const profileApi = {
  update: (body) => api.patch('/profile', body),
  changePassword: (body) => api.post('/profile/password', body),
  requestEmailChange: (body) => api.post('/profile/email/request', body),
  confirmEmailChange: (code) => api.post('/profile/email/confirm', { code }),
  resendEmailChange: () => api.post('/profile/email/resend'),
  cancelEmailChange: () => api.delete('/profile/email'),
  uploadAvatar: (file) => {
    const form = new FormData();
    form.append('avatar', file);
    return api.post('/profile/avatar', form);
  },
  removeAvatar: () => api.delete('/profile/avatar'),
};

export const categoryApi = {
  list: (params) => api.get('/admin/categories', { params }), // READ   (admin: all categories)
  create: (body) => api.post('/admin/categories', body), //       CREATE
  update: (id, body) => api.patch(`/admin/categories/${id}`, body), // UPDATE (rename / enable / disable)
  remove: (id) => api.delete(`/admin/categories/${id}`), //        DELETE
  listActive: () => api.get('/categories'), // any logged-in student: ACTIVE categories only
};

export const listingApi = {
  list: (params) => api.get('/listings', { params }), //             browse + search + filter (any logged-in user)
  mine: (params) => api.get('/listings/mine', { params }), //        the logged-in student's own items
  get: (id) => api.get(`/listings/${id}`),
  create: (formData) => api.post('/listings', formData), //          verified students only (multipart: text + photos)
  setStatus: (id, status) => api.patch(`/listings/${id}/status`, { status }), // "available" | "closed"
  update: (id, formData) => api.patch(`/listings/${id}`, formData), //  owner only (multipart: text + keepImages + new photos)
  remove: (id) => api.delete(`/listings/${id}`),
};

export const chatApi = {
  start: (listingId) => api.post('/conversations', { listingId }), //         open (or reopen) a chat about an item
  list: () => api.get('/conversations'), //                                    my inbox
  unreadCount: () => api.get('/conversations/unread-count'), //                number for the navbar badge
  get: (id) => api.get(`/conversations/${id}`),
  messages: (id, params) => api.get(`/conversations/${id}/messages`, { params }), // { before, limit }
  send: (id, body) => api.post(`/conversations/${id}/messages`, body), //     { encrypted } or { offer: { kind, amount | item }, encrypted? }
  answer: (id, messageId, action) => api.patch(`/conversations/${id}/messages/${messageId}/offer`, { action }), // accept | decline | withdraw
  markRead: (id) => api.post(`/conversations/${id}/read`),
};

// ---- demo payments ----
export const walletApi = {
  get: () => api.get('/wallet'), // { balance, transactions }
};

export const orderApi = {
  checkout: (params) => api.get('/orders/checkout', { params }), //   { listingId, conversationId? } -> price, balance, pickup spots
  create: (body) => api.post('/orders', body), //                     { listingId, pickupLocationId, expectedAmount, conversationId? }
  list: (role) => api.get('/orders', { params: { role } }), //        "buying" | "selling"
  rate: (orderId, body) => api.post(`/orders/${orderId}/rating`, body), // { stars, comment? }
};

export const ratingApi = {
  forSeller: (sellerId) => api.get(`/ratings/seller/${sellerId}`),
};

export const pickupApi = {
  list: () => api.get('/profile/pickup-locations'),
  add: (body) => api.post('/profile/pickup-locations', body), // { label, details?, lat?, lng?, accuracy?, address? }
  remove: (id) => api.delete(`/profile/pickup-locations/${id}`),
};

export const complaintApi = {
  create: (body) => api.post('/complaints', body), // { category, subject, description, orderId? }
  mine: () => api.get('/complaints/mine'),
};

// ---- public student profiles, ratings and reports ----
export const userApi = {
  profile: (id) => api.get(`/users/${id}`),
  rate: (id, body) => api.put(`/users/${id}/rating`, body), // { stars, comment? } - one rating per student, can be changed
  removeRating: (id) => api.delete(`/users/${id}/rating`),
  report: (id, body) => api.post(`/users/${id}/report`, body), // { reason, details }
  myReports: () => api.get('/users/reports/mine'),
};

// ---- WeReUse AI Assistant (the project's own price assistant) ----
export const aiApi = {
  checkListing: (listingId) => api.get(`/ai/listings/${listingId}/price-check`), // fair range + verdict for an item for sale
  estimate: (body) => api.post('/ai/price-estimate', body), // { title, category?, condition, usedValue?, usedUnit?, price? }
  model: () => api.get('/ai/model'), //                   admin: accuracy and training facts
  retrain: () => api.post('/ai/model/retrain'), //        admin
  ask: (message) => api.post('/ai/assistant', { message }), // the assistant chat: { reply, kind, listings?, browseLink?, links, suggestions }
  history: () => api.get('/ai/assistant/history'), //       { messages (last 7 days, oldest first), keepDays }
  clearHistory: () => api.delete('/ai/assistant/history'), // "Clear chat"
};

// ---- end-to-end encrypted chat: key directory (the server never sees private keys or message text) ----
export const e2eeApi = {
  myKeys: () => api.get('/e2ee/keys'), //                          my key pairs (public + password-wrapped private)
  createKey: (body) => api.post('/e2ee/keys', body), //            { password, keyId, publicKey, wrapped }
  publicKeys: (ids) => api.get('/e2ee/public-keys', { params: { ids: ids.join(',') } }),
  userKey: (userId) => api.get(`/e2ee/users/${userId}/key`),
};

// ---- pickup map (Leaflet + OpenStreetMap, Bangladesh) ----
export const mapApi = {
  pickupSpots: (params) => api.get('/map/pickup-spots', { params }), // { q?, lat?, lng?, radiusKm? }
  geocode: (q) => api.get('/map/geocode', { params: { q } }), //         places in Bangladesh
  reverse: (lat, lng) => api.get('/map/reverse', { params: { lat, lng } }),
};

// ---- support chat with the admin team ("WeReUse Support") ----
export const supportApi = {
  get: (params) => api.get('/support', { params }), //       my conversation + messages ({ before } for older)
  unreadCount: () => api.get('/support/unread-count'),
  send: (text) => api.post('/support/messages', { text }),
  markRead: () => api.post('/support/read'),
};
