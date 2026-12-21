/**
 * Corner chips for every screen (ovos-gui-web#13): live chips in the shell's places, fed from the bus the screen
 * already hears. Two come with the screen –
 *
 *   listen     where it hears, speaks and thinks (top right)
 *   activity   "What happened?": the last question and how it went (top left)
 *
 * – and a host or a pack adds its own with `registerCorner`, so a screen can show other chips that open other pages.
 * Which ones, and where, is a short spec, as the standalone app takes it from its address:
 *
 *   ?corners=listen,activity
 *   ?corners=activity@bottom-left,listen      a chip in another place
 *   &hear=house&voice=house&think=house       where things go, when the screen can't see it on the bus
 *
 * A tap opens the chip's page on the screen (× closes it). The chips work wherever the speech is done – on this
 * device, or in a house over HiveMind: the listener's and the voice's messages, and what was heard and said, all
 * come on this device's bus. A service can also say where things go on the bus: `ovos.gui-web.where`
 * {hear, voice, think} with the words partOf reads.
 */
import './corners.css';
import type { Display } from '../display';
import type { Json } from '../gui1/frames';
import { SLOTS, type Slot } from '../shell';
import { statusRole } from '../status';
import { createHappenedChip, happenedPage, Questions } from './happened';
import { createListenChip, partOf, wherePage, type Kind, type Part } from './listen';
import { chipWords, type Words } from './words';

export interface CornerContext {
  display: Display;
  /** The chips' words (the host's own, or chipWords for `lang`). */
  t: Words;
  lang: string;
  /** Hears what the screen hears on the bus. */
  onBus: Display['onBus'];
  /** Says something on the bus. */
  sendBus: Display['sendBus'];
  /** Opens a page of the chip's own on the screen, titled, with × to close it. */
  openPage: (id: string, title: string, el: HTMLElement) => void;
  /** Settings for the chips (from the address: hear, voice, think …). */
  options: Record<string, string>;
}

export interface Corner {
  el: HTMLElement;
  /** Where it goes when the spec doesn't say. */
  slot: Slot;
  stop?: () => void;
}

export type CornerMaker = (ctx: CornerContext) => Corner;

const MAKERS = new Map<string, CornerMaker>();

/** A chip of a host's or a pack's own, by a name a spec can use (letters, digits, - and _). */
export function registerCorner(name: string, make: CornerMaker): void {
  if (!/^[a-z0-9_-]+$/i.test(name)) throw new Error(`a corner's name is letters, digits, - and _: ${name}`);
  MAKERS.set(name, make);
}

/** The chips there are names for. */
export const cornerNames = (): string[] => [...MAKERS.keys()];

/** "listen,activity@bottom-left" → [{name: "listen"}, {name: "activity", slot: "bottom-left"}]. */
export function parseCorners(spec: string | null | undefined): { name: string; slot?: Slot }[] {
  return String(spec ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => {
      const [name, at] = s.split('@');
      const slot = SLOTS.find((x) => x === at?.trim());
      return slot ? { name: name.trim(), slot } : { name: name.trim() };
    });
}

export interface MountCornersOptions {
  lang?: string;
  /** The host's own words instead of the chips' (the same keys). */
  t?: Words;
  options?: Record<string, string>;
}

/** Places the chips a spec names; returns a function that takes them away again. Unknown names are left out. */
export function mountCorners(display: Display, spec: string, o: MountCornersOptions = {}): () => void {
  const lang = o.lang ?? navigator.language;
  const ctx: CornerContext = {
    display,
    t: o.t ?? chipWords(lang),
    lang,
    onBus: (fn) => display.onBus(fn),
    sendBus: (type, data) => display.sendBus(type, data),
    openPage: (id, title, el) => void display.showPage(el, { id, title, closeLabel: (o.t ?? chipWords(lang))('chip.close') }),
    options: o.options ?? {},
  };
  const removers: (() => void)[] = [];
  for (const { name, slot } of parseCorners(spec)) {
    const make = MAKERS.get(name);
    if (!make) {
      console.warn(`[gui-web] no corner chip called ${name} (there are: ${cornerNames().join(', ')})`);
      continue;
    }
    const c = make(ctx);
    const off = display.shell.place(slot ?? c.slot, c.el);
    removers.push(() => {
      off();
      c.stop?.();
    });
  }
  return () => removers.forEach((r) => r());
}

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
    onOpen: () => ctx.openPage('gui-where', ctx.t('privacy.title'), wherePage(ctx.t, chip)),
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
    else if (role === 'listenEnd' || role === 'failed' || role === 'stopped') chip.active('hear', false);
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
    }
  });
  chip.start();
  const off = () => {
    clearInterval(ask);
    listening();
  };
  return { el: chip.el, slot: 'top-right', stop: off };
});

registerCorner('activity', (ctx) => {
  const questions = new Questions((s) => {
    if (s.outcome) chip.show({ text: s.text, outcome: s.outcome });
  });
  const chip = createHappenedChip({
    t: ctx.t,
    onOpen: () => ctx.openPage('gui-happened', ctx.t('act.title'), happenedPage(ctx.t, questions.list, ctx.lang)),
  });
  const off = ctx.onBus((topic, data) => questions.push(topic, data));
  chip.start();
  return { el: chip.el, slot: 'top-left', stop: off };
});
