/**
 * The page: reads its settings from the address and mounts one display.
 *
 *   ?bus=ws://host:18182/gui1   a GUI-1 adapter (ovos-gui-plugin-visage); without it the demo plays
 *   &core=ws://host:8181/core    the core bus for tap to talk (default: the bus host, port 8181)
 *   ?legacy=ws://host:8181/core  an OVOS without a GUI-1 adapter: ovos-gui's legacy protocol, bridged to GUI-1
 *   &face=emkay|visage|mark1 or the address of a face pack (.json anywhere, .js from this origin only)
 *   &session=default      &captions=0
 */
import './style.css';
import './display.css';
import { WebSocketTransport } from './gui1/client';
import { ReplayTransport, parseJsonLines } from './gui1/replay';
import { mount } from './display';
import { legacyOverNetwork } from './gui1/legacy';
import { bundledFaces } from './face/packs';

const params = new URLSearchParams(location.search);

// ?panel=demo: the control panel's menu and described pages on the screen (#7), with a panel made up here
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
  const files = params.get('demo')?.split(',').filter((f) => /^[a-z0-9_]+$/.test(f)) || ['full_demo', 'system_confirm', 'system_select', 'system_input', 'player', 'pages', 'question'];
  const texts = await Promise.all(files.map((f) => fetch(`${base}demo/${f}.jsonl`).then((r) => r.text())));
  return texts.flatMap((t) => [...parseJsonLines(t), { type: 'idle', session_id: sessionId }]);
}

const root = document.getElementById('app')!;

function start() {
  const display = mount(root, {
    face,
    sessionId,
    captions: params.get('captions') !== '0',
    onTalk: talk,
    onFault: say,
    onSent: (f) => toast(`Sent ${String(f.event ?? f.type)} ${JSON.stringify(f.data ?? {})}`),
    transport: () =>
      legacy
        ? legacyOverNetwork(legacy, { sessionId })
        : bus
        ? new WebSocketTransport(bus)
        : new ReplayTransport(demoFrames, { sessionId, loop: true, holdMs: Number(params.get('hold') ?? 3500) }),
  });
  (window as unknown as { gui1: unknown }).gui1 = display;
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

start();
