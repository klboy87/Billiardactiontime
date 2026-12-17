// Saves the results the daily email needs into data/email-results.json, from a machine that can reach the live
// site (the nightly update run). The email task reads this copy when its own network can't reach the site.
//   node scripts/save-email-results.mjs [YYYY-MM-DD ...]   date ranges to save as FROM_TO (default: yesterday, Detroit)
import { writeFileSync } from 'node:fs';
const SITE = 'https://billiardactiontime.com';
const day = (off = 0) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Detroit' }).format(new Date(Date.now() + off * 864e5));
const ranges = process.argv.slice(2).length ? process.argv.slice(2) : [`${day(-1)}_${day(-1)}`];
const get = async path => { const r = await fetch(SITE + path, { signal: AbortSignal.timeout(30000) }); if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`); return r.json(); };
const out = { saved: new Date().toISOString(), week: await get('/api/results-week'), lists: {} };
for (const rg of ranges) {
  const [from, to] = rg.includes('_') ? rg.split('_') : [rg, rg];
  out.lists[`${from}_${to}`] = (await get(`/api/results-list?from=${from}&to=${to}&min=20&fill=1`)).results;
  console.log(`${from}_${to}: ${out.lists[`${from}_${to}`].length} results`);
}
writeFileSync(new URL('../data/email-results.json', import.meta.url), JSON.stringify(out) + '\n');
