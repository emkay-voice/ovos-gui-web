import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const p = await b.newPage();
await p.goto('https://app.emkay.ai/pr/369/');
await p.waitForFunction(() => { const s = document.getElementById('start'); return s && !s.hidden; }, { timeout: 300000 });
await p.click('#start');
await p.waitForFunction(() => document.querySelector('#gui-web .link')?.classList.contains('up'), { timeout: 120000 });
await new Promise(r => setTimeout(r, 5000));
const code = `
import numpy as np, os
import ovos_skill_karaoke
from ovos_skill_karaoke import song, singer, stage
from ovos_skill_karaoke.dsp import clarify
def speak(text):
    sr=16000; n=int(sr*(0.25+0.07*len(text)))
    t=np.arange(n)/sr
    return 0.4*np.sin(2*np.pi*150*t)*(1+0.5*np.sin(2*np.pi*5*t)), sr
data=open(os.path.join(os.path.dirname(ovos_skill_karaoke.__file__),'songs','emkay_swing.kar'),'rb').read()
s=song.load(data); s.talk=[(0.0, s.length+60.0)]
v, vis, k = singer.Singer(speak,"en").sing(s, stage.SR)
def env(x, sr):
    return ''.join('#' if np.sqrt(np.mean(x[i:i+sr//2]**2))>0.02 else '.' for i in range(0,len(x),sr//2))
c, boost = clarify(v, stage.SR)
env(v, stage.SR) + "\\n" + env(c, stage.SR)
`;
console.log(await p.evaluate((code) => window.emkay.call("python", { code }).then(String).catch(e => 'ERR ' + e), code));
await b.close();
