import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  // Where the Express API runs (must match PORT in server/.env)
  const apiTarget = env.VITE_API_PROXY || 'http://127.0.0.1:5050';

  // While the API restarts, print one short line instead of a stack trace for every request
  let lastNotice = 0;
  const quiet = (proxy) => {
    proxy.on('error', (err, req, res) => {
      if (Date.now() - lastNotice > 5000) {
        lastNotice = Date.now();
        const why = err.code === 'ECONNREFUSED' ? 'is not running (or is restarting)' : `failed (${err.code || err.message})`;
        console.log(`[proxy] the API at ${apiTarget} ${why} - requests will work again once it is up.`);
      }
      if (res && typeof res.writeHead === 'function' && !res.headersSent) {
        res.writeHead(503, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: false, code: 'API_UNAVAILABLE', message: 'The server is restarting. Please try again in a moment.' }));
      } else if (res && typeof res.destroy === 'function') {
        res.destroy(); // a WebSocket: the chat reconnects by itself
      }
    });
  };
  const proxy = {
    '/api': { target: apiTarget, changeOrigin: true, configure: quiet },
    '/socket.io': { target: apiTarget, changeOrigin: true, ws: true, configure: quiet },
  };

  return {
    plugins: [react()],
    server: {
      port: 5173,
      // The browser talks to /api on the SAME origin as the React app, and Vite forwards it
      // to Express. That keeps the httpOnly login cookie simple and avoids CORS problems.
      // /socket.io carries the real-time chat (WebSocket), so it needs ws: true
      proxy,
    },
    preview: {
      port: 5173,
      proxy,
    },
    test: {
      environment: 'jsdom',
      globals: true,
      setupFiles: './src/test/setup.js',
      css: false,
    },
  };
});