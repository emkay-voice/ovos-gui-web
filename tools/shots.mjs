// Screenshots of the demo at a few moments and sizes: node tools/shots.mjs <url> <outdir>
import puppeteer from 'puppeteer-core';
const [url, out] = process.argv.slice(2);
const browser = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const sizes = { phone: [412, 860], landscape: [1280, 720] };
for (const [name, [w, h]] of Object.entries(sizes)) {
  const page = await browser.newPage();
  await page.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto(`${url}?hold=1500`);
  for (const t of [300, 2500, 6000, 9000, 14000]) {
    await new Promise((r) => setTimeout(r, t - (t === 300 ? 0 : 0)));
    await page.screenshot({ path: `${out}/${name}-${t}.png` });
  }
  if (errors.length) console.log(name, errors);
  await page.close();
}
await browser.close();
