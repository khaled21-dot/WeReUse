import axios from 'axios';
import { isRecentlyActive } from '../utils/activity';

// In development Vite proxies "/api" to the Express server (see vite.config.js).
const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '/api',
  withCredentials: true, // send the httpOnly login cookie
  timeout: 30000,
});

// Requests made while the person is using the app keep the login alive (30 minutes from the last
// activity). Background refreshes made while nobody is there do not.
api.interceptors.request.use((config) => {
  if (isRecentlyActive()) config.headers.set('X-User-Active', '1');
  return config;
});

// The login ended (timed out) while the app was open: tell AuthContext, which shows the login page.
export const SESSION_EXPIRED_EVENT = 'wereuse:session-expired';
api.interceptors.response.use(undefined, (error) => {
  const data = error?.response?.data;
  if (error?.response?.status === 401 && data && data.code === 'SESSION_EXPIRED') {
    window.dispatchEvent(new CustomEvent(SESSION_EXPIRED_EVENT, { detail: { message: data.message } }));
  }
  return Promise.reject(error);
});

/** Turns any axios error into { status, message, code, fieldErrors } for the UI. */
export function parseApiError(error) {
  if (error?.response) {
    const { data, status } = error.response;
    const isJson = data && typeof data === 'object' && !(typeof Blob !== 'undefined' && data instanceof Blob);
    return {
      status,
      message: (isJson && data.message) || 'Something went wrong. Please try again.',
      code: isJson ? data.code : undefined,
      fieldErrors: (isJson && data.errors) || {},
      details: (isJson && data.details) || {},
    };
  }
  if (error?.code === 'ECONNABORTED') {
    return { status: 0, message: 'The request took too long. Please try again.', code: 'TIMEOUT', fieldErrors: {} };
  }
  return {
    status: 0,
    message: 'Cannot reach the server. Make sure the backend is running.',
    code: 'NETWORK',
    fieldErrors: {},
  };
}

export default api;
