// End-to-end: the built client in headless Chrome against a real OVOS GUI stack (ovos-messagebus, ovos-gui with
// ovos-gui-plugin-visage), driven by e2e/skill.py through OVOS' own GUIInterface.
//
//   node e2e/run.mjs <dist dir> [screenshot dir]     (needs ovos-messagebus and ovos-gui-service running)
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { createInterface } from 'node:readline';
import puppeteer from 'puppeteer-core';

const [dist = 'dist', shots] = process.argv.slice(2);
if (shots) (await import('node:fs')).mkdirSync(shots, { recursive: true });
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };
const server = createServer(async (req, res) => {
  const path = new URL(req.url, 'http://x').pathname;
  try {
    const body = await readFile(join(dist, path === '/' ? 'index.html' : path));
    res.writeHead(200, { 'content-type': types[extname(path)] ?? 'text/html' }).end(body);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((r) => server.listen(5800, r));

const browser = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const page = await browser.newPage();
await page.setViewport({ width: 480, height: 800 });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && errors.push(m.text()));
// GUI-1 through the adapter by default; E2E_QUERY=legacy=ws://127.0.0.1:8181/core tries ovos-gui's legacy protocol.
const query = process.env.E2E_QUERY ?? 'bus=ws://127.0.0.1:18182/gui1&core=ws://127.0.0.1:8181/core';
await page.goto(`http://localhost:5800/?${query}&face=emkay`);

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
};
const view = () =>
  page.evaluate(() => {
    const d = document.querySelector('.gui1-display');
    return {
      mode: d.dataset.mode ?? 'rest',
      connected: document.querySelector('.link').classList.contains('up'),
      content: d.classList.contains('content'),
      text: document.querySelector('.page-area').innerText,
      items: document.querySelectorAll('.page-area li').length,
    };
  });
const snap = async (name) => shots && page.screenshot({ path: `${shots}/${name}.png` });
const settle = () => new Promise((r) => setTimeout(r, 600));
/** Waits up to 5 s for the page to show what a step expects. */
const until = async (test) => {
  for (let i = 0; i < 50 && !test(await view()); i++) await new Promise((r) => setTimeout(r, 100));
  return view();
};

const skill = spawn(process.env.PYTHON ?? 'python3', ['e2e/skill.py', '2'], { stdio: ['ignore', 'pipe', 'inherit'] });
for await (const line of createInterface({ input: skill.stdout })) {
  let msg;
  try {
    msg = JSON.parse(line);
  } catch {
    continue;
  }
  await settle();
  const v = await view();
  await snap(msg.step);
  switch (msg.step) {
    case 'ready':
      check('connected and welcomed', v.connected);
      check('rests on the full face', !v.content);
      await page.click('button.face');
      break;
    case 'tapped':
      check('a tap on the face asks OVOS to listen (mycroft.mic.listen)', msg.mic === true);
      break;
    case 'listening':
      check('listening face on recognizer_loop:record_begin', v.mode === 'listening', v.mode);
      break;
    case 'thinking':
      check('thinking face after the utterance', v.mode === 'thinking', v.mode);
      break;
    case 'text':
      Object.assign(v, await until((x) => x.text.includes('Hello from a real OVOS bus')));
      check('SYSTEM_text from GUIInterface.show_text', v.content && v.text.includes('Hello from a real OVOS bus'), v.text.slice(0, 60));
      break;
    case 'list':
      Object.assign(v, await until((x) => x.items === 3));
      check('SYSTEM_list with the values the skill set', v.items === 3, `${v.items} items`);
      check('speaking face on audio output start', v.mode === 'speaking', v.mode);
      break;
    case 'confirm': {
      const shown = (await until((x) => x.text.includes('Did the test work?'))).text.includes('Did the test work?');
      check('SYSTEM_confirm shows the question', shown);
      if (shown) await page.click('.confirm button');
      break;
    }
      break;
    case 'answer':
      check('the answer reaches the skill', msg.data?.event === 'confirm' && msg.data?.data?.answer === true, JSON.stringify(msg.data));
      break;
    case 'released':
      await new Promise((r) => setTimeout(r, 800));
      check('back to the resting face after release', !(await view()).content);
      break;
  }
}
check('no script errors or warnings on the page', errors.length === 0, errors.slice(0, 3).join(' | '));
await browser.close();
server.close();
const failed = results.filter((r) => !r.ok).length;
console.log(`${results.length - failed} of ${results.length} checks passed`);
process.exit(failed ? 1 : 0);
