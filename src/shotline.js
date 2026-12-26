// Admin-only static app served at /admin/shotline/.
// The admin dashboard keeps the token in localStorage and sends it as a bearer on /api/admin.
// A browser navigation cannot send that header, so a successful admin request also sets an
// HttpOnly cookie scoped to this path. The cookie is an HMAC of the existing admin token
// plus an expiry and a generation; it is not a second password. Logout bumps the generation,
// which rejects cookies that a browser keeps sending.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const PREFIX = '/admin/shotline';
const COOKIE = 'bat_shotline';
const MAX_AGE = 30 * 24 * 60 * 60;
const ADMIN_DIST = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'shotline', 'dist');

// The same app, open to everyone at its own page. Built from the same source into shotline/dist-public
// (vite --mode public). It is not announced: no sitemap entry, noindex, and the only link is in the footer.
// The /shot-line invite page and its sign-up form stay as they are.
export const PUBLIC_PREFIX = '/shot-line/app';
const PUBLIC_DIST = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'shotline', 'dist-public');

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
  '.ico': 'image/x-icon',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

// Camera stays allowed on this route (Permissions-Policy camera=(self), media-src includes blob).
// The site-wide CSP only allows Google fonts, which would block the app's own font files,
// so this route replaces that policy instead of loosening it for the rest of the site.
const CSP = [
  "default-src 'self'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "frame-src 'none'",
  "img-src 'self' data: blob:",
  "media-src 'self' blob: data:",
  "font-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "script-src 'self'",
  "worker-src 'self'",
  "connect-src 'self'",
  "manifest-src 'self'",
].join('; ');

export function isShotlinePath(pathname) {
  return pathname === PREFIX || pathname.startsWith(PREFIX + '/');
}

export function isPublicPath(pathname) {
  return pathname === PUBLIC_PREFIX || pathname.startsWith(PUBLIC_PREFIX + '/');
}

export function contentType(file) {
  return TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream';
}

export function privateHeaders() {
  return {
    'Cache-Control': 'private, no-store',
    'Content-Security-Policy': CSP,
    'Permissions-Policy': 'camera=(self)',
    'Referrer-Policy': 'no-referrer',
    'Vary': 'Cookie, Authorization',
    'X-Robots-Tag': 'noindex, nofollow',
  };
}

// Public copy: no cookie, nothing private. Hashed build files never change, so they cache for a year;
// the page, manifest and service worker are rechecked so an update reaches phones right away.
export function publicHeaders(file) {
  const hashed = file.includes(path.sep + 'assets' + path.sep);
  return {
    'Cache-Control': hashed ? 'public, max-age=31536000, immutable' : 'no-cache',
    'Content-Security-Policy': CSP,
    'Permissions-Policy': 'camera=(self)',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'X-Robots-Tag': 'noindex',
  };
}

function ensureGen(db) {
  db.exec('CREATE TABLE IF NOT EXISTS shotline_session (id INTEGER PRIMARY KEY, gen INTEGER NOT NULL)');
  db.prepare('INSERT OR IGNORE INTO shotline_session (id, gen) VALUES (1, 1)').run();
  return db.prepare('SELECT gen FROM shotline_session WHERE id = 1').get().gen;
}

export function endSession(db) {
  const gen = ensureGen(db);
  db.prepare('UPDATE shotline_session SET gen = ? WHERE id = 1').run(gen + 1);
}

function sign(token, exp, gen) {
  const body = `v1.${exp}.${gen}`;
  const mac = crypto.createHmac('sha256', token).update(body).digest('base64url');
  return `${body}.${mac}`;
}

function readCookie(req, name = COOKIE) {
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i === -1) continue;
    if (part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return '';
}

// Returns { exp, gen } when the cookie was minted from this admin token and has not expired.
// name defaults to the Shot Line cookie. The billiards game uses the same signature and generation.
export function readSession(req, token, name = COOKIE) {
  if (!token) return null;
  const raw = readCookie(req, name);
  const m = /^v1\.(\d+)\.(\d+)\.([A-Za-z0-9_-]{43})$/.exec(raw);
  if (!m) return null;
  const exp = Number(m[1]);
  const gen = Number(m[2]);
  if (!Number.isSafeInteger(exp) || !Number.isSafeInteger(gen)) return null;
  if (exp < Math.floor(Date.now() / 1000)) return null;
  const expected = crypto.createHmac('sha256', token).update(`v1.${m[1]}.${m[2]}`).digest('base64url');
  const got = Buffer.from(m[3]);
  const want = Buffer.from(expected);
  if (got.length !== want.length || !crypto.timingSafeEqual(got, want)) return null;
  return { exp, gen };
}

export function cookieOk(req, db, token, name = COOKIE) {
  const session = readSession(req, token, name);
  if (!session) return false;
  try { return session.gen === ensureGen(db); }
  catch { return false; }
}

function cookieAttrs(cookiePath, secure, extra) {
  return [`Path=${cookiePath}`, 'HttpOnly', 'SameSite=Strict', secure ? 'Secure' : '', extra].filter(Boolean).join('; ');
}

// name and path default to Shot Line. Other admin tools pass their own so logout can
// invalidate every cookie by bumping the shared generation.
export function sessionCookie(db, token, { secure = false, name = COOKIE, path: cookiePath = PREFIX } = {}) {
  if (!token) return clearCookie({ secure, name, path: cookiePath });
  const exp = Math.floor(Date.now() / 1000) + MAX_AGE;
  const value = sign(token, exp, ensureGen(db));
  return `${name}=${value}; ${cookieAttrs(cookiePath, secure, `Max-Age=${MAX_AGE}`)}`;
}

export function clearCookie({ secure = false, name = COOKIE, path: cookiePath = PREFIX } = {}) {
  return `${name}=; ${cookieAttrs(cookiePath, secure, 'Max-Age=0')}`;
}

// Absolute path of a built file, or null when the URL escapes the build folder.
// Admin URLs read shotline/dist; public URLs (/shot-line/app/...) read shotline/dist-public.
export function resolveFile(pathname) {
  const pub = isPublicPath(pathname);
  const DIST = pub ? PUBLIC_DIST : ADMIN_DIST;
  let rel = pathname.slice((pub ? PUBLIC_PREFIX : PREFIX).length).replace(/^\/+/, '');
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
