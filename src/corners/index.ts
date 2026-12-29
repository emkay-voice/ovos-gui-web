/**
 * The screen's corners (ovos-gui-web#13): live chips and buttons in the shell's places. What goes where is data – a
 * short spec a distribution gives in its configuration, or the standalone app takes from its address:
 *
 *   ?corners=activity,listen,settings
 *   ?corners=activity@bottom-left,listen        something in another place
 *   ?corners=listen>page:emkay-where,activity   what a tap opens (with a control panel: &panel=)
 *   ?corners=home>send:ovos.homepanel.show@bottom-left   a button that says something on the bus
 *   ?corners=[{"name":"home","icon":"⌂","label":"…","open":"send:…"}]   the list, as JSON in the address
 *   &hear=house&voice=house&think=house         where things go, when the screen can't see it on the bus
 *
 * or the same as a list, with a picture and a name of the distribution's own:
 *
 *   [{"name": "activity"}, {"name": "page:my-privacy", "slot": "top-right", "icon": "/logo.svg", "label": "Privacy"}]
 *
 * The names:
 *
 *   listen       where it hears, speaks and thinks (top right)
 *   activity     "What happened?": the last question and how it went (top left)
 *   badge:<id>   a picture and a word that somebody on the bus keeps, and a tap back to them (top; badge.ts)
 *   settings     ⚙ – the pinned pages and All settings        ┐ with the settings shell (createSettings): a host
 *   menu         the control panel's whole menu                │ that reaches a control panel. The standalone app
 *   page:<id>    one of the panel's pages                      │ has none, so there these are left out.
 *   pages:<a>+<b>  panel pages one under the other            ┘
 *   <name>       a host's or a pack's own chip (registerCorner) – or, with `open`, a button of the distribution's own
 *
 * Every item may also say what a tap opens (`open`: "settings", "menu", "page:<id>", "send:<message type>" – the
 * message on the bus, so a skill shows its screen without a word – an address, http(s)://…, which the screen goes to,
 * with {here} in it for the screen's own address, so the page can send it back – or, from code, a function of the
 * host's own), so the listening chip can open a distribution's own privacy page, and an `id` for the element.
 * A chip's tap opens its own page on the screen (× closes it). The chips work wherever the speech is done – on this
 * device, in a house over HiveMind, or Home Assistant's voice – as long as what happens comes as the bus topics the
 * face follows. A service can also say where things go: `ovos.gui-web.where` {hear, voice, think} – the words partOf
 * reads, or parts {what, host} – and room (audio plugins listen to the room) and local_only (true: the shield).
 */
import './corners.css';
import type { Display } from '../display';
import type { Json } from '../gui1/frames';
import { SLOTS, type Slot } from '../shell';
import { statusRole } from '../status';
import { badgeOf, createBadge } from './badge';
import { createHappenedChip, happenedPage, Questions } from './happened';
import { createListenChip, partOf, wherePage, type Kind, type Part } from './listen';
import { chipWords, type Words } from './words';

/**
 * Where corners go: a display, or any page host with the shell's places. Without the bus (a page host of panel pages
 * only) the buttons work and the chips stay at rest.
 */
export type CornerHost = Pick<Display, 'shell' | 'showPage'> & Partial<Pick<Display, 'onBus' | 'sendBus'>>;

export interface CornerContext {
  display: CornerHost;
  /** The chips' words (the host's own, or chipWords for `lang`). */
  t: Words;
  lang: string;
  /** Hears what the screen hears on the bus. */
  onBus: Display['onBus'];
  /** Says something on the bus; false when it can't. */
  sendBus: Display['sendBus'];
  /** Opens a page of the chip's own on the screen, titled, with × to close it. */
  openPage: (id: string, title: string, el: HTMLElement) => void;
  /** What a tap opens instead of the chip's own page, when the spec says (`open`). */
  tap?: () => void;
  /** Settings for the chips (from the address: hear, voice, think …). */
  options: Record<string, string>;
}

export interface Corner {
  el: HTMLElement;
  /** Where it goes when the spec doesn't say. */
  slot: Slot;
  stop?: () => void;
  /** Draws it again (the host's language changed). */
  render?: () => void;
}

/** What mountCorners placed: call it to take them away; `render` draws the chips again in a new language. */
export type Corners = (() => void) & { render(): void };

export type CornerMaker = (ctx: CornerContext) => Corner;

const MAKERS = new Map<string, CornerMaker>();

/** A chip of a host's or a pack's own, by a name a spec can use (letters, digits, - and _). */
export function registerCorner(name: string, make: CornerMaker): void {
  if (!/^[a-z0-9_-]+$/i.test(name)) throw new Error(`a corner's name is letters, digits, - and _: ${name}`);
  MAKERS.set(name, make);
}

/** The chips there are names for. */
export const cornerNames = (): string[] => [...MAKERS.keys()];

/** One thing in a corner, as a spec says it. */
export interface CornerItem {
  name: string;
  slot?: Slot;
  /** What a tap opens: settings, menu, page:<id>, pages:<a>+<b>, send:<message type> – or, from code, a function. */
  open?: string | (() => void);
  /** The element's id (a host's styles or tests find it by it). */
  id?: string;
  /** For a button (settings, menu, a page): an image (http(s), data: or same-origin) or a short glyph. */
  icon?: string;
  label?: string;
}

/**
 * A spec as a list: "listen>page:where,activity@bottom-left" → [{name: "listen", open: "page:where"},
 * {name: "activity", slot: "bottom-left"}];
 * a list (from JSON) is checked and kept – an unknown place is dropped, the thing stays.
 */
export function parseCorners(spec: string | CornerItem[] | null | undefined): CornerItem[] {
  const slotOf = (at: unknown) => SLOTS.find((x) => x === String(at ?? '').trim());
  // the list as JSON (an address can carry it, with the distribution's own pictures and names)
  if (typeof spec === 'string' && spec.trim().startsWith('[')) {
    try {
      const list = JSON.parse(spec);
      if (Array.isArray(list)) spec = list as CornerItem[];
    } catch {
      return [];
    }
  }
  if (Array.isArray(spec)) {
    return spec
      .filter((c) => c && typeof c.name === 'string' && c.name.trim())
      .map((c) => {
        const item: CornerItem = { name: c.name.trim() };
        const slot = slotOf(c.slot);
        if (slot) item.slot = slot;
        if (typeof c.icon === 'string') item.icon = c.icon;
        if (typeof c.label === 'string') item.label = c.label;
        if (typeof c.open === 'string' || typeof c.open === 'function') item.open = c.open;
        if (typeof c.id === 'string' && /^[a-z][\w-]*$/i.test(c.id)) item.id = c.id;
        return item;
      });
  }
  return String(spec ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => {
      // name>open@slot – what a tap opens, and the place, both optional
      const [what, at] = s.split('@');
      const [name, open] = what.split('>');
      const item: CornerItem = { name: name.trim() };
      if (open?.trim()) item.open = open.trim();
      const slot = slotOf(at);
      if (slot) item.slot = slot;
      return item;
    });
}

/** Buttons the settings shell opens, by name: a glyph and where they go when the spec doesn't say. */
const BUTTONS: Record<string, { icon: string; slot: Slot }> = {
  settings: { icon: '⚙', slot: 'top-right' },
  menu: { icon: '☰', slot: 'top-right' },
  page: { icon: '▤', slot: 'top-right' },
};

export interface MountCornersOptions {
  lang?: string;
  /** The host's own words instead of the chips' (the same keys). */
  t?: Words;
  options?: Record<string, string>;
  /**
   * What settings, menu, page:<id> and pages:<a>+<b> open (the settings shell gives it: Settings.corners); null for a
   * name it doesn't know. Without it those are left out.
   */
  open?: (name: string, title: string) => (() => void) | null;
}

/** An address a corner opens, with {here} as this screen's own address. */
export function addressOf(open: string, here: string = location.href): string {
  return open.split('{here}').join(encodeURIComponent(here));
}

/** Places what a spec names; returns a function that takes it away again. Unknown names are left out. */
export function mountCorners(display: CornerHost, spec: string | CornerItem[], o: MountCornersOptions = {}): Corners {
  const lang = o.lang ?? navigator.language;
  const ctx: CornerContext = {
    display,
    t: o.t ?? chipWords(lang),
    lang,
    onBus: (fn) => display.onBus?.(fn) ?? (() => {}),
    sendBus: (type, data) => display.sendBus?.(type, data) ?? false,
    openPage: (id, title, el) => void display.showPage(el, { id, title, closeLabel: (o.t ?? chipWords(lang))('chip.close') }),
    options: o.options ?? {},
  };
  const removers: (() => void)[] = [];
  const renders: (() => void)[] = [];
  /** What an item's `open` says, as a function (null: nothing that can open it here). */
  const opener = (open: CornerItem['open'], title: string): (() => void) | null => {
    if (typeof open === 'function') return open;
    if (typeof open !== 'string') return null;
    // send:<message type> – said on the bus as it is (a skill's own message: its screen comes up)
    const send = /^send:([\w.:-]+)$/.exec(open);
    if (send) return display.sendBus ? () => void ctx.sendBus(send[1], {}) : null;
    // an address: the screen goes there ({here}: back to this screen, for a page that sends you back)
    if (/^https?:\/\//.test(open)) return () => location.assign(addressOf(open));
    return o.open?.(open, title) ?? null;
  };
  for (const { name, slot, icon, label, open, id } of parseCorners(spec)) {
    const badge = /^badge:([a-z0-9_-]+)$/i.exec(name);
    const make = badge ? badgeCorner(badge[1]) : MAKERS.get(name);
    if (!make) {
      // a button: the shell's (settings, menu, a page), or a distribution's own with its own `open`
      const button = BUTTONS[name.replace(/^pages?:.*/, 'page')];
      const go = open !== undefined ? opener(open, label ?? '') : button ? o.open?.(name, label ?? '') : null;
      if (go) {
        const b = display.shell.icon(slot ?? button?.slot ?? 'top-right', { label: label ?? name, icon: icon ?? button?.icon ?? '•', onClick: go });
        if (id) b.el.id = id;
        removers.push(b.remove);
      } else if (!button && open === undefined) {
        console.warn(`[gui-web] nothing in a corner is called ${name} (there are: ${cornerNames().join(', ')}, and with a control panel settings, menu, page:<id>)`);
      }
      continue;
    }
    const tap = open !== undefined ? opener(open, label ?? '') ?? undefined : undefined;
    const c = make(tap ? { ...ctx, tap } : ctx);
    if (id) c.el.id = id;
    if (c.render) renders.push(c.render);
    const off = display.shell.place(slot ?? c.slot, c.el);
    removers.push(() => {
      off();
      c.stop?.();
    });
  }
  return Object.assign(() => removers.forEach((r) => r()), { render: () => renders.forEach((r) => r()) });
}

/** badge:<id> – kept by whoever answers to that id on the bus. */
const badgeCorner = (id: string): CornerMaker => (ctx) => {
  const badge = createBadge(ctx.tap ?? (() => void ctx.sendBus('ovos.gui-web.badge.tap', { id })));
  let told = false;
  // asked until somebody has said something: they may start after the screen, or not be there at all
  let tries = 0;
  const ask = () => {
    if (told || ++tries > 30) return clearInterval(asking);
    ctx.sendBus('ovos.gui-web.badge.get', { id });
  };
  const asking = setInterval(ask, 2000);
  const off = ctx.onBus((topic, data) => {
    if (topic === 'ovos.gui-web.badge' && data.id === id) {
      told = true;
      badge.show(badgeOf(data));
    }
  });
  return {
    el: badge.el,
    slot: 'top',
    stop: () => {
      clearInterval(asking);
      off();
    },
  };
};

const enabled = (d: Json) => d.enabled === true || d.local_only === true;

registerCorner('listen', (ctx) => {
  const parts: Partial<Record<Kind, Part>> = {};
  for (const k of ['hear', 'voice', 'think'] as Kind[]) {
    const p = partOf(ctx.options[k]);
    if (p) parts[k] = p;
  }
  const chip = createListenChip({
    t: ctx.t,
    parts,
    onOpen: ctx.tap ?? (() => ctx.openPage('gui-where', ctx.t('privacy.title'), wherePage(ctx.t, chip))),
  });
  // how local only stands now (ovos-PHAL-plugin-netpolicy answers it), asked once the bus is there; nobody
  // answering leaves it off
  let tries = 0;
  const ask = setInterval(() => {
    if (ctx.sendBus('ovos.local_only.status', {}) || ++tries > 30) clearInterval(ask);
  }, 2000);
  const listening = ctx.onBus((topic, data) => {
    const role = statusRole(topic);
    if (role === 'listenStart') chip.active('hear', true);
    // listening is over when it ends – or when what was heard is being handled (not every listener says it ended)
    else if (role === 'listenEnd' || role === 'thinkStart' || role === 'failed' || role === 'stopped') chip.active('hear', false);
    if (role === 'speakStart') chip.active('voice', true);
    else if (role === 'speakEnd' || role === 'stopped') chip.active('voice', false);
    if (topic === 'ovos.local_only.changed' || topic === 'ovos.local_only.status.response') chip.localOnly(enabled(data));
    if (topic === 'ovos.gui-web.where') {
      const next: Partial<Record<Kind, Part>> = {};
      for (const k of ['hear', 'voice', 'think'] as Kind[]) {
        const p = partOf(data[k]);
        if (p) next[k] = p;
      }
      chip.set(next);
      if (typeof data.room === 'boolean') chip.room(data.room);
      // how it stands (a host telling it again, at start): the shield, without "Local only" flashing up
      if (typeof data.local_only === 'boolean') chip.localOnly(data.local_only, true);
    }
  });
  chip.start();
  const off = () => {
    clearInterval(ask);
    listening();
  };
  return { el: chip.el, slot: 'top-right', stop: off, render: chip.render };
});

registerCorner('activity', (ctx) => {
  const questions = new Questions((s) => {
    if (s.outcome) chip.show({ text: s.text, outcome: s.outcome });
  });
  const chip = createHappenedChip({
    t: ctx.t,
    onOpen: ctx.tap ?? (() => ctx.openPage('gui-happened', ctx.t('act.title'), happenedPage(ctx.t, questions.list, ctx.lang))),
  });
  const off = ctx.onBus((topic, data) => questions.push(topic, data));
  chip.start();
  return { el: chip.el, slot: 'top-left', stop: off, render: chip.render };
});
