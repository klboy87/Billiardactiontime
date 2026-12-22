// Free 30-Day Pool Practice Program for email subscribers.
// - Every new subscriber gets an email right away with a one-time download link (practice_links row, source 'signup').
// - The owner can make one-time links for people already on the list and send them personally (source 'owner').
// - A link downloads the PDF once. Repeat requests in the first 10 minutes still work (phones often fetch a PDF twice,
//   or a download gets cut off); after that the link shows "already used". Every attempt is logged.
// - The PDF is stored encrypted in the public repo (content/practice/program.pdf.enc) and decrypted with
//   PRACTICE_PDF_KEY (64 hex chars, set only on Railway), so it can't be taken from GitHub.
// - Email goes out through Resend (RESEND_API_KEY, MAIL_FROM). Without them, links wait and send once they're set.
import crypto from 'node:crypto';
import fs from 'node:fs';
import { emailPromoHtml, emailPromoText, openPixel } from './yirpromo.js';

export const GRACE_MS = 10 * 60 * 1000;
const REPLY_TO = 'billiardactiontime@gmail.com';

export function initPracticeTables(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS practice_links (
    token TEXT PRIMARY KEY, email TEXT NOT NULL, source TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    emailed_at TEXT, email_error TEXT, email_tries INTEGER NOT NULL DEFAULT 0,
    downloaded_at TEXT, downloads INTEGER NOT NULL DEFAULT 0, blocked INTEGER NOT NULL DEFAULT 0, last_attempt_at TEXT
  );
  CREATE INDEX IF NOT EXISTS practice_links_email ON practice_links(email);`);
}

export function loadPdf(encFile, keyHex) {
  if (!/^[0-9a-f]{64}$/i.test(keyHex || '') || !fs.existsSync(encFile)) return null;
  try {
    const buf = fs.readFileSync(encFile);
    const d = crypto.createDecipheriv('aes-256-gcm', Buffer.from(keyHex, 'hex'), buf.subarray(0, 12));
    d.setAuthTag(buf.subarray(12, 28));
    return Buffer.concat([d.update(buf.subarray(28)), d.final()]);
  } catch { return null; }
}

export function encryptPdf(pdf, keyHex) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', Buffer.from(keyHex, 'hex'), iv);
  const body = Buffer.concat([c.update(pdf), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]);
}

export function makeLink(db, email, source) {
  const token = crypto.randomBytes(18).toString('base64url');
  db.prepare('INSERT INTO practice_links (token, email, source) VALUES (?,?,?)').run(token, email, source);
  return token;
}

// The result of using a link: 'ok' (send the file), 'used' (already downloaded), 'missing' (no such link).
export function useLink(db, token, now = Date.now()) {
  const row = db.prepare('SELECT * FROM practice_links WHERE token = ?').get(String(token || ''));
  if (!row) return { status: 'missing' };
  const stamp = new Date(now).toISOString();
  if (!row.downloaded_at) {
    db.prepare('UPDATE practice_links SET downloaded_at = ?, downloads = downloads + 1, last_attempt_at = ? WHERE token = ?').run(stamp, stamp, row.token);
    return { status: 'ok', row };
  }
  if (now - Date.parse(row.downloaded_at) < GRACE_MS) {
    db.prepare('UPDATE practice_links SET downloads = downloads + 1, last_attempt_at = ? WHERE token = ?').run(stamp, row.token);
    return { status: 'ok', row };
  }
  db.prepare('UPDATE practice_links SET blocked = blocked + 1, last_attempt_at = ? WHERE token = ?').run(stamp, row.token);
  return { status: 'used', row };
}

export function linkUrl(publicUrl, token) { return `${publicUrl}/download/practice-program?t=${token}`; }

export function emailContent(url) {
  const site = (() => { try { return new URL(url).origin; } catch { return 'https://billiardactiontime.com'; } })();
  const subject = 'Your free 30-Day Pool Practice Program 🎱';
  const text = `Thanks for signing up with Billiard Action Time!

Here's your free 30-Day Pool Practice Program: 30 days of drills with table diagrams, a test every week to track your progress, and a certificate for when you finish.

Download it here:
${url}

IMPORTANT: this is a ONE-TIME download link. It works once, so save the PDF to your phone or computer as soon as it opens.

Every morning we'll also send you tournaments, results and live streams.

${emailPromoText(site, 'email-practice')}

See you on the table,
The Billiard Action Time team
https://billiardactiontime.com`;
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;color:#1a1a1a;line-height:1.5">
<h1 style="font-size:22px;margin:0 0 12px">Your free 30-Day Pool Practice Program 🎱</h1>
<p>Thanks for signing up with Billiard Action Time!</p>
<p>Here's your program: <b>30 days of drills</b> with table diagrams, a test every week to track your progress, and a certificate for when you finish.</p>
<p style="text-align:center;margin:24px 0"><a href="${url}" style="background-color:#0f7a3d;color:#fff;text-decoration:none;font-weight:bold;padding:14px 26px;border-radius:8px;display:inline-block">Download my 30-Day Program (PDF)</a></p>
<p style="background-color:#fff4d6;border:1px solid #f0c24b;border-radius:8px;padding:12px"><b>⚠️ One-time download:</b> this link works <b>once</b>. Save the PDF to your phone or computer as soon as it opens.</p>
<p>Every morning we'll also send you tournaments, results and live streams.</p>
${emailPromoHtml(site, 'email-practice')}
<p>See you on the table,<br>The Billiard Action Time team<br><a href="https://billiardactiontime.com">billiardactiontime.com</a></p>
${openPixel(site, 'practice', new Date().toISOString().slice(0, 10))}
</div>`;
  return { subject, text, html };
}

export function makeMailer(env, fetchFn = fetch) {
  const key = (env.RESEND_API_KEY || '').trim();
  const from = (env.MAIL_FROM || '').trim();
  if (!key || !from) return null;
  return async ({ to, subject, text, html }) => {
    const r = await fetchFn('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from, to: [to], reply_to: REPLY_TO, subject, text, html })
    });
    if (!r.ok) throw new Error(`email service said ${r.status}: ${(await r.text()).slice(0, 200)}`);
  };
}

// Send the welcome email for one link; records success or the error.
export async function sendLink(db, mailer, publicUrl, token) {
  const row = db.prepare('SELECT * FROM practice_links WHERE token = ?').get(token);
  if (!row || row.emailed_at || !mailer) return false;
  db.prepare('UPDATE practice_links SET email_tries = email_tries + 1 WHERE token = ?').run(token);
  try {
    await mailer({ to: row.email, ...emailContent(linkUrl(publicUrl, token)) });
    db.prepare("UPDATE practice_links SET emailed_at = datetime('now'), email_error = NULL WHERE token = ?").run(token);
    return true;
  } catch (e) {
    db.prepare('UPDATE practice_links SET email_error = ? WHERE token = ?').run(String(e.message).slice(0, 300), token);
    return false;
  }
}

// Sign-up links not emailed yet (email not set up, or a failed send): retry, up to 5 tries, for 7 days.
export async function sendPending(db, mailer, publicUrl) {
  if (!mailer) return 0;
  const rows = db.prepare("SELECT token FROM practice_links WHERE source = 'signup' AND emailed_at IS NULL AND email_tries < 5 AND created_at > datetime('now','-7 days')").all();
  let n = 0;
  for (const r of rows) if (await sendLink(db, mailer, publicUrl, r.token)) n++;
  return n;
}

export function listLinks(db) {
  return db.prepare(`SELECT token, email, source, created_at AS createdAt, emailed_at AS emailedAt, email_error AS emailError,
    downloaded_at AS downloadedAt, downloads, blocked FROM practice_links ORDER BY created_at DESC, rowid DESC LIMIT 1000`).all();
}

export function stats(db) {
  return db.prepare(`SELECT count(*) AS links, sum(emailed_at IS NOT NULL) AS emailed, sum(downloaded_at IS NOT NULL) AS downloaded,
    sum(blocked) AS blocked, sum(source = 'signup') AS signup, sum(source = 'owner') AS owner FROM practice_links`).get();
}

// One owner link for every subscriber who has no link yet (sign-up or owner). Returns the new ones.
export function makeOwnerLinks(db, publicUrl) {
  const emails = db.prepare('SELECT email FROM subscribers WHERE email NOT IN (SELECT email FROM practice_links) ORDER BY id').all();
  return emails.map(({ email }) => ({ email, url: linkUrl(publicUrl, makeLink(db, email, 'owner')) }));
}
