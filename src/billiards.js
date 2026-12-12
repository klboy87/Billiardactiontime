// Admin-only 3D billiards game, served at /admin/billiards/.
// Same gate as Shot Line: a browser navigation cannot send the admin bearer token, so a
// successful /api/admin request also sets an HttpOnly cookie scoped to this path. The cookie
// is an HMAC of the admin token plus an expiry and the shared session generation. Logout
// bumps that generation, which rejects this cookie and the Shot Line cookie together.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as SL from './shotline.js';

export const PREFIX = '/admin/billiards';
const COOKIE = 'bat_billiards';
const DIST = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'billiards', 'dist');

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
  '.glb': 'model/gltf-binary',
  '.mp3': 'audio/mpeg',
};

// The build loads its own CSS and JS with relative URLs, plus Barlow from Google fonts.
// frame-ancestors 'self' lets the admin dashboard preview it in an iframe. The rest of the
// site keeps frame-ancestors 'none'. X-Frame-Options SAMEORIGIN matches that, because the
// site-wide header is DENY and would otherwise block the preview.
const CSP = [
  "default-src 'self'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
  "img-src 'self' data: blob:",
  "media-src 'self' blob: data:",
  "font-src https://fonts.gstatic.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "script-src 'self'",
  "connect-src 'self' https://fonts.googleapis.com https://fonts.gstatic.com",
].join('; ');

export function isBilliardsPath(pathname) {
  return pathname === PREFIX || pathname.startsWith(PREFIX + '/');
}

export function contentType(file) {
  return TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream';
}

export function privateHeaders() {
  return {
    'Cache-Control': 'private, no-store',
    'Content-Security-Policy': CSP,
    'Referrer-Policy': 'no-referrer',
    'Vary': 'Cookie, Authorization',
    'X-Frame-Options': 'SAMEORIGIN',
    'X-Robots-Tag': 'noindex, nofollow',
  };
}

export function cookieOk(req, db, token) {
  return SL.cookieOk(req, db, token, COOKIE);
}

export function sessionCookie(db, token, { secure = false } = {}) {
  return SL.sessionCookie(db, token, { secure, name: COOKIE, path: PREFIX });
}

export function clearCookie({ secure = false } = {}) {
  return SL.clearCookie({ secure, name: COOKIE, path: PREFIX });
}

// Absolute path of a built file, or null when the URL escapes the build folder.
export function resolveFile(pathname) {
  let rel = pathname.slice(PREFIX.length).replace(/^\/+/, '');
  try { rel = decodeURIComponent(rel); } catch { return null; }
  if (rel.includes('\0')) return null;
  if (rel === '' || rel.endsWith('/')) rel += 'index.html';
  if (rel.split('/').some(part => part === '' || part === '.' || part === '..')) return null;
  let root = DIST;
  try { root = fs.realpathSync(DIST); } catch { return null; }
  const file = path.resolve(root, rel);
  if (file !== root && !file.startsWith(root + path.sep)) return null;
  let real = file;
  try { real = fs.realpathSync(file); } catch { return null; }
  if (real !== root && !real.startsWith(root + path.sep)) return null;
  try {
    if (!fs.statSync(real).isFile()) return null;
  } catch { return null; }
  return real;
}
