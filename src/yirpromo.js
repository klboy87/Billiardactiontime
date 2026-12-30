// The 2026 Year in Review promo box that goes in every email we send, plus the open-tracking pixel.
// No imports, so the standalone email scripts can use it too.
// The promo box for emails (daily email and others). No price in emails (owner, Dec 30, 2026): people see it on the site. Links go through /go/yir so clicks are counted.
export function emailPromoHtml(publicUrl, src = 'email') {
  const go = `${publicUrl}/go/yir?src=${encodeURIComponent(src)}`;
  // Gmail drops the "background:" shorthand, so colors use bgcolor + background-color. Every line of the box is a link.
  const a = (style, body) => `<a href="${go}" style="text-decoration:none;${style}">${body}</a>`;
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:18px 0;border-collapse:separate"><tr><td bgcolor="#fff8e6" style="background-color:#fff8e6;border:3px solid #e0a21b;border-radius:10px;padding:18px 20px;font-family:Arial,Helvetica,sans-serif;color:#0e1a33">
${a('color:#b45309', '<div style="font-size:13px;font-weight:bold;color:#b45309;letter-spacing:.02em">📖 NEW · DIGITAL MAGAZINE</div>')}
${a('color:#0e1a33', '<div style="font-size:23px;font-weight:bold;line-height:1.2;margin:6px 0 6px;color:#0e1a33">The Weekly Rack 2026 Year in Review</div>')}
${a('color:#1f2937', '<div style="font-size:15px;line-height:1.45;color:#1f2937;margin-bottom:14px">50 pages on the whole 2026 pool season: the world titles, the upsets, the hill-hill finals and the local tours, month by month. Instant PDF download for your phone or computer.</div>')}
<table role="presentation" cellpadding="0" cellspacing="0"><tr><td bgcolor="#1e7b3f" style="background-color:#1e7b3f;border-radius:8px">${a('display:inline-block;color:#ffffff;font-weight:bold;font-size:17px;padding:13px 24px;border:2px solid #1e7b3f;border-radius:8px', 'Get the 2026 Year in Review &rarr;')}</td></tr></table>
<div style="margin-top:10px;font-size:13px">${a('color:#1d4ed8;font-weight:bold;text-decoration:underline', 'See what\'s inside the 50 pages &rarr;')}</div>
</td></tr></table>`;
}
export function emailPromoText(publicUrl, src = 'email') {
  return `NEW DIGITAL MAGAZINE: The Weekly Rack 2026 Year in Review. 50 pages on the whole 2026 pool season, instant PDF download. Get it here: ${publicUrl}/go/yir?src=${encodeURIComponent(src)}`;
}

// A 1x1 picture that counts email opens on the admin dashboard (rough: picture-blocking mail apps don't count it).
export function openPixel(publicUrl, kind, sentDate) {
  return `<img src="${publicUrl}/e/o.gif?m=${encodeURIComponent(kind)}&amp;d=${encodeURIComponent(sentDate || '')}" width="1" height="1" alt="" style="display:block;border:0;width:1px;height:1px;overflow:hidden">`;
}
