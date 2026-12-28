// Ad spaces placed inside our own articles (the way big content sites do it), on top of AdSense Auto ads.
// - In-article ads: an AdSense "In-article" ad unit. Create it once in AdSense (Ads > By ad unit > In-article),
//   then set its number as ADSENSE_INARTICLE_SLOT on Railway. Nothing shows until both ADSENSE_CLIENT and it are set.
// - Video spot: a video player from a video ad partner. Set VIDEO_PLAYER_SCRIPT to the https script the partner
//   gives you (and VIDEO_AD_HOSTS to the extra hosts it needs, space separated). Nothing shows until it's set.
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function adSlot(cfg) {
  if (!cfg.adsenseClient || !cfg.adsenseInArticleSlot) return '';
  return `<aside class="ad-spot" aria-label="Advertisement" style="margin:22px 0;text-align:center"><div class="muted" style="font-size:11px;letter-spacing:.08em;text-transform:uppercase;margin-bottom:4px">Advertisement</div>`
    + `<ins class="adsbygoogle" style="display:block;text-align:center" data-ad-layout="in-article" data-ad-format="fluid" data-ad-client="${esc(cfg.adsenseClient)}" data-ad-slot="${esc(cfg.adsenseInArticleSlot)}"></ins></aside>`;
}

export function videoSpot(cfg) {
  if (!cfg.videoPlayerScript) return '';
  return `<aside class="video-spot" aria-label="Video" style="margin:22px 0"><div class="muted" style="font-size:11px;letter-spacing:.08em;text-transform:uppercase;margin-bottom:4px">Video</div>`
    + `<div id="bat-video-player"></div><script async src="${esc(cfg.videoPlayerScript)}"></script></aside>`;
}

// Put an ad before every `every`-th section heading (<h2>) of an article body, at most `max` of them,
// and the video spot before the 2nd heading. Short articles (fewer than 3 headings) get one ad in the middle at most.
export function withAds(cfg, html, { every = 2, max = 4, video = true } = {}) {
  const ad = adSlot(cfg), vid = video ? videoSpot(cfg) : '';
  if (!ad && !vid) return html;
  let n = 0, placed = 0;
  return String(html).replace(/<h2[\s>]/g, m => {
    n++;
    let pre = '';
    if (n === 2 && vid) pre += vid;
    else if (ad && n > 1 && (n - 1) % every === 0 && placed < max) { pre += ad; placed++; }
    return pre + m;
  });
}
