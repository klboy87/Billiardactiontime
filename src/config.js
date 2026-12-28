import fs from 'node:fs';

export function loadEnvFile(file = '.env') {
  try {
    for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
      if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
    }
  } catch { /* no .env file: fine */ }
}

export function getConfig(env = process.env) {
  const bool = (v, d) => (v === undefined || v === '' ? d : /^(1|true|yes|on)$/i.test(v));
  let fieldMap = {};
  if (env.FIELD_MAP) {
    try { fieldMap = JSON.parse(env.FIELD_MAP); } catch { throw new Error('FIELD_MAP is not valid JSON'); }
  }
  return {
    port: Number(env.PORT || 3000),
    dbPath: env.DB_PATH || './data/bat.db',
    publicUrl: (env.PUBLIC_URL || 'http://localhost:3000').replace(/\/$/, ''),
    adminToken: env.ADMIN_TOKEN || '',
    webhookSecret: env.WEBHOOK_SECRET || '',
    source: {
      name: env.SOURCE_NAME || 'source',
      url: env.SOURCE_URL || '',
      format: (env.SOURCE_FORMAT || 'json').toLowerCase(),
      token: env.SOURCE_TOKEN || '',
      authHeader: env.SOURCE_AUTH_HEADER || '',
      mode: (env.SOURCE_MODE || 'snapshot').toLowerCase(),
      itemsPath: env.SOURCE_ITEMS_PATH || '',
      pageParam: env.SOURCE_PAGE_PARAM || '',
      pageSize: Number(env.SOURCE_PAGE_SIZE || 500),
      verified: bool(env.SOURCE_VERIFIED, true),
      fieldMap
    },
    syncIntervalMinutes: Number(env.SYNC_INTERVAL_MINUTES ?? 60),
    anthropicKey: env.ANTHROPIC_API_KEY || '',
    scanModel: env.SCAN_MODEL || 'claude-sonnet-5',
    geocoder: (env.GEOCODER || 'census').toLowerCase(),
    geocodePerRun: Number(env.GEOCODE_PER_RUN || 300),
    placesFile: env.PLACES_FILE || '',
    // Google AdSense publisher id ("ca-pub-1234567890123456"). Ads stay off until this is set.
    adsenseClient: /^ca-pub-\d{10,20}$/.test((env.ADSENSE_CLIENT || '').trim()) ? env.ADSENSE_CLIENT.trim() : '',
    // Clickio header tag: the script address from the Clickio dashboard (Tags), e.g. "//s.clickiocdn.com/t/123456/360_light.js".
    // Off until set. With it on, ads from Clickio's bidders load on every public page.
    clickioTag: /^(https:)?\/\/[a-z0-9.-]+\.[a-z]{2,}\/[^\s"'<>]+$/i.test((env.CLICKIO_TAG || '').trim()) ? env.CLICKIO_TAG.trim().replace(/^\/\//, 'https://') : '',
    // AdSense "In-article" ad unit number for ad spaces inside articles (see src/ads.js). Off until set.
    adsenseInArticleSlot: /^\d{6,14}$/.test((env.ADSENSE_INARTICLE_SLOT || '').trim()) ? env.ADSENSE_INARTICLE_SLOT.trim() : '',
    // A video ad partner's player script (https) and the extra hosts it needs. Off until set.
    videoPlayerScript: /^https:\/\/[^\s"'<>]+$/.test((env.VIDEO_PLAYER_SCRIPT || '').trim()) ? env.VIDEO_PLAYER_SCRIPT.trim() : '',
    videoAdHosts: String(env.VIDEO_AD_HOSTS || '').split(/\s+/).filter(h => /^https:\/\/[a-z0-9*.-]+$/i.test(h)).join(' '),
    // Amazon Associates tracking id (e.g. "yoursite-20"). Gear links work without it but only earn with it.
    amazonTag: /^[\w-]{3,40}-2[0-9]$/.test((env.AMAZON_TAG || '').trim()) ? env.AMAZON_TAG.trim() : '',
    // eBay Partner Network campaign id (10 digits): used-gear links earn a commission on eBay sales.
    ebayCampid: /^\d{10}$/.test((env.EBAY_CAMPID || '').trim()) ? env.EBAY_CAMPID.trim() : '',
    // Optional "support the site" page (Buy Me a Coffee, Ko-fi, PayPal.me) and print-on-demand merch store.
    supportUrl: /^https:\/\/\S+$/.test((env.SUPPORT_URL || '').trim()) ? env.SUPPORT_URL.trim() : '',
    merchUrl: /^https:\/\/\S+$/.test((env.MERCH_URL || '').trim()) ? env.MERCH_URL.trim() : '',
    // Free 30-Day Practice Program: key that unlocks the encrypted PDF, and the email service that sends the download link.
    practicePdfKey: (env.PRACTICE_PDF_KEY || '').trim(),
    resendKey: (env.RESEND_API_KEY || '').trim(),
    mailFrom: (env.MAIL_FROM || '').trim(),
    // 2026 Year in Review store: Stripe secret key (sk_live_... or sk_test_...), optional webhook signing secret, and the PDF key.
    stripeKey: (env.STRIPE_SECRET_KEY || '').trim(),
    stripeWebhookSecret: (env.STRIPE_WEBHOOK_SECRET || '').trim(),
    yirPdfKey: (env.YIR_PDF_KEY || '').trim()
  };
}
