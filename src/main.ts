/**
 * The page: reads its settings from the address and mounts one display.
 *
 *   ?bus=ws://host:18182/gui1   a GUI-1 adapter (ovos-gui-plugin-visage); without it the demo plays
 *   &core=ws://host:8181/core    the core bus for tap to talk (default: the bus host, port 8181)
 *   ?legacy=ws://host:8181/core  an OVOS without a GUI-1 adapter: ovos-gui's legacy protocol, bridged to GUI-1
 *   &face=emkay|visage|mark1 or the address of a face pack (.json anywhere, .js from this origin only)
 *   &session=default      &captions=0
 *   &corners=listen,activity   the corner chips (corners/): where it listens, and "What happened?"
 *   &hear=&voice=&think=        where those go (device, house, ha, own:<host>, server:<host>); default: where the bus is
 *   &lang=da-DK                 the chips' language (default: the browser's)
 *   &pages=http://host:8099/gui/{skill}/web/{page}.json   where skills' own pages are (gui/web/<page>.json in
 *                               OVOS' GUI cache, served by the device) – without it only the pages this client
 *                               brings, and the readable default
 *   &panel=http://host:8080/panel/   a distribution's control panel API: its pages open on the screen (settings
 *                               shell), so the corners can open them: corners=listen>page:emkay-where,activity
 */
import './style.css';
import './display.css';
import { WebSocketTransport } from './gui1/client';
import { ReplayTransport, parseJsonLines } from './gui1/replay';
import { mount } from './display';
import { legacyOverNetwork } from './gui1/legacy';
import { pagesOverHttp } from './pages';
import { bundledFaces } from './face/packs';
import { mountCorners, parseCorners } from './corners';

/** What the corners' buttons say on the bus (send:<type>): the legacy bridge lets those through, and only those. */
function cornerSends(spec: string | null): string[] {
  return parseCorners(spec)
    .map((c) => (typeof c.open === 'string' ? /^send:([\w.:-]+)$/.exec(c.open)?.[1] : undefined))
    .filter((t): t is string => !!t);
}
import { isHomeHost } from './corners/listen';

const params = new URLSearchParams(location.search);

// ?panel=demo: the control panel's menu and described pages on the screen (#7), with a panel made up here
const panelUrl = params.get('panel') && params.get('panel') !== 'demo' ? params.get('panel')! : null;
if (params.get('panel') === 'demo') {
  void Promise.all([import('./panel/demo'), import('./panel/panel.css')]).then(([m]) => {
    document.body.classList.add('panel-demo');
    const root = document.createElement('main');
    root.className = 'panel-demo-root';
    document.body.append(root);
    void m.runPanelDemo(root, params.get('lang') ?? 'en');
  });
}
const bus = params.get('bus');
const legacy = params.get('legacy');
const face = params.get('face') ?? 'emkay';
const sessionId = params.get('session') ?? 'default';

const say = (msg: string) => console.warn(`ovos-gui-web: ${msg}`);

function coreBusUrl(): string | null {
  if (params.get('core')) return params.get('core');
  if (legacy) return legacy;
  if (!bus) return null;
  const u = new URL(bus);
  return `ws://${u.hostname}:8181/core`;
}

/** Tap to talk: `mycroft.mic.listen` on the core bus, which the listener answers by opening the microphone. */
function talk(): void {
  const url = coreBusUrl();
  if (!url) return void toast('Demo: a tap asks OVOS to listen');
  const ws = new WebSocket(url);
  ws.onopen = () => {
    ws.send(JSON.stringify({ type: 'mycroft.mic.listen', data: {}, context: { source: 'ovos-gui-web' } }));
    ws.close();
  };
  ws.onerror = () => say(`could not reach the core bus at ${url}`);
}

const toastEl = document.createElement('div');
toastEl.className = 'toast';
toastEl.setAttribute('role', 'status');
document.body.append(toastEl);
let toastTimer: ReturnType<typeof setTimeout>;
function toast(text: string): void {
  toastEl.textContent = text;
  toastEl.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('on'), 2500);
}

async function demoFrames() {
  const base = import.meta.env.BASE_URL;
  // ?demo=player plays one recording (public/demo/<name>.jsonl) instead of them all
  // the demo shows a day with a voice assistant; visage's full recording of every template is ?demo=full_demo
  const files = params.get('demo')?.split(',').filter((f) => /^[a-z0-9_]+$/.test(f)) || [
    'tour', 'day', 'system_confirm', 'question_en', 'markdown', 'player', 'system_select', 'expressions',
  ];
  const texts = await Promise.all(files.map((f) => fetch(`${base}demo/${f}.jsonl`).then((r) => r.text())));
  const now = Date.now() / 1000;
  return texts.flatMap((t) => [...parseJsonLines(t), { type: 'idle', session_id: sessionId }]).map((f) => {
    // a recorded timer ends a while from now (data.end_in, seconds), not at the time it was recorded
    const d = f.data as Record<string, unknown> | undefined;
    if (d && typeof d.end_in === 'number') return { ...f, data: { ...d, end_time: Math.round(now + d.end_in) } };
    return f;
  });
}

/**
 * The front page's two screens play one replay: the phone leads (?lead=<channel>) and the screen lying down follows
 * (?follow=<channel>), so both show the same thing at the same time. The leader waits for the follower to be there.
 */
class FollowTransport {
  onMessage: (text: string) => void = () => {};
  onClose: () => void = () => {};
  private readonly ch: BroadcastChannel;
  constructor(name: string) {
    this.ch = new BroadcastChannel(name);
    this.ch.onmessage = (e) => {
      const text = String(e.data?.frame ?? '');
      if (text && !text.includes('"type":"welcome"')) this.onMessage(text);
    };
  }
  async open(): Promise<void> {}
  send(text: string): void {
    if (JSON.parse(text).type !== 'hello') return;
    this.onMessage(JSON.stringify({ type: 'welcome', protocol: 'ovos-gui-1', version: 1, session_id: sessionId, server: 'follow' }));
    this.ch.postMessage({ ready: true });
  }
  close(): void {
    this.ch.close();
    this.onClose();
  }
}

class LeadTransport {
  onMessage: (text: string) => void = () => {};
  onClose: () => void = () => {};
  private readonly ch: BroadcastChannel;
  private readonly ready: Promise<void>;
  constructor(name: string, private readonly inner: ReplayTransport) {
    this.ch = new BroadcastChannel(name);
    this.ready = new Promise<void>((done) => {
      // the follower says it is there; or it isn't coming (1.5 s, well inside the client's wait for welcome)
      const t = setTimeout(done, 1500);
      this.ch.onmessage = (e) => {
        if (e.data?.ready) {
          clearTimeout(t);
          done();
        }
      };
    });
    inner.onMessage = (text) => {
      this.onMessage(text);
      this.ch.postMessage({ frame: text });
    };
    inner.onClose = () => this.onClose();
  }
  async open(): Promise<void> {
    await this.inner.open();
  }
  send(text: string): void {
    // the replay starts on hello: hold it until the follower is there
    if (JSON.parse(text).type === 'hello') void this.ready.then(() => this.inner.send(text));
    else this.inner.send(text);
  }
  close(): void {
    this.ch.close();
    this.inner.close();
  }
}

const root = document.getElementById('app')!;

function start() {
  const display = mount(root, {
    face,
    sessionId,
    // the demo talks in speech bubbles, as Emkay does; captions (a line at the bottom) only when asked for
    captions: bus || legacy ? params.get('captions') !== '0' : params.get('captions') === '1',
    speech: (params.get('speech') as 'off' | 'long' | 'always' | null) ?? (bus || legacy ? 'long' : 'always'),
    onTalk: talk,
    onFault: say,
    // skills' own pages (gui/web/<page>.json), where the device serves OVOS' GUI cache
    pageSource: params.get('pages') ? pagesOverHttp(params.get('pages')!) : undefined,
    // what a tap sent, as a note: for the demo only – on a real screen (a bus) it is noise
    onSent: bus || legacy ? undefined : (f) => toast(`Sent ${String(f.event ?? f.type)} ${JSON.stringify(f.data ?? {})}`),
    transport: () =>
      legacy
        ? legacyOverNetwork(legacy, { sessionId, sends: cornerSends(params.get('corners')) })
        : bus
        ? new WebSocketTransport(bus)
        : params.get('follow')
        ? new FollowTransport(params.get('follow')!)
        : params.get('lead')
        ? new LeadTransport(params.get('lead')!, new ReplayTransport(demoFrames, { sessionId, loop: true, holdMs: Number(params.get('hold') ?? 3500) }))
        : new ReplayTransport(demoFrames, { sessionId, loop: true, holdMs: Number(params.get('hold') ?? 3500) }),
  });
  (window as unknown as { gui1: unknown }).gui1 = display;
  if (params.get('corners')) {
    // where things go: what the address says, else where the bus is (this device, the house's network, elsewhere)
    const host = (() => {
      try {
        return new URL(legacy || bus || '').hostname;
      } catch {
        return '';
      }
    })();
    const there = !host || /^(127\.|localhost$|\[?::1\]?$)/.test(host) ? 'device' : isHomeHost(host) ? `own:${host}` : `server:${host}`;
    const options: Record<string, string> = {};
    for (const k of ['hear', 'voice', 'think']) options[k] = params.get(k) || there;
    const lang = params.get('lang') ?? navigator.language;
    const spec = params.get('corners')!;
    // with a distribution's control panel, its pages on the screen (the settings shell, as Emkay and Emkay Home
    // have it): the corners may open them (listen>page:<id>, settings)
    if (panelUrl) void settingsShell(display, panelUrl, lang).then((s) => s.corners(spec, { lang, options }));
    else mountCorners(display, spec, { lang, options });
  }
  // The demo offers the bundled faces.
  if (!bus && !legacy) {
    const picker = document.createElement('select');
    picker.className = 'face-picker';
    // in the shell's top-left place, so the page keeps clear of it
    picker.setAttribute('aria-label', 'Face');
    for (const name of bundledFaces) picker.append(new Option(name, name, name === face, name === face));
    picker.onchange = () => display.setFace(picker.value).catch((e) => toast(String(e.message)));
    display.shell.place('top-left', picker);
  }
  performance.mark('gui1-face-ready');
}

/** The settings shell on the standalone screen, for a distribution's control panel at `url` (&panel=). */
async function settingsShell(display: ReturnType<typeof mount>, url: string, lang: string) {
  const [{ createSettings }, { httpPanel }, { chipWords }] = await Promise.all([
    import('./panel/settings'), import('./panel/client'), import('./corners/words'), import('./panel/panel.css'),
  ]);
  const t = chipWords(lang);
  return createSettings(display, {
    panel: httpPanel(url),
    lang: () => lang,
    words: () => ({ settings: t('shell.settings'), all: t('shell.all'), close: t('chip.close'), back: t('shell.back'),
      setup: t('shell.setup'), panel: t('shell.panel') }),
  });
}

/**
 * The demo's front page on a big screen: the same demo twice, on a phone and on a screen lying down, so both
 * layouts show – the face as a badge in the corner, or beside the page. ?solo shows one, as on a phone.
 */
function gallery(): boolean {
  const plain = !bus && !legacy && !params.has('demo') && !params.has('solo') && !params.has('panel');
  if (!plain || window.innerWidth < 900 || window.self !== window.top) return false;
  document.body.classList.add('gallery');
  const channel = `ovos-gui-web-demo-${Math.random().toString(36).slice(2)}`;
  const one = (cls: string, w: number, h: number, role: 'lead' | 'follow') => {
    const q = new URLSearchParams(params);
    q.set('solo', '1');
    q.set(role, channel);
    const frame = document.createElement('iframe');
    frame.title = `ovos-gui-web on a ${cls === 'phone' ? 'phone' : 'screen lying down'}`;
    frame.width = String(w);
    frame.height = String(h);
    frame.src = `?${q.toString()}`;
    const box = document.createElement('div');
    box.className = `device ${cls}`;
    box.style.setProperty('--w', String(w));
    box.style.setProperty('--h', String(h));
    box.append(frame);
    return box;
  };
  const phone = one('phone', 390, 800, 'lead');
  const wide = one('wide', 1100, 640, 'follow');
  const fit = () => {
    // both side by side in the window, the phone as tall as there is room for
    const room = window.innerHeight - (head.offsetHeight || 150) - 100;
    const ps = Math.min(1, room / 800);
    const ws = Math.min(1, (window.innerWidth - 390 * ps - 150) / 1100, room / 640);
    phone.style.setProperty('--s', String(ps));
    wide.style.setProperty('--s', String(ws));
  };
  const head = document.createElement('header');
  head.className = 'gallery-head';
  head.innerHTML = `<h1>ovos-gui-web</h1>
    <p>A web-native GUI-1 screen for <a href="https://openvoiceos.org">OpenVoiceOS</a>, made for
    <a href="https://emkay.ai">Emkay</a>: faces as packs, speech bubbles, questions with buttons, skills' pages,
    markdown and the media player. Replayed here, no OVOS needed. On a phone it fills the screen; lying down, the face
    goes beside the page.</p>
    <nav><a href="https://github.com/emkay-voice/ovos-gui-web">GitHub</a> ·
    <a href="https://emkay.ai/manual/04-the-screen.html">How a skill uses it</a> ·
    <a href="?solo=1">One screen</a> · <a href="?panel=demo">Control panel pages</a></nav>`;
  const row = document.createElement('main');
  row.className = 'gallery-row';
  row.append(phone, wide);
  // what is on the screens now, from the replay both play
  const now = document.createElement('p');
  now.className = 'gallery-now';
  const listen = new BroadcastChannel(channel);
  listen.onmessage = (e) => {
    let f: { type?: string; template?: string; event_name?: string; data?: { name?: string; expect_response?: boolean } };
    try {
      f = JSON.parse(String(e.data?.frame ?? ''));
    } catch {
      return;
    }
    const said =
      f.type === 'template' ? `A skill's page: ${f.template}` :
      f.event_name === 'ovos.face.expression' && f.data?.name ? `Expression: ${f.data.name}` :
      f.event_name === 'ovos.intent.unmatched' ? 'Nothing could answer: the face is sad for a moment' :
      f.event_name === 'ovos.utterance.speak' ? (f.data?.expect_response ? 'A question, in a bubble' : 'What is said, in a speech bubble') :
      f.event_name === 'ovos.listener.record.started' ? 'Listening' : '';
    if (said) now.textContent = said;
  };
  document.body.append(head, row, now);
  document.getElementById('app')?.remove();
  fit();
  addEventListener('resize', fit);
  return true;
}

if (!gallery()) start();
