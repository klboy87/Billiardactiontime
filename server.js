import { loadEnvFile, getConfig } from './src/config.js';
import { openDb } from './src/db.js';
import { createApp } from './src/app.js';
import { applyDataFixes } from './src/datafixes.js';
import { makeListLogger } from './src/maillist.js';
import { startGeo } from './src/geoip.js';
import { startResultsImport, loadCurated } from './src/dpresults.js';
import { loadOwnerTournaments } from './src/ownertourneys.js';
import { geocodePending } from './src/geocode.js';
import path from 'node:path';

loadEnvFile();
const cfg = getConfig();
if (!cfg.adminToken || cfg.adminToken.startsWith('change-me')) console.warn('Warning: set a real ADMIN_TOKEN in .env before going live.');
const db = openDb(cfg.dbPath);
applyDataFixes(db, m => console.log(new Date().toISOString(), m));
// Visitor locations for the admin (downloads the free DB-IP database into the data folder; GEOIP=off turns it off).
const geo = process.env.GEOIP === 'off' ? null : startGeo(path.dirname(path.resolve(cfg.dbPath)), { log: m => console.log(new Date().toISOString(), m) });
// Tournament results from DigitalPool, pulled once a day (RESULTS_IMPORT=off turns it off).
try { console.log(new Date().toISOString(), 'hand-added results loaded:', loadCurated(db, new URL('./content/results', import.meta.url).pathname)); } catch (e) { console.error('hand-added results error', e.message); }
if (process.env.RESULTS_IMPORT !== 'off') startResultsImport(db, { log: m => console.log(new Date().toISOString(), m) });
// Tournaments the owner sent in to be added (content/tournaments/*.json): live on every deploy.
try {
  const r = loadOwnerTournaments(db, new URL('./content/tournaments', import.meta.url).pathname);
  console.log(new Date().toISOString(), 'owner tournaments loaded:', JSON.stringify(r.counts), r.problems.length ? 'problems: ' + r.problems.join('; ') : '');
  if (r.counts.inserted || r.counts.updated) geocodePending(db, cfg, {}).catch(() => {});
} catch (e) { console.error('owner tournaments error', e.message); }
const server = createApp(db, cfg, { log: m => console.log(new Date().toISOString(), m), geo });

server.listen(cfg.port, () => console.log(`Billiard Action Time running at ${cfg.publicUrl} (port ${cfg.port})`));

for (const sig of ['SIGTERM', 'SIGINT']) {
  process.on(sig, () => {
    server.flushPageviews?.();
    process.exit(0);
  });
}

if (cfg.source.url && cfg.syncIntervalMinutes > 0) {
  const tick = () => server.syncNow().catch(e => console.error('sync error', e));
  setTimeout(tick, 5000);
  setInterval(tick, cfg.syncIntervalMinutes * 60_000).unref();
  console.log(`Syncing "${cfg.source.name}" every ${cfg.syncIntervalMinutes} minutes`);
} else {
  console.log('Automatic sync is off (set SOURCE_URL and SYNC_INTERVAL_MINUTES to turn it on)');
}
if (cfg.anthropicKey) console.log('Flyer reading is ON (ANTHROPIC_API_KEY is set)');
else console.log('Flyer reading is OFF -- set ANTHROPIC_API_KEY in .env to turn it on');
// Announce new pages to search engines (IndexNow) a few minutes after start, then every 6 hours.
setTimeout(() => server.buildSearchIndex().catch(e => console.error('site search index error', e.message)), 45_000).unref();
setInterval(() => server.buildSearchIndex().catch(e => console.error('site search index error', e.message)), 6 * 3600_000).unref();
setTimeout(() => server.indexNow().catch(e => console.error('IndexNow error', e.message)), 180_000).unref();
setInterval(() => server.indexNow().catch(e => console.error('IndexNow error', e.message)), 6 * 3600_000).unref();
// Once a day (6:25-6:35 AM Detroit) log the subscriber list for the morning email task, see src/maillist.js.
const logMailList = makeListLogger(db, line => console.log(line));
setInterval(() => { try { logMailList(); } catch (e) { console.error('mail list error', e.message); } }, 120_000).unref();
