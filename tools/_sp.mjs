import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const p = await b.newPage(); await p.setViewport({ width: 1340, height: 1600 });
p.on('pageerror', e => console.log('err', String(e)));
await p.goto('http://127.0.0.1:8781/t.html'); await new Promise(r => setTimeout(r, 1500));
await p.screenshot({ path: '/tmp/sp.png' }); await b.close();
