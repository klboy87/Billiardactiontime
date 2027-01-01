// Turns what a visitor's browser tells us into the plain labels the admin dashboard shows:
// which page they viewed and where they came from. Only these labels are stored.

// Known crawlers, uptime checkers, scanners and scripts. Real browsers never send these.
const BOT_UA = /bot|crawl|spider|slurp|scan|check|monitor|preview|fetch|curl|wget|python|go-http|node|axios|okhttp|java\/|libwww|httpclient|headless|phantom|lighthouse|pagespeed|facebookexternalhit|embedly|leakix|censys|zgrab|masscan|nmap/i;
export function isBot(ua) {
  const s = String(ua || '').trim();
  return !s || s.length < 20 || BOT_UA.test(s) || SITE_CHECK.test(s);
}
// Our own checks of the site (the assistant testing pages) add "BATSiteCheck" to their browser name, so they are
// counted on their own instead of as visitors.
export const SITE_CHECK = /BATSiteCheck|BATSiteIndex/;

// Bots, crawlers and scripts that say what they are: a plain name for the admin's "Bots" table.
const BOT_NAMES = [
  [/BATSiteCheck/, 'Our own site checks'], [/BATSiteIndex/, 'Our site search (reading our own pages)'],
  [/Googlebot|Google-InspectionTool|GoogleOther|Storebot-Google|Google-Extended/i, 'Google (search crawler)'], [/AdsBot-Google|Mediapartners-Google/i, 'Google Ads crawler'],
  [/APIs-Google|FeedFetcher-Google|Google-Read-Aloud|Google Favicon/i, 'Google (other fetchers)'],
  [/bingbot|BingPreview|msnbot|adidxbot/i, 'Bing (search crawler)'], [/DuckDuckBot|DuckAssistBot/i, 'DuckDuckGo crawler'], [/YandexBot|Yandex/i, 'Yandex crawler'],
  [/Baiduspider/i, 'Baidu crawler'], [/Applebot/i, 'Apple (Siri/Spotlight) crawler'], [/Amazonbot/i, 'Amazon crawler'],
  [/GPTBot|ChatGPT-User|OAI-SearchBot/i, 'ChatGPT / OpenAI crawler'], [/ClaudeBot|Claude-User|Claude-SearchBot|anthropic/i, 'Claude / Anthropic crawler'],
  [/PerplexityBot|Perplexity-User/i, 'Perplexity crawler'], [/CCBot/i, 'Common Crawl'], [/Bytespider|TikTokSpider/i, 'TikTok / ByteDance crawler'],
  [/meta-externalagent|facebookexternalhit|facebookcatalog|meta-externalfetcher/i, 'Facebook / Meta link preview'], [/Twitterbot/i, 'X (Twitter) link preview'],
  [/LinkedInBot/i, 'LinkedIn link preview'], [/Slackbot/i, 'Slack link preview'], [/Discordbot/i, 'Discord link preview'], [/TelegramBot/i, 'Telegram link preview'],
  [/WhatsApp/i, 'WhatsApp link preview'], [/Pinterestbot|Pinterest\//i, 'Pinterest crawler'], [/redditbot/i, 'Reddit link preview'], [/Iframely|Embedly/i, 'Link preview services'],
  [/AhrefsBot|AhrefsSiteAudit/i, 'Ahrefs (SEO tool)'], [/SemrushBot|SiteAuditBot/i, 'Semrush (SEO tool)'], [/MJ12bot/i, 'Majestic (SEO tool)'], [/DotBot/i, 'Moz (SEO tool)'],
  [/DataForSeoBot|serpstatbot|BLEXBot|SeznamBot|PetalBot|barkrowler/i, 'Other SEO / search crawlers'],
  [/UptimeRobot|Pingdom|StatusCake|Better Uptime|uptime/i, 'Uptime monitors'], [/Lighthouse|PageSpeed|Chrome-Lighthouse|GTmetrix/i, 'Page speed testers'],
  [/HeadlessChrome|Headless|PhantomJS|Puppeteer|Playwright|Selenium/i, 'Headless browsers (automated)'],
  [/censys|zgrab|masscan|nmap|leakix|Expanse|Nuclei|scan/i, 'Security scanners'],
  [/curl|wget|python|go-http|node-fetch|axios|okhttp|java\/|libwww|httpclient|undici|aiohttp|Scrapy/i, 'Scripts and code (curl, Python...)']
];
export function botName(ua) {
  const s = String(ua || '').trim();
  if (!s) return 'No browser name (script)';
  for (const [re, name] of BOT_NAMES) if (re.test(s)) return name;
  return s.length < 20 ? 'Short/fake browser name (script)' : 'Other bots';
}

// Pages the site's browser app can report. Anything else is dropped, so a stranger can't
// fill the dashboard with junk labels.
export const PAGES = {
  home: 'Home', search: 'Search', states: 'Browse by State', calendar: 'Calendar', near: 'Near Me',
  tournament: 'Tournament Details', venues: 'Venues', venue: 'Venue Details', post: 'Post a Tournament',
  scan: 'Flyer Scanner', claim: 'Claim a Tournament', report: 'Report a Problem', alerts: 'Alerts',
  newsletter: 'Newsletter', account: 'My Account', games: 'Games', results: 'Results', scout: 'Scout',
  stakes: 'Staking Board', stake: 'Staking Match', 'stake-post': 'Post Your Action',
  'year-in-review': '2026 Year in Review (store)', 'tournament-results': 'Tournament Results', 'shot-line': 'Shot Line App (invite page)', 'tournament-results-post': 'Post Tournament Results',
  matches: 'Match Finder', 'match-post': 'Match Finder: Post', 'match-view': 'Match Finder: Post Details',
  auctions: 'Calcutta Auctions', 'auction-new': 'Create an Auction', 'auction-room': 'Auction Room',
  // server-rendered pages (what Google and shared links open first)
  'tournament-page': 'Tournament Page (from search/links)', 'state-page': 'State Page (from search/links)',
  'states-page': 'All States Page', 'venue-page': 'Venue Page (from search/links)',
  'match-page': 'Match Finder Post (shared link)',
  money: 'Money Matches (app)', 'money-post': 'Post a Money Match', 'money-hub': 'Money Matches Page',
  'money-page': 'Money Match Page', 'money-player': 'Money Match Player Page',
  'weekend-page': 'This Weekend Page', 'tonight-page': 'Tonight Page', 'new-page': 'Just Added Page', halls: 'Pool Halls Directory', directors: 'For Directors Page', 'halls-state': 'Pool Halls (state)', guides: 'Guides', guide: 'Guide Article', tools: 'Tools', 'big-page': 'Biggest Tournaments Page', tool: 'Tool (calculator)', brackets: 'Printable Brackets', 'trick-shots': 'Trick Shots', 'trick-shot': 'Trick Shot (one)', play: 'Games', 'aim-trainer': 'Aim Trainer Game', 'shot-lab': 'Shot Lab', 'bank-trainer': 'Bank Trainer Game', 'kick-trainer': 'Kick Trainer Game', 'venue-poster': 'Venue Poster (print)', gear: 'Pool Gear Guide', 'link-to-us': 'Link to Us Page', advertise: 'Advertise Page', 'lag-challenge': 'Lag Challenge Game', 'which-game': 'Which Game Quiz', 'practice-log': 'Practice Log', bracket: 'Printable Bracket (one size)', about: 'About', contact: 'Contact', 'mail-club': 'Weekly Rack by Mail Signup', 'site-search': 'Search the Website', 'listing-page': 'Tournament Listing Page (from search/links)', mosconi: 'Mosconi Cup 2026 Page', 'pro-events': 'Pro Events Page'
};
const ROUTE_TO_PAGE = { '': 'home', t: 'tournament' };
export function pageFromHash(route) {
  const parts = String(route || '').replace(/^#?\/?/, '').split('?')[0].split('/');
  const first = parts[0].toLowerCase();
  if (first === 'stakes' && parts[1]) return parts[1] === 'new' ? 'stake-post' : 'stake';
  if (first === 'tournament-results' && parts[1] === 'new') return 'tournament-results-post';
  if (first === 'matches' && parts[1]) return parts[1] === 'new' ? 'match-post' : 'match-view';
  if (first === 'money' && parts[1]) return 'money-post';
  if (first === 'auctions' && parts[1] === 'new') return 'auction-new';
  if (first === 'a' && parts[1]) return 'auction-room';
  const key = ROUTE_TO_PAGE[first] ?? first;
  return key in PAGES && key !== 'admin' ? key : null;
}

const SOURCES = [
  [/^mail\.google\.|^outlook\.|^mail\.yahoo\.|^mail\.|webmail/, 'Email'],
  [/(^|\.)google\./, 'Google'], [/(^|\.)bing\.com$/, 'Bing'], [/(^|\.)duckduckgo\.com$/, 'DuckDuckGo'],
  [/(^|\.)yahoo\./, 'Yahoo'], [/(^|\.)(facebook\.com|fb\.com|fb\.me|messenger\.com)$/, 'Facebook'],
  [/(^|\.)instagram\.com$/, 'Instagram'], [/^(t\.co|twitter\.com|x\.com)$/, 'X (Twitter)'],
  [/(^|\.)reddit\.com$/, 'Reddit'], [/(^|\.)(youtube\.com|youtu\.be)$/, 'YouTube'], [/(^|\.)tiktok\.com$/, 'TikTok'],
  [/(^|\.)(linkedin\.com|lnkd\.in)$/, 'LinkedIn'], [/(^|\.)(substack\.com|beehiiv\.com|mailchi\.mp|list-manage\.com|convertkit\.com|kit\.com)$/, 'Newsletter'],
  [/(^|\.)(chatgpt\.com|openai\.com)$/, 'ChatGPT'], [/(^|\.)claude\.ai$/, 'Claude'], [/(^|\.)perplexity\.ai$/, 'Perplexity'],
  [/(^|\.)findtourneys\.com$/, 'FindTourneys'], [/^forums\.azbilliards\.com$/, 'AZBilliards forums'], [/(^|\.)azbilliards\.com$/, 'AZBilliards']
];
const UTM = { newsletter: 'Newsletter', email: 'Newsletter', fb: 'Facebook', facebook: 'Facebook', ig: 'Instagram', instagram: 'Instagram', twitter: 'X (Twitter)', x: 'X (Twitter)', google: 'Google', tiktok: 'TikTok', youtube: 'YouTube', reddit: 'Reddit', sms: 'Text Message', text: 'Text Message' };

// utm_source (a tag you add to your own links) wins, then the referring site, then clues in
// the browser itself (Facebook's and Instagram's in-app browsers usually hide the referrer).
export function classifySource({ ref, utm, ua, ownHosts = [] } = {}) {
  const tag = String(utm || '').toLowerCase().replace(/[^a-z0-9 _.-]/g, '').trim().slice(0, 40);
  if (tag) return UTM[tag] || tag.replace(/(^|[\s_-])\w/g, c => c.toUpperCase());
  let host = '';
  try { host = new URL(String(ref || '')).hostname.toLowerCase(); } catch {}
  host = host.replace(/^(www|m|l|lm|mobile)\./, '');
  if (host && !ownHosts.some(h => host === h || host.endsWith('.' + h))) {
    for (const [re, label] of SOURCES) if (re.test(host)) return label;
    return host.slice(0, 60);
  }
  const agent = String(ua || '');
  if (/FBAN|FBAV|FB_IAB/.test(agent)) return 'Facebook';
  if (/Instagram/.test(agent)) return 'Instagram';
  // other apps' built-in browsers usually hide the referrer too, but say so in the browser name
  if (/musical_ly|BytedanceWebview|TikTok|trill_/i.test(agent)) return 'TikTok';
  if (/Snapchat/i.test(agent)) return 'Snapchat';
  if (/Pinterest/i.test(agent)) return 'Pinterest';
  if (/LinkedInApp/i.test(agent)) return 'LinkedIn';
  if (/Twitter|TwitterAndroid/i.test(agent)) return 'X (Twitter)';
  if (/\bGSA\/|GoogleApp/i.test(agent)) return 'Google app';
  if (/\bLine\//.test(agent)) return 'LINE';
  if (/Threads|Barcelona/i.test(agent)) return 'Threads';
  return 'Direct / Unknown';
}
