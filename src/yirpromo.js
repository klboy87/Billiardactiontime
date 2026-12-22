// The 2026 Year in Review promo box that goes in every email we send, plus the open-tracking pixel.
// No imports, so the standalone email scripts can use it too.
// The promo box for emails (daily email and others). Links go through /go/yir so clicks are counted.
export function emailPromoHtml(publicUrl, src = 'email') {
  const go = `${publicUrl}/go/yir?src=${encodeURIComponent(src)}`;
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:18px 0;border-collapse:separate"><tr><td style="background:#0e1a33;border-top:4px solid #f2b632;border-radius:10px;padding:18px 20px;font-family:Arial,Helvetica,sans-serif;color:#ffffff">
<div style="font-size:13px;font-weight:bold;color:#f2b632;letter-spacing:.02em">🔒 NEW · THE WEEKLY RACK 2026 YEAR IN REVIEW</div>
<div style="font-size:22px;font-weight:bold;line-height:1.2;margin:6px 0 6px">50 pages, locked until you're in</div>
<div style="font-size:15px;line-height:1.45;color:#cdd5e6;margin-bottom:14px">The whole 2026 pool season in one digital magazine: world titles, upsets, hill-hill finals and the local tours. Instant download, $19.99.</div>
<a href="${go}" style="display:inline-block;background:#1e7b3f;color:#ffffff;text-decoration:none;font-weight:bold;font-size:16px;padding:12px 22px;border-radius:8px">Unlock all 50 pages →</a>
</td></tr></table>`;
}
export function emailPromoText(publicUrl, src = 'email') {
  return `NEW: The Weekly Rack 2026 Year in Review. 50 pages, locked until you're in. The whole 2026 pool season in one digital magazine, $19.99 instant download: ${publicUrl}/go/yir?src=${encodeURIComponent(src)}`;
}

// A 1x1 picture that counts email opens on the admin dashboard (rough: picture-blocking mail apps don't count it).
export function openPixel(publicUrl, kind, sentDate) {
  return `<img src="${publicUrl}/e/o.gif?m=${encodeURIComponent(kind)}&amp;d=${encodeURIComponent(sentDate || '')}" width="1" height="1" alt="" style="display:block;border:0;width:1px;height:1px;overflow:hidden">`;
}
