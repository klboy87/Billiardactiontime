import { mkdir, copyFile } from "node:fs/promises";
import puppeteer from "puppeteer-core";

const base = process.env.SHOT_URL ?? "http://127.0.0.1:8734";
const out = "docs/screenshots";
await mkdir(out, { recursive: true });
await copyFile("public/sample/table.jpg", `${out}/before.jpg`);

const browser = await puppeteer.launch({
  executablePath: "/usr/local/bin/google-chrome",
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage", "--hide-scrollbars"],
});

const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
page.on("pageerror", (err) => console.log("PAGEERROR", err.message));

await page.goto(base, { waitUntil: "networkidle0" });
await page.screenshot({ path: `${out}/home.png` });

await page.goto(`${base}/?demo=1`, { waitUntil: "networkidle0" });
await page.waitForSelector('[data-ready="yes"]', { timeout: 15000 });
const read = await page.$eval('[data-testid="shot-read"]', (el) => el.innerText);
const legend = await page.$eval(".legend", (el) => el.innerText);
if (!/FAR-LEFT CORNER/.test(read) || !/23°/.test(read) || !/cut to the left/.test(read) || !/½ ball/.test(read)) {
  throw new Error(`Unexpected shot read:\n${read}`);
}
if (!/Ball goes in/.test(legend) || !/47 cm/.test(legend)) {
  throw new Error(`Unexpected outcome:\n${legend}`);
}
await page.screenshot({ path: `${out}/after.png` });

await page.click('[data-testid="speed-hard"]');
await page.waitForFunction(() => !document.querySelector(".legend")?.innerText.includes("47 cm"));
const hardLegend = await page.$eval(".legend", (el) => el.innerText);
await page.screenshot({ path: `${out}/hard.png` });

const pad = await page.$("[data-testid=spin-pad]");
const box = await pad.boundingBox();
if (!box) throw new Error("spin pad missing");
await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
await page.mouse.down();
await page.mouse.move(box.x + box.width / 2, box.y + box.height - 14, { steps: 10 });
await page.mouse.up();
await page.waitForFunction(() => document.body.innerText.toLowerCase().includes("draw"));
const drawLegend = await page.$eval(".legend", (el) => el.innerText);
await page.screenshot({ path: `${out}/draw.png` });

// Re-calibrate the same photo by tapping the known corner pixels.
await page.click('[aria-label="Table setup"]');
await page.waitForSelector(".sheet-card");
await page.evaluate(() => {
  const button = [...document.querySelectorAll(".sheet-card button")].find((el) => el.textContent?.includes("Redo"));
  button?.click();
});
await page.click(".sheet-card .text-btn");
await page.waitForFunction(() => document.body.innerText.includes("Near-left pocket"));
await new Promise((resolve) => setTimeout(resolve, 400));
const corners = [
  [78, 1310],
  [1002, 1336],
  [848, 268],
  [236, 246],
];
for (const [ix, iy] of corners) {
  const point = await page.evaluate((imageX, imageY) => {
    const canvas = document.querySelector("canvas").getBoundingClientRect();
    const scale = Math.min(canvas.width / 1080, canvas.height / 1440);
    const w = 1080 * scale;
    const h = 1440 * scale;
    const x = canvas.left + (canvas.width - w) / 2 + (imageX / 1080) * w;
    const y = canvas.top + (canvas.height - h) / 2 + (imageY / 1440) * h;
    return { x, y };
  }, ix, iy);
  await page.mouse.click(point.x, point.y);
  await new Promise((resolve) => setTimeout(resolve, 80));
}
await page.waitForSelector('[data-ready="yes"]', { timeout: 8000 });
const recalibrated = await page.$eval('[data-testid="shot-read"]', (el) => el.innerText);
if (!/FAR-LEFT CORNER/.test(recalibrated)) {
  throw new Error(`Recalibration lost the shot:\n${recalibrated}`);
}
await page.screenshot({ path: `${out}/recalibrated.png` });

await page.setViewport({ width: 1280, height: 800, deviceScaleFactor: 1 });
await page.screenshot({ path: `${out}/desktop.png` });

console.log(JSON.stringify({ read, legend, hardLegend, drawLegend, recalibrated }, null, 2));
await browser.close();
