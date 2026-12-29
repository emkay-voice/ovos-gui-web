/**
 * GUI-1 over ovos-gui's legacy GUI protocol, for an OVOS without a GUI-1 adapter (ovos-gui before 1.6, or Emkay in
 * the browser). A `LegacyBridge` is a `Transport`: it reads ovos-gui's legacy stream (mycroft.session.*,
 * mycroft.gui.list.*, mycroft.events.triggered) and the core bus, and hands the client the GUI-1 frames an adapter
 * would send. The client's `interaction` and `focus` frames go back as mycroft-gui's `mycroft.events.triggered`.
 * The legacy reading follows ovos-gui-visage lib/state/gui_state.dart; the names follow template_names.dart.
 */
import type { Transport } from './client';
import type { Json } from './frames';
import { PROTOCOL, VERSION } from './frames';
import { statusRole } from '../status';
import { MEDIA_PREFIX } from '../media';

/** One text stream: the legacy GUI socket, or the core bus. */
export interface Channel {
  open(): Promise<void>;
  send(text: string): void;
  close(): void;
  onMessage: (text: string) => void;
  onClose: () => void;
}

const ACTIVE = 'mycroft.system.active_skills';
/** The face over the bus (face/spec.ts): what the screen hears, and what it may say back. */
const FACE_ASKS = /^((ovos|visage)\.face\.(set|get|picker)|ovos\.screen\.settings\.(get|set))$/;
const FACE_ANSWERS = /^((ovos|visage)\.face\.(state|set\.response|get\.response)|ovos\.screen\.settings\.(get|set)\.response)$/;
const FOCUS = 'page_gained_focus';
/** What the corner chips read besides the face's topics (corners/): who answered, local only, where things go. */
const CHIP_HEARS = /^(ovos\.intent\.matched|question:action|ovos\.skills\.fallback\..+\.(start|response)|ovos\.local_only\.(changed|status\.response)|ovos\.gui-web\.(where|badge))$/;
/** …and what they may ask. */
const CHIP_ASKS = /^ovos\.(local_only\.status|gui-web\.badge\.(get|tap))$/;

/** Legacy page names for the gui-1.md 3.4 templates (ovos-bus-client's frames and the legacy QML plugin's files). */
const ALIASES: Record<string, string> = {
  SYSTEM_TextFrame: 'SYSTEM_text',
  SYSTEM_ImageFrame: 'SYSTEM_image',
  SYSTEM_AnimatedImageFrame: 'SYSTEM_animated_image',
  SYSTEM_HtmlFrame: 'SYSTEM_html',
  SYSTEM_UrlFrame: 'SYSTEM_url',
  SYSTEM_Status: 'SYSTEM_status',
  SYSTEM_Loading: 'SYSTEM_loading',
  SYSTEM_Face: 'SYSTEM_face',
  SYSTEM_InputBox: 'SYSTEM_input',
};

/** The GUI-1 template a legacy page shows: its canonical name, or the page itself (a skill's own page). */
export function templateOf(page: string): string {
  const name = page.split('/').pop()!.replace(/\.qml$/i, '');
  return ALIASES[name] ?? name;
}

interface Ns {
  data: Json;
  pages: string[];
  focus: number;
}

interface Shown {
  skillId: string;
  template: string;
  data: Json;
  index: number;
  count: number;
}

/** ovos-gui's legacy state, as a client sees it. Pure. */
export class LegacyState {
  active: string[] = [];
  namespaces: Record<string, Ns> = {};
  private lastInsert: string | null = null;

  ns(id: string): Ns {
    return (this.namespaces[id] ??= { data: {}, pages: [], focus: 0 });
  }

  apply(m: Json): void {
    const id = m.namespace as string;
    const at = (m.position as number) | 0;
    const count = ((m.items_number as number) ?? 1) | 0;
    switch (m.type) {
      case 'mycroft.session.set':
        Object.assign(this.ns(id).data, m.data as Json);
        break;
      case 'mycroft.session.delete':
        delete this.ns(id).data[m.property as string];
        break;
      case 'mycroft.session.list.insert':
        if (id === ACTIVE) {
          const ids = ((m.data as Json[]) ?? []).map((i) => i.skill_id as string);
          this.active.splice(at, 0, ...ids);
          this.lastInsert = ids.length ? ids[ids.length - 1] : null;
        } else {
          const list = (this.ns(id).data[m.property as string] ??= []) as unknown[];
          list.splice(at, 0, ...((m.values as unknown[]) ?? []));
        }
        break;
      case 'mycroft.session.list.update': {
        const list = this.ns(id).data[m.property as string] as unknown[];
        const values = (m.values as unknown[]) ?? [];
        list?.splice(at, values.length, ...values);
        break;
      }
      case 'mycroft.session.list.move': {
        const list = id === ACTIVE ? this.active : (this.ns(id).data[m.property as string] as unknown[]);
        list?.splice(m.to as number, 0, ...list.splice(m.from as number, count));
        break;
      }
      case 'mycroft.session.list.remove':
        if (id === ACTIVE) {
          // ovos-gui drops a removed namespace's pages without sending gui.list.remove.
          for (const gone of this.active.splice(at, count)) {
            this.ns(gone).pages = [];
            this.ns(gone).focus = 0;
          }
        } else (this.ns(id).data[m.property as string] as unknown[])?.splice(at, count);
        break;
      case 'mycroft.gui.list.insert': {
        const ns = this.ns(id);
        const i = this.active.indexOf(id);
        // ovos-gui moves an active namespace to the front before its first pages without saying so.
        if (!ns.pages.length && i > 0 && id !== this.lastInsert) this.active.unshift(...this.active.splice(i, 1));
        ns.pages.splice(at, 0, ...((m.data as Json[]) ?? []).map((p) => String(p.page ?? p.url)));
        break;
      }
      case 'mycroft.gui.list.move': {
        const pages = this.ns(id).pages;
        pages.splice(m.to as number, 0, ...pages.splice(m.from as number, count));
        break;
      }
      case 'mycroft.gui.list.remove': {
        const ns = this.ns(id);
        ns.pages.splice(at, count);
        ns.focus = Math.min(ns.focus, Math.max(0, ns.pages.length - 1));
        break;
      }
      case 'mycroft.events.triggered':
        if (id !== 'system' && m.event_name === FOCUS) this.ns(id).focus = Number((m.data as Json)?.number ?? 0) | 0;
        break;
    }
  }

  /** What GUI-1 would hold: the active namespaces with pages, active first, each with its focused page. */
  shown(): Shown[] {
    return this.active
      .filter((id) => this.ns(id).pages.length)
      .map((id) => {
        const ns = this.ns(id);
        const index = Math.min(ns.focus, ns.pages.length - 1);
        return { skillId: id, template: templateOf(ns.pages[index]), data: ns.data, index, count: ns.pages.length };
      });
  }
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export interface LegacyOptions {
  sessionId?: string;
  /**
   * Milliseconds to gather the legacy messages of one change before sending GUI-1 frames (default 30). ovos-gui
   * may send a page before the data it shows; gathered, the page arrives with its data. 0 sends at once.
   */
  settleMs?: number;
  /** Sent on the GUI socket when it opens, as mycroft-gui does; ovos-gui then replays its state. */
  hello?: Json;
  /**
   * Bus messages the page may say on the core bus besides the screen's own answers: the distribution's buttons
   * (a corner's send:<type>) – each type named here, nothing else.
   */
  sends?: string[];
}

export class LegacyBridge implements Transport {
  onMessage: (text: string) => void = () => {};
  onClose: () => void = () => {};
  state = new LegacyState();
  private last: Shown[] = [];
  private welcomed = false;
  private readonly session: string;

  constructor(
    private readonly gui: Channel,
    private readonly core: Channel | null,
    private readonly options: LegacyOptions = {},
  ) {
    this.session = options.sessionId ?? 'default';
  }

  async open(): Promise<void> {
    this.gui.onMessage = (text) => this.fromGui(text);
    this.gui.onClose = () => this.onClose();
    await this.gui.open();
    if (this.core) {
      this.core.onMessage = (text) => this.fromCore(text);
      this.core.onClose = () => {};
      await this.core.open();
    }
  }

  send(text: string): void {
    const f = JSON.parse(text) as Json;
    if (f.type === 'hello') {
      this.emit({ type: 'welcome', protocol: PROTOCOL, version: VERSION, session_id: this.session, server: 'ovos-gui-web legacy bridge' });
      this.welcomed = true;
      this.emit({ type: 'snapshot', session_id: this.session, stack: this.stack(this.state.shown()) });
      this.last = this.state.shown().map((s) => ({ ...s, data: structuredClone(s.data) }));
      if (this.options.hello) {
        // ovos-gui replays its whole state to a client that says hello: start from nothing.
        this.state = new LegacyState();
        this.gui.send(JSON.stringify(this.options.hello));
      }
    } else if (f.type === 'interaction') {
      this.event(String(f.namespace), String(f.event), (f.data as Json) ?? {});
    } else if (f.type === 'bus' && (String(f.msg_type).startsWith(MEDIA_PREFIX) || FACE_ANSWERS.test(String(f.msg_type)) || CHIP_ASKS.test(String(f.msg_type)) || this.options.sends?.includes(String(f.msg_type)))) {
      // the screen as the media player (media.ts) answers on the core bus, as mycroft-gui's media service does
      this.core?.send(JSON.stringify({ type: f.msg_type, data: (f.data as Json) ?? {}, context: { source: 'ovos-gui-web' } }));
    } else if (f.type === 'focus') {
      this.event(String(f.namespace), FOCUS, { number: f.page_number, skillId: f.namespace });
      // another of the namespace's pages (the pager): shown at once, as mycroft-gui turns its own pages
      const ns = this.state.ns(String(f.namespace));
      const n = Number(f.page_number) | 0;
      if (n !== ns.focus && n >= 0 && n < ns.pages.length) {
        ns.focus = n;
        this.diff();
      }
    }
  }

  close(): void {
    this.gui.close();
    this.core?.close();
  }

  /** mycroft-gui's event shape: `parameters`, and system events in the `system` namespace. */
  private event(namespace: string, name: string, parameters: Json): void {
    this.gui.send(JSON.stringify({ type: 'mycroft.events.triggered', namespace: name.startsWith('system.') ? 'system' : namespace, event_name: name, parameters }));
  }

  private emit(frame: Json): void {
    this.onMessage(JSON.stringify(frame));
  }

  private stack(shown: Shown[]): Json[] {
    return shown.map((s) => ({ skill_id: s.skillId, template: s.template, data: s.data, index: s.index, page_count: s.count }));
  }

  private fromGui(text: string): void {
    let m: Json;
    try {
      m = JSON.parse(text);
    } catch {
      return;
    }
    this.state.apply(m);
    if (!this.welcomed) return;
    const wait = this.options.settleMs ?? 30;
    if (!wait) return this.diff();
    if (!this.pending) this.pending = setTimeout(() => {
      this.pending = undefined;
      this.diff();
    }, wait);
  }

  private pending?: ReturnType<typeof setTimeout>;

  /** The GUI-1 frames for what changed since the last message. */
  private diff(): void {
    const next = this.state.shown();
    const prev = this.last;
    const s = this.session;
    for (const old of prev) {
      if (!next.some((n) => n.skillId === old.skillId)) this.emit({ type: 'deactivated', skill_id: old.skillId, session_id: s });
    }
    for (const n of [...next].reverse()) {
      const old = prev.find((p) => p.skillId === n.skillId);
      if (!old || old.template !== n.template || old.index !== n.index || old.count !== n.count) {
        this.emit({ type: 'template', skill_id: n.skillId, template: n.template, data: n.data, session_id: s, index: n.index, page_count: n.count });
      } else if (!same(old.data, n.data)) {
        this.emit({ type: 'session_update', skill_id: n.skillId, data: n.data, session_id: s });
      }
    }
    if (next.length && (!prev.length || prev[0].skillId !== next[0].skillId)) this.emit({ type: 'activated', skill_id: next[0].skillId, session_id: s });
    if (!next.length && prev.length) this.emit({ type: 'idle', session_id: s });
    this.last = next.map((n) => ({ ...n, data: structuredClone(n.data) }));
  }

  /** Core bus messages the face follows (and gui.ambient.*) become `status` frames, as the adapter forwards them. */
  private fromCore(text: string): void {
    if (!this.welcomed) return;
    let m: Json;
    try {
      m = JSON.parse(text);
    } catch {
      return;
    }
    const topic = String(m.type ?? '');
    if (statusRole(topic) || topic.startsWith('gui.ambient.') || topic.startsWith(MEDIA_PREFIX) || FACE_ASKS.test(topic) || CHIP_HEARS.test(topic)) this.emit({ type: 'status', event_name: topic, data: (m.data as Json) ?? {}, session_id: this.session });
  }
}

/** A WebSocket as a `Channel`. */
export class SocketChannel implements Channel {
  private ws?: WebSocket;
  onMessage: (text: string) => void = () => {};
  onClose: () => void = () => {};
  constructor(readonly url: string) {}
  open(): Promise<void> {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(this.url);
      this.ws = ws;
      ws.onopen = () => resolve();
      ws.onerror = () => reject(new Error(`could not open ${this.url}`));
      ws.onmessage = (e) => this.onMessage(String(e.data));
      ws.onclose = () => this.onClose();
    });
  }
  send(text: string): void {
    this.ws?.send(text);
  }
  close(): void {
    this.ws?.close();
  }
}

/**
 * A legacy ovos-gui over the network, as visage and mycroft-gui reach it: announce on the core bus
 * (`mycroft.gui.connected`), wait for `mycroft.gui.port` with our id, then open ws://host:port/gui and announce again.
 */
export function legacyOverNetwork(coreUrl: string, options: LegacyOptions = {}): LegacyBridge {
  const guiId = `ovos-gui-web-${Math.random().toString(36).slice(2, 8)}`;
  const core = new SocketChannel(coreUrl);
  const announce = { gui_id: guiId, framework: 'qt5' };
  let port: (url: string) => void;
  const guiUrl = new Promise<string>((r) => (port = r));
  const gui: Channel = {
    onMessage: () => {},
    onClose: () => {},
    async open() {
      const socket = new SocketChannel(await guiUrl);
      socket.onMessage = (t) => gui.onMessage(t);
      socket.onClose = () => gui.onClose();
      await socket.open();
      gui.send = (t) => socket.send(t);
      gui.close = () => socket.close();
      socket.send(JSON.stringify({ type: 'mycroft.gui.connected', ...announce }));
    },
    send: () => {},
    close: () => {},
  };
  const bridge = new LegacyBridge(gui, core, options);
  // The core bus opens first: the port answer comes on it.
  const open = bridge.open.bind(bridge);
  bridge.open = async () => {
    const onCore = (text: string) => {
      const m = JSON.parse(text) as Json;
      if (m.type === 'mycroft.gui.port' && (m.data as Json)?.gui_id === guiId) {
        const u = new URL(coreUrl);
        port(`${u.protocol}//${u.hostname}:${(m.data as Json).port}/gui`);
      }
    };
    core.onMessage = onCore;
    await core.open();
    core.send(JSON.stringify({ type: 'mycroft.gui.connected', data: announce, context: {} }));
    const real = core.open.bind(core);
    core.open = async () => {};
    await open();
    core.open = real;
    const fromCore = core.onMessage;
    core.onMessage = (t) => {
      onCore(t);
      fromCore(t);
    };
  };
  return bridge;
}
