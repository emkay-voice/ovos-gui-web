/**
 * The listening chip (ovos-gui-web#13, from Emkay's privacy.js): where the assistant hears, speaks and thinks, in a
 * corner, with an icon of eyes in the place they are:
 *
 *   on this device   the eyes in a phone/capsule
 *   in your home     the eyes in a house          (a house over HiveMind, Home Assistant, a server on the LAN)
 *   elsewhere        the eyes in a cloud, amber   (a server on the internet)
 *   the browser      the eyes in a browser window (the browser's own recognition or voice)
 *
 * At rest it is only the icon, faint: the place everything goes to, the "furthest" of the three. While it listens
 * (after the wake word) or speaks it opens up with a word on where that goes; when that is elsewhere it is amber and
 * stays a moment longer. Local only is a small green shield on the icon. The wake word itself is always on the device.
 *
 * The chip only draws how things stand; who knows that tells it (`set`, `active`, `localOnly`, `room`): the bus
 * (`listenFromBus`), or a host that knows more (Emkay: its speech plugins, the browser's voice).
 */
import type { Words } from './words';

export type Kind = 'hear' | 'voice' | 'think';
export type Where = 'device' | 'house' | 'external';
/** One part: device | house | own (a server of your own, host) | ha | browser | browser-local | server (host) | public */
export interface Part {
  what: string;
  host?: string;
}

const EYES = (cx: number, cy: number, r = 7, gap = 13) => `<g fill="none" stroke-width="4" stroke-linecap="round">
  <circle cx="${cx - gap}" cy="${cy}" r="${r}" stroke="#555"/><path d="M${cx - gap - r} ${cy}a${r} ${r} 0 0 1 ${2 * r} 0" stroke="currentColor"/>
  <circle cx="${cx + gap}" cy="${cy}" r="${r}" stroke="#555"/><path d="M${cx + gap - r} ${cy}a${r} ${r} 0 0 1 ${2 * r} 0" stroke="currentColor"/></g>`;

/** The four icons, 64×64: white lines and eyes. */
export const LISTEN_ICONS: Record<'device' | 'house' | 'external' | 'browser', string> = {
  device: `<svg viewBox="0 0 64 64" aria-hidden="true"><rect x="14" y="6" width="36" height="52" rx="12"
    fill="none" stroke="currentColor" stroke-width="4.5"/>${EYES(32, 30, 5.5, 8)}
    <path d="M27 44q5 3.5 10 0" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round"/></svg>`,
  house: `<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M8 30 L32 9 L56 30 V55 H8 Z" fill="none"
    stroke="currentColor" stroke-width="4.5" stroke-linejoin="round"/>${EYES(32, 38, 5.5, 9)}</svg>`,
  external: `<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M18 50 H48 A12 12 0 0 0 48 26 A16 16 0 0 0 18 24
    A13 13 0 0 0 18 50 Z" fill="none" stroke="currentColor" stroke-width="4.5" stroke-linejoin="round"/>${EYES(33, 38, 5, 8)}</svg>`,
  browser: `<svg viewBox="0 0 64 64" aria-hidden="true"><rect x="6" y="10" width="52" height="44" rx="7"
    fill="none" stroke="currentColor" stroke-width="4.5"/><path d="M8 22 H56" stroke="currentColor" stroke-width="4"/>
    <g fill="currentColor"><circle cx="14" cy="16" r="2"/><circle cx="21" cy="16" r="2"/></g>${EYES(32, 38, 5, 8)}</svg>`,
};

/** The small shield on the icon while nothing leaves the device. */
const SHIELD = `<svg class="listen-shield" viewBox="0 0 64 64" aria-hidden="true"><path d="M32 6 L54 13 V30
  Q54 49 32 58 Q10 49 10 30 V13 Z" fill="currentColor"/><path d="M22 32 l7 7 l13 -14" fill="none" stroke="#000"
  stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

/**
 * A chip's classes: its own, then any a host put on the element itself (Emkay's in-shell), so a redraw keeps them.
 * `managed` are the state classes the chip sets and takes away again.
 */
export function withHostClasses(el: HTMLElement, base: string, managed: string[], next: string): string {
  const own = new Set([...base.split(/\s+/), ...managed]);
  const host = [...el.classList].filter((c) => !own.has(c));
  return [next, ...host].join(' ');
}

const RANK: Record<Where, number> = { device: 0, house: 1, external: 2 };

/** A host on the house's own network: a name without dots, .local and the like, or a private address. */
export function isHomeHost(host: string | null | undefined): boolean {
  const h = String(host || '').toLowerCase().replace(/^\[|\]$/g, '');
  if (!h) return false;
  if (!h.includes('.') && !h.includes(':')) return true;
  if (/\.(local|lan|home|home\.arpa|internal|localdomain)$/.test(h) || h === 'localhost') return true;
  if (/^(10\.|127\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h)) return true;
  return /^(::1|f[cd][0-9a-f]{2}:|fe80:)/.test(h);
}

/** device | house | external, for a part. */
export function whereOf(part: Part | null | undefined): Where {
  if (!part || part.what === 'device' || part.what === 'browser-local') return 'device';
  return ['house', 'own', 'ha'].includes(part.what) ? 'house' : 'external';
}

/** The icon for a part: the browser's own, else where it is. */
export const iconOf = (part: Part | null | undefined): keyof typeof LISTEN_ICONS =>
  String(part?.what || '').startsWith('browser') ? 'browser' : whereOf(part);

/** Where a part is, in words. */
export function partLabel(t: Words, part: Part | null | undefined): string {
  switch (part?.what) {
    case 'house': return t('privacy.house');
    case 'ha': return t('privacy.ha');
    case 'own': return t('privacy.own', { host: part.host });
    case 'browser': return t('privacy.browser');
    case 'browser-local': return t('privacy.browser.local');
    case 'public': return t('privacy.public');
    case 'server': return t('privacy.external', { host: part.host });
    default: return t('privacy.device');
  }
}

/**
 * A part from a word, as an address or a bus message says it: "device", "house", "ha", "public", "browser",
 * "own:<host>", "server:<host>", or a bare host name (on the house's network: own, else a server).
 */
export function partOf(word: unknown): Part | null {
  if (word && typeof word === 'object' && typeof (word as Part).what === 'string') return word as Part;
  const w = String(word ?? '').trim();
  if (!w) return null;
  const m = /^(own|server):(.+)$/.exec(w);
  if (m) return { what: m[1], host: m[2] };
  if (['device', 'house', 'ha', 'public', 'browser', 'browser-local'].includes(w)) return { what: w };
  if (w === 'external') return { what: 'public' };
  return isHomeHost(w) ? { what: 'own', host: w } : { what: 'server', host: w };
}

export interface ListenChip {
  el: HTMLElement;
  /** Where things are (a part per kind); kinds not given stay as they are. */
  set(parts: Partial<Record<Kind, Part>>): void;
  /** Listening ("hear") or speaking ("voice") starts (true) or ends (false). */
  active(kind: 'hear' | 'voice', on: boolean): void;
  /** Local only (ovos.local_only) on or off: "Local only" / "Online again" a moment – or, `quiet`, only the shield. */
  localOnly(on: boolean, quiet?: boolean): void;
  readonly isLocalOnly: boolean;
  /** Audio plugins listen to the room (on this device). */
  room(on: boolean): void;
  readonly hasRoom: boolean;
  /** What is in use now for a kind. */
  part(kind: Kind): Part;
  /** Shows the chip. */
  start(): void;
  /** Draws it again (another language). */
  render(): void;
}

export interface ListenOptions {
  t: Words;
  el?: HTMLElement;
  /** The classes before the chip's state (default "gui-chip listen"); a host keeps its own look with its own. */
  base?: string;
  parts?: Partial<Record<Kind, Part>>;
  onOpen?: () => void;
  /** After each change (a host's own page or the control panel's mirrors it). */
  onRender?: (now: { hear: string; voice: string; think: string; room: boolean; local_only: boolean }) => void;
}

export function createListenChip(o: ListenOptions): ListenChip {
  const chip = o.el ?? document.createElement('button');
  const base = o.base ?? 'gui-chip listen';
  const t = o.t;
  let parts: Record<Kind, Part> = { hear: { what: 'device' }, voice: { what: 'device' }, think: { what: 'device' }, ...o.parts };
  let active: 'hear' | 'voice' | null = null;
  let closeTimer: ReturnType<typeof setTimeout> | undefined;
  let local = false;
  let room = false;
  let switched: string | null = null;
  const label = (p: Part) => partLabel(t, p);

  function render(): void {
    const all = (['hear', 'voice', 'think'] as Kind[]).map((k) => parts[k]);
    const shown = active ? parts[active] : all.reduce((a, b) => (RANK[whereOf(b)] > RANK[whereOf(a)] ? b : a));
    const where = whereOf(shown);
    chip.innerHTML = `${LISTEN_ICONS[iconOf(shown)]}${local ? SHIELD : ''}<span class="listen-label"></span>`;
    chip.querySelector('.listen-label')!.textContent = switched || label(shown);
    chip.className = withHostClasses(chip, base, ['device', 'house', 'external', 'open', 'local', 'room'],
      `${base} ${where}${active || switched ? ' open' : ''}${local ? ' local' : ''}${room ? ' room' : ''}`);
    chip.setAttribute('aria-label', `${t('privacy.chip')}: ${label(shown)}${local ? ` · ${t('local.title')}` : ''}`);
    o.onRender?.({ hear: label(parts.hear), voice: label(parts.voice), think: label(parts.think), room, local_only: local });
  }

  if (o.onOpen) chip.addEventListener('click', () => o.onOpen!());
  chip.hidden = true;
  return {
    el: chip,
    set(next) {
      const changed = Object.entries(next).filter(([, p]) => p) as [Kind, Part][];
      if (!changed.length) return;
      parts = { ...parts, ...Object.fromEntries(changed) };
      render();
    },
    active(kind, on) {
      clearTimeout(closeTimer);
      if (on) {
        active = kind;
        render();
        return;
      }
      if (active !== kind) return;
      // elsewhere: open a moment longer, so it can't be missed
      closeTimer = setTimeout(() => {
        active = null;
        render();
      }, whereOf(parts[kind]) === 'external' ? 2500 : 800);
    },
    localOnly(on, quiet = false) {
      if (on === local) return;
      local = on;
      if (quiet) return render();
      switched = t(on ? 'local.title' : 'local.off');
      render();
      setTimeout(() => {
        switched = null;
        render();
      }, 3000);
    },
    get isLocalOnly() {
      return local;
    },
    room(on) {
      if (on === room) return;
      room = on;
      render();
    },
    get hasRoom() {
      return room;
    },
    part: (kind) => parts[kind],
    start() {
      render();
      chip.hidden = false;
    },
    render,
  };
}

/** The three lines (hears, speaks, thinks) as a page, with the wake word's line: what a tap on the chip opens. */
export function wherePage(t: Words, chip: ListenChip): HTMLElement {
  const box = document.createElement('div');
  box.className = 'gui-where';
  for (const k of ['hear', 'voice', 'think'] as Kind[]) {
    const p = chip.part(k);
    const row = document.createElement('div');
    row.className = `gui-where-row ${whereOf(p)}`;
    row.innerHTML = `${LISTEN_ICONS[iconOf(p)]}<span><b></b><small></small></span>`;
    row.querySelector('b')!.textContent = t(`privacy.${k}`);
    row.querySelector('small')!.textContent = partLabel(t, p);
    box.append(row);
  }
  const line = (cls: string, text: string) => Object.assign(document.createElement('p'), { className: cls, textContent: text });
  if (chip.isLocalOnly) box.append(line('gui-where-local', t('local.title')));
  box.append(line('gui-where-wake', t('privacy.wake')));
  if (chip.hasRoom) box.append(line('gui-where-room', t('privacy.room')));
  return box;
}
