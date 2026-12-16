import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox','--autoplay-policy=no-user-gesture-required'] });
const p = await b.newPage(); await p.setViewport({ width: 412, height: 860 });
await p.goto('https://app.emkay.ai/pr/369/' + (process.argv[2] || ''));
await p.waitForFunction(() => { const s = document.getElementById('start'); return s && !s.hidden; }, { timeout: 300000 });
await p.click('#start');
await p.waitForFunction(() => document.querySelector('#gui-web .link')?.classList.contains('up'), { timeout: 120000 });
await new Promise(r => setTimeout(r, 10000));
await p.evaluate((code) => window.emkay.call("python", { code }).then(String), `
from emkay_mobile import boot
def _h(message):
    import hashlib, json
    from ovos_config import Configuration
    from ovos_skill_karaoke.voice import device_voice
    out = []
    try:
        v = device_voice(boot.bus(), Configuration().get("lang"))
        out.append(type(v).__name__)
        for t in ["Okay okay, I'll sing", "drums", "Emkay", "drums", "skubidubidubiday"]:
            x, sr = v(t)
            out.append([t, len(x), sr, hashlib.md5(x.tobytes()).hexdigest()[:8]])
    except Exception as e:
        out.append(repr(e))
    open("/tmp/voice.json", "w").write(json.dumps(out))
boot.bus().on("emkay.test.voice", _h)
"ok"
`);
let out = '';
for (let k = 0; k < 12; k++) {
  await p.evaluate(() => { window.emkayScreen.call("core_send", { raw: JSON.stringify({ type: "emkay.test.voice", data: {}, context: {} }) }); });
  await new Promise(r => setTimeout(r, 25000));
  out = await p.evaluate(() => window.emkay.call("python", { code: "open('/tmp/voice.json').read()" }).then(String).catch(e => 'ERR ' + e));
  console.log(k, out.slice(0, 400));
  if (!out.includes('downloading') && !out.startsWith('ERR')) break;
}
const head = "", b64 = "";


await p.evaluate(() => { window.emkayScreen.call("core_send", { raw: JSON.stringify({ type: "ovos.karaoke.sing", data: { song: "emkay swing", mode: "sing" }, context: {} }) }); });
await new Promise(r => setTimeout(r, 90000));
const env = await p.evaluate(() => window.emkay.call("python", { code: `
import glob, os, wave, array, math
fs = sorted(glob.glob("/home/pyodide/.local/share/mycroft/filesystem/skills/ovos-skill-karaoke.emkay-voice/cache/*.wav"), key=os.path.getmtime)
w = wave.open(fs[-1]); sr = w.getframerate(); n = w.getnframes(); a = array.array("h", w.readframes(n)); w.close()
def rms(t0):
    s = a[int(t0*sr):int((t0+0.5)*sr)]
    return math.sqrt(sum(x*x for x in s)/max(1,len(s)))
str(len(fs)) + " " + "".join("#" if rms(i*0.5) > 300 else "." for i in range(int(n/sr*2)))
` }).then(String).catch(e => 'ERR ' + e));
console.log('vocal', env);
await b.close();
