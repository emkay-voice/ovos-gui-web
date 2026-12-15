// Compares two web builds the way a weak device meets them: what the first open downloads, when the first frame is
// painted, and how much main-thread time the page uses while it sits at rest.
//
//   node tools/measure.mjs <name>=<dir>[#query] ... [--cpu 4] [--net 4g|none] [--runs 3] [--json out.json]
//
// Each build is served from its own port with gzip, as a web server would. The first paint is the first frame in
// which the page has drawn something not black (screenshots every 50 ms), so a canvas counts as much as HTML does.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { gzipSync } from 'node:zlib';
import puppeteer from 'puppeteer-core';

const args = process.argv.slice(2);
const opt = (name, dflt) => {
  const i = args.indexOf(`--${name}`);
  return i < 0 ? dflt : args.splice(i, 2)[1];
};
const cpu = Number(opt('cpu', '4'));
const net = opt('net', '4g');
const runs = Number(opt('runs', '3'));
const jsonOut = opt('json', '');
const targets = args.map((a) => {
  const [name, rest] = a.split('=');
  const [dir, query = ''] = rest.split('#');
  return { name, dir, query };
});

const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.png': 'image/png', '.jsonl': 'application/jsonl', '.otf': 'font/otf', '.ttf': 'font/ttf' };

function serve(dir, port) {
  const cache = new Map();
  const server = createServer(async (req, res) => {
    let path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (path.endsWith('/')) path += 'index.html';
    const file = join(dir, path);
    try {
      if (!(await stat(file)).isFile()) throw new Error();
      let body = cache.get(file);
      if (!body) cache.set(file, (body = gzipSync(await readFile(file), { level: 6 })));
      res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream', 'content-encoding': 'gzip', 'cache-control': 'no-store' });
      res.end(body);
    } catch {
      res.writeHead(404).end();
    }
  });
  return new Promise((r) => server.listen(port, () => r(server)));
}

const nets = { '4g': { latency: 60, downloadThroughput: (9 * 1024 * 1024) / 8, uploadThroughput: (2 * 1024 * 1024) / 8 }, none: null };

async function measureOnce(browser, url) {
  const page = await browser.newPage();
  await page.setViewport({ width: 480, height: 800 });
  const cdp = await page.createCDPSession();
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  if (nets[net]) await cdp.send('Network.emulateNetworkConditions', { offline: false, ...nets[net] });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpu });
  await cdp.send('Performance.enable');
  let bytes = 0,
    requests = 0;
  cdp.on('Network.loadingFinished', (e) => {
    bytes += e.encodedDataLength;
    requests++;
  });
  const t0 = Date.now();
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  let firstPaint = null;
  while (Date.now() - t0 < 60000) {
    const shot = await page.screenshot({ encoding: 'base64', type: 'png', clip: { x: 0, y: 0, width: 480, height: 800 }, captureBeyondViewport: false });
    const lit = await page.evaluate(async (b64) => {
      const img = new Image();
      img.src = `data:image/png;base64,${b64}`;
      await img.decode();
      const c = new OffscreenCanvas(120, 200);
      const g = c.getContext('2d');
      g.drawImage(img, 0, 0, 120, 200);
      const d = g.getImageData(0, 0, 120, 200).data;
      let n = 0;
      for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] > 120) n++;
      return n > 20;
    }, shot);
    if (lit) {
      firstPaint = Date.now() - t0;
      break;
    }
    await new Promise((r) => setTimeout(r, 50));
  }
  // Let start-up work finish, then measure ten seconds at rest.
  await new Promise((r) => setTimeout(r, 4000));
  const metric = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]));
  const a = await metric();
  await new Promise((r) => setTimeout(r, 10000));
  const b = await metric();
  const result = {
    downloadedKB: Math.round(bytes / 1024),
    requests,
    firstPaintMs: firstPaint,
    restCpuMsPerSecond: Math.round(((b.TaskDuration - a.TaskDuration) * 1000) / 10),
    jsHeapMB: +(b.JSHeapUsedSize / 1048576).toFixed(1),
  };
  await page.close();
  return result;
}

const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];

const browser = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const results = {};
let port = 5600;
for (const t of targets) {
  const server = await serve(t.dir, ++port);
  const all = [];
  for (let i = 0; i < runs; i++) all.push(await measureOnce(browser, `http://localhost:${port}/${t.query ? `?${t.query}` : ''}`));
  results[t.name] = Object.fromEntries(Object.keys(all[0]).map((k) => [k, median(all.map((r) => r[k]))]));
  server.close();
}
await browser.close();
console.log(`CPU slowed ${cpu}x, network ${net}, median of ${runs}`);
console.table(results);
if (jsonOut) await (await import('node:fs/promises')).writeFile(jsonOut, JSON.stringify({ cpu, net, runs, results }, null, 2));
