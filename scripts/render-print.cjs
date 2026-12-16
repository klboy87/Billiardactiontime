// Render the print newsletter HTML to a print-ready PDF plus PNG previews.
//   node scripts/render-print.cjs path/to/newsletter.html outDir
// Outputs: weekly-rack.pdf (5.25x7.25 in pages = 5x7 trim + 0.125 in bleed),
// front.png / back.png (with trim and safe-area guides, for checking only).
const { chromium } = require('playwright');
const path = require('path');

(async () => {
  const [src, out] = process.argv.slice(2);
  const url = 'file://' + path.resolve(src);
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 504, height: 696 }, deviceScaleFactor: 2 });
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  const fit = await page.evaluate(() => window.fitList());
  await page.pdf({ path: path.join(out, 'weekly-rack.pdf'), width: '5.25in', height: '7.25in', printBackground: true, preferCSSPageSize: true });
  await page.evaluate(() => document.documentElement.classList.add('guides'));
  const pages = await page.$$('.page');
  await pages[0].screenshot({ path: path.join(out, 'front.png') });
  await pages[1].screenshot({ path: path.join(out, 'back.png') });
  console.log('listed', fit.shown, 'of', fit.total);
  await browser.close();
})();
