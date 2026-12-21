// Screenshots of the framed-pictures demo (public/demo/framed.jsonl), narrow and wide – docs/framed.png: CHROME=<chrome> node tools/_framed.mjs <url>
import puppeteer from 'puppeteer-core';
const url = process.argv[2] || 'http://localhost:4791/';
const b = await puppeteer.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
for (const [name, w, h] of [['narrow', 412, 860], ['wide', 1280, 720]]) {
  const p = await b.newPage();
  await p.setViewport({ width: w, height: h });
  await p.goto(`${url}?solo=1&demo=framed&hold=9000`);
  await new Promise((r) => setTimeout(r, 3500));
  await p.screenshot({ path: `tmp-framed-${name}-1.png` });
  await new Promise((r) => setTimeout(r, 6500));
  await p.screenshot({ path: `tmp-framed-${name}-2.png` });
  await new Promise((r) => setTimeout(r, 7000));
  await p.screenshot({ path: `tmp-framed-${name}-3.png` });
  await p.close();
}
await b.close();
