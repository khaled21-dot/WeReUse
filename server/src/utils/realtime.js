'use strict';
/**
 * Real-time push with Socket.IO.
 *
 * Design: every WRITE (send a message, make / answer an offer, mark read) is a normal REST call, so
 * it uses the same login, validation and rate limits as the rest of the API. Socket.IO only PUSHES
 * the result to the people involved, so their screens update instantly:
 *
 *   message:new          { conversationId, message }      a new message (also system lines)
 *   offer:updated        { conversationId, message }      an offer was accepted / declined / withdrawn / replaced
 *   conversation:read    { conversationId, readAt }       the other person opened the chat ("Seen")
 *   unread:update        { count }                        total unread messages for the navbar badge
 *   notification:new     {}                               the bell should reload
 *
 * Each student joins a private room "user:<id>"; events are sent to rooms, never broadcast.
 * socket.io is loaded only when the server starts, so everything else works without it.
 */
const { CLIENT_URLS, COOKIE_NAME } = require('../config/env');
const { verifyToken } = require('./token');

let io = null;
const room = (userId) => `user:${userId}`;
const ADMINS_ROOM = 'admins';
const adminRoom = (adminId) => `admin:${adminId}`; // one admin's own tabs (admin-to-admin messages)

/** "a=1; b=2" -> { a: "1", b: "2" } */
function parseCookies(header) {
  const out = {};
  String(header || '')
    .split(';')
    .forEach((part) => {
      const i = part.indexOf('=');
      if (i < 1) return;
      const name = part.slice(0, i).trim();
      let value = part.slice(i + 1).trim();
      if (value.startsWith('"') && value.endsWith('"')) value = value.slice(1, -1);
      try {
        out[name] = decodeURIComponent(value);
      } catch {
        out[name] = value;
      }
    });
  return out;
}

/** The same checks as the `protect` middleware, for a socket handshake. Returns the student, or null. */
async function authenticate(cookieHeader) {
  const token = parseCookies(cookieHeader)[COOKIE_NAME];
  if (!token) return null;
  let payload;
  try {
    payload = verifyToken(token);
  } catch {
    return null;
  }
  if (payload.type === 'admin') {
    // admins chat through their marketplace account (utils/staffAccount): join THAT account's room
    const Admin = require('../models/Admin');
    const admin = await Admin.findById(payload.id).select('name avatar status passwordChangedAt');
    if (!admin || admin.status !== 'active') return null;
    if (admin.passwordChangedAt && payload.iat < Math.floor(admin.passwordChangedAt.getTime() / 1000)) return null;
    const staff = await require('./staffAccount').staffAccountFor(admin);
    if (staff) staff.supportAdminId = String(admin._id); // this socket also joins the admin team's room
    return staff;
  }
  if (payload.type !== 'student') return null;

  const User = require('../models/User'); // loaded here so this file has no start-up dependencies
  const user = await User.findById(payload.id).select('status suspendedUntil passwordChangedAt');
  if (user) await require('./moderation').refreshSuspension(user);
  if (!user || user.status !== 'active') return null;
  if (user.passwordChangedAt && payload.iat < Math.floor(user.passwordChangedAt.getTime() / 1000)) return null;
  return user;
}

/** Attaches Socket.IO to the HTTP server. Returns false when the package is not installed. */
function init(httpServer) {
  let Server;
  try {
    ({ Server } = require('socket.io'));
  } catch {
    return false;
  }

  io = new Server(httpServer, {
    serveClient: false,
    // answer on "/socket.io" as well as "/socket.io/": the production app asks without the slash (that is the
    // form Vercel's rewrite forwards), also when it is opened straight from this server
    addTrailingSlash: false,
    // Behind Vercel's rewrite the chat uses long-polling: keep each poll short so no proxy times it out
    pingInterval: 15000,
    pingTimeout: 20000,
    cors: { origin: CLIENT_URLS, credentials: true },
    // Browsers do not apply CORS to WebSockets, so the Origin is checked here (blocks other websites
    // from opening a socket with a visitor's cookie).
    allowRequest: (req, callback) => {
      const origin = req.headers.origin;
      callback(null, !origin || CLIENT_URLS.includes(origin));
    },
  });

  io.use(async (socket, next) => {
    try {
      const user = await authenticate(socket.handshake.headers.cookie);
      if (!user) return next(new Error('unauthorized'));
      socket.data.userId = String(user._id);
      socket.data.isAdmin = Boolean(user.supportAdminId);
      socket.data.adminId = user.supportAdminId || null;
      return next();
    } catch {
      return next(new Error('unauthorized'));
    }
  });

  io.on('connection', (socket) => {
    socket.join(room(socket.data.userId));
    if (socket.data.isAdmin) {
      socket.join(ADMINS_ROOM); // support chat: every admin hears about new messages
      socket.join(adminRoom(socket.data.adminId)); // messages from other admins
    }
  });
  return true;
}

/** Sends an event to every open tab / device of one student. Never throws: chat still works without sockets. */
function emitToUser(userId, event, payload = {}) {
  if (!io || !userId) return;
  try {
    io.to(room(userId)).emit(event, payload);
  } catch (err) {
    console.error('Real-time push failed:', err.message);
  }
}

/** Closes every open socket of a student (e.g. right after an admin blocks them). */
function disconnectUser(userId) {
  if (!io || !userId) return;
  try {
    io.in(room(userId)).disconnectSockets(true);
  } catch (err) {
    console.error('Could not disconnect the student:', err.message);
  }
}

const isActive = () => Boolean(io);
const setIo = (fake) => {
  io = fake; // tests
};

async function shutdown() {
  if (!io) return;
  const current = io;
  io = null;
  await new Promise((resolve) => current.close(() => resolve()));
}

/** Sends an event to every admin who is online (support chat). Never throws. */
function emitToAdmins(event, payload = {}) {
  if (!io) return;
  try {
    io.to(ADMINS_ROOM).emit(event, payload);
  } catch (err) {
    console.error('Real-time push to admins failed:', err.message);
  }
}

/** Sends an event to every open tab of ONE admin (admin-to-admin messages). Never throws. */
function emitToAdmin(adminId, event, payload = {}) {
  if (!io || !adminId) return;
  try {
    io.to(adminRoom(adminId)).emit(event, payload);
  } catch (err) {
    console.error('Real-time push to an admin failed:', err.message);
  }
}

module.exports = { init, emitToUser, emitToAdmins, emitToAdmin, disconnectUser, isActive, setIo, shutdown, parseCookies, authenticate, room };