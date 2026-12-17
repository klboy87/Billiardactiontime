// Render The Weekly Rack HTML to a print-ready PDF plus PNG previews.
//   node scripts/render-print.cjs path/to/newsletter.html outDir
// Outputs: weekly-rack.pdf (5.25x7.25 in pages = 5x7 trim + 0.125 in bleed, in reading
// order for double-sided printing), page-1.png ... page-N.png (with trim and safe-area
// guides, for checking only), plus a warning for any page whose content runs past its safe area.
const { chromium } = require('playwright');
const path = require('path');

(async () => {
  const [src, out] = process.argv.slice(2);
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 504, height: 696 }, deviceScaleFactor: 2 });
  await page.goto('file://' + path.resolve(src), { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  const over = await page.evaluate(() => [...document.querySelectorAll('.page')].map((p, i) => {
    const s = p.querySelector('.safe'); if (!s) return null;
    const box = s.getBoundingClientRect(); let m = 0;
    s.querySelectorAll('*').forEach(c => { m = Math.max(m, c.getBoundingClientRect().bottom); });
    return m > box.bottom + 1 ? `page ${i + 1} runs over by ${Math.round(m - box.bottom)}px` : null;
  }).filter(Boolean));
  await page.pdf({ path: path.join(out, 'weekly-rack.pdf'), width: '5.25in', height: '7.25in', printBackground: true, preferCSSPageSize: true });
  await page.evaluate(() => document.documentElement.classList.add('guides'));
  const pages = await page.$$('.page');
  for (let i = 0; i < pages.length; i++) await pages[i].screenshot({ path: path.join(out, `page-${i + 1}.png`) });
  console.log(pages.length, 'pages', over.length ? 'OVERFLOW: ' + over.join('; ') : 'all fit');
  await browser.close();
})();
