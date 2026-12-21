/**
 * "What happened?" (ovos-gui-web#13, from Emkay's happened.js and activity.js): a corner chip that, after a
 * question, opens up for a few seconds with what was heard and a mark for how it went – ✓ answered, ? nobody
 * understood it (amber), ✗ something went wrong. No skill name and no time on the chip: not every answer has a skill
 * (common query, persona, fallback, the house), and what was heard is always in the user's own language.
 *
 * `summarize` reads one question's bus messages (legacy or ovos.* names); `Questions` gathers them from the bus as
 * they come, and `happenedPage` lists the last questions when the chip is tapped.
 */
import { specName } from '../status';
import { withHostClasses } from './listen';
import type { Words } from './words';

type Data = Record<string, unknown>;
export interface BusMsg {
  type: string;
  data?: Data;
  skill_id?: string;
}
export interface Event {
  t: number;
  msg: BusMsg;
}
export type Outcome = 'answered' | 'unmatched' | 'error';
export interface Answerer {
  kind: 'skill' | 'query' | 'persona' | 'fallback' | 'media' | 'converse' | 'stop' | 'ha';
  skill?: string;
}
export interface Summary {
  text: string;
  outcome: Outcome | null;
  by: Answerer | null;
  seconds: number | null;
}

const FALLBACK = 'ovos.skills.fallback.';

/** What was heard in an utterance message ("" when it says no words). */
const textOf = (m: BusMsg): string => {
  const u = m.data?.utterances;
  return Array.isArray(u) ? String(u[0] ?? '') : '';
};

/** A skill's id as a name: "ovos-skill-weather.openvoiceos" → "Weather". */
export function skillName(id: unknown): string {
  const s = String(id || '').replace(/\.[^.]+$/, '').replace(/^(ovos-skill-|skill-|ovos-)/, '').replace(/[-_]+/g, ' ').trim();
  return s ? s[0].toUpperCase() + s.slice(1) : '';
}

/** The kind of answer, from the intent's pipeline stage (ovos-core's pipeline ids). */
function kindOf(pipeline: unknown): Answerer['kind'] {
  const p = String(pipeline || '');
  if (/common.?query/.test(p)) return 'query';
  if (/persona/.test(p)) return 'persona';
  if (/fallback/.test(p)) return 'fallback';
  if (/ocp|common.?play/.test(p)) return 'media';
  if (/converse/.test(p)) return 'converse';
  if (/stop/.test(p)) return 'stop';
  if (/assist|homeassistant/.test(p)) return 'ha';
  return 'skill';
}

/**
 * One question's events in short: what was heard, how it went, who answered and how long the answer took (s). The
 * messages may have their legacy names ("speak", "recognizer_loop:utterance") or the ovos.* ones.
 */
export function summarize(list: Event[]): Summary {
  const ev = list.map((e) => ({ t: e.t, msg: { ...e.msg, type: specName(e.msg.type) } }));
  const msgs = ev.map((e) => e.msg);
  const handles = ev.filter((e) => e.msg.type === 'ovos.utterance.handle');
  const heard = handles.find((e) => textOf(e.msg)) ?? handles[0];
  const said = ev.find((e) => e.msg.type === 'ovos.utterance.speak');
  const has = (re: RegExp) => msgs.some((m) => re.test(m.type));
  const error = has(/^ovos\.intent\.handler\.error$/);
  const outcome: Outcome | null = said ? 'answered' : error ? 'error' : has(/^ovos\.intent\.unmatched$/) ? 'unmatched' : null;
  const won = msgs.find((m) => m.type === 'question:action');
  const fallback = msgs.find((m) => m.type.startsWith(FALLBACK) && m.type.endsWith('.response') && m.data?.result);
  const matched = msgs.find((m) => m.type === 'ovos.intent.matched' && !String(m.data?.intent_name ?? '').startsWith(FALLBACK));
  const meta = said?.msg.data?.meta as Data | undefined;
  const speaker = said ? String(meta?.skill || said.msg.skill_id || '') || undefined : undefined;
  // a fallback that tried and the one that spoke: the last resort answered
  const tried = new Set(msgs.filter((m) => m.type.startsWith(FALLBACK) && m.type.endsWith('.start'))
    .map((m) => m.type.slice(FALLBACK.length).replace(/\.start$/, '')));
  const by: Answerer | null = won ? { kind: 'query', skill: String(won.data?.skill_id ?? '') }
    : fallback ? { kind: 'fallback', skill: fallback.type.slice(FALLBACK.length).replace(/\.response$/, '') }
    : speaker && tried.has(speaker) ? { kind: 'fallback', skill: speaker }
    : matched ? { kind: kindOf(matched.data?.pipeline_id), skill: String(matched.data?.skill_id || speaker || '') }
    : speaker ? { kind: 'skill', skill: speaker } : null;
  // "I don't know what that means" (the fallback-unknown skill) is said, but nobody understood it
  const unknown = by?.kind === 'fallback' && /fallback[-_.]unknown/.test(by.skill || '');
  return {
    text: heard ? textOf(heard.msg) : '',
    outcome: unknown ? 'unmatched' : outcome,
    by,
    seconds: heard && said ? Math.max(0, (said.t - heard.t) / 1000) : null,
  };
}

/** Who answered, in words (act.by.<kind>). */
export const byLine = (t: Words, by: Answerer | null): string => (by ? t(`act.by.${by.kind}`, { skill: skillName(by.skill) }) : '');

const MARK: Record<Outcome, string> = { answered: '✓', unmatched: '?', error: '✗' };

/** A speech bubble with eyes in it, in the corner icons' style (listen.ts). */
const ICON = `<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M12 12 H52 Q56 12 56 16 V40 Q56 44 52 44
  H30 L19 54 V44 H12 Q8 44 8 40 V16 Q8 12 12 12 Z" fill="none" stroke="currentColor" stroke-width="4.5"
  stroke-linejoin="round"/><g fill="none" stroke-width="4" stroke-linecap="round">
  <circle cx="23" cy="28" r="5.5" stroke="#555"/><path d="M17.5 28a5.5 5.5 0 0 1 11 0" stroke="currentColor"/>
  <circle cx="41" cy="28" r="5.5" stroke="#555"/><path d="M35.5 28a5.5 5.5 0 0 1 11 0" stroke="currentColor"/></g></svg>`;

export interface HappenedChip {
  el: HTMLElement;
  /** Shows the chip (at rest: only the icon, faint). */
  start(): void;
  /** A question is done: open a few seconds with what was heard and how it went. */
  show(q: { text: string; outcome: Outcome }): void;
  /** Draws it again (another language). */
  render(): void;
}

export interface HappenedOptions {
  t: Words;
  /** The host's own element (a button); without it one is made. */
  el?: HTMLElement;
  /** The classes before the chip's state (default "gui-chip happened"); a host keeps its own look with its own. */
  base?: string;
  /** A tap: opens What happened?. */
  onOpen?: () => void;
}

export function createHappenedChip(o: HappenedOptions): HappenedChip {
  const chip = o.el ?? document.createElement('button');
  const base = o.base ?? 'gui-chip happened';
  let last: { text: string; outcome: Outcome } | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const t = o.t;

  function render(open = false): void {
    chip.innerHTML = `${ICON}<span class="happened-mark"></span><span class="happened-label"></span>`;
    chip.className = withHostClasses(chip, base, ['open', 'answered', 'unmatched', 'error'],
      `${base}${open ? ' open' : ''}${last ? ` ${last.outcome}` : ''}`);
    if (last) {
      chip.querySelector('.happened-mark')!.textContent = MARK[last.outcome] || '';
      chip.querySelector('.happened-label')!.textContent = last.text ? `“${last.text}”` : t(`happened.${last.outcome}`);
    }
    chip.setAttribute('aria-label', last
      ? `${t('act.title')}: ${last.text ? `“${last.text}”` : ''} ${t(`happened.${last.outcome}`)}`.replace(/\s+/g, ' ').trim()
      : t('act.title'));
  }

  if (o.onOpen) chip.addEventListener('click', () => o.onOpen!());
  chip.hidden = true;
  return {
    el: chip,
    start() {
      render();
      chip.hidden = false;
    },
    show(q) {
      last = q;
      render(true);
      clearTimeout(timer);
      // what didn't go well stays a little longer, so it can't be missed
      timer = setTimeout(() => render(), q.outcome === 'answered' ? 5000 : 9000);
    },
    render: () => render(),
  };
}

/** One question as it is gathered: its events, and whether its chip was shown. */
export interface Question {
  t: number;
  events: Event[];
  done: boolean;
}

/** Messages a question is told from (by their ovos.* names). */
const READS = /^(ovos\.utterance\.(handle|speak)|ovos\.intent\.(matched|unmatched|handler\.error)|question:action|ovos\.skills\.fallback\..+\.(start|response))$/;
/** Quiet that ends a question with no answer yet; and, once answered, more said to it (a timer's ring is not). */
const GAP_MS = 60000;
const MORE_MS = 15000;

/**
 * The questions, gathered from the bus as they come – where the speech is done does not matter (this device, or a
 * house over HiveMind: what was heard and what was said both come on this device's bus).
 */
export class Questions {
  readonly list: Question[] = [];
  constructor(private readonly onDone: (s: Summary) => void = () => {}, private readonly max = 20) {}

  push(type: string, data: Data = {}, t = Date.now()): void {
    const name = specName(type);
    if (!READS.test(name)) return;
    let cur = this.list[this.list.length - 1];
    // the words of a question already going (a voice that says them after it started thinking): the same question
    const words = name === 'ovos.utterance.handle' && textOf({ type: name, data });
    const wordless = cur && !cur.done && t - cur.t < GAP_MS && !cur.events.some((e) => e.msg.type === 'ovos.utterance.handle' && textOf(e.msg));
    if (name === 'ovos.utterance.handle' && !(words && wordless)) {
      cur = { t, events: [], done: false };
      this.list.push(cur);
      if (this.list.length > this.max) this.list.splice(0, this.list.length - this.max);
    }
    if (!cur || t - (cur.events[cur.events.length - 1]?.t ?? cur.t) > (cur.done ? MORE_MS : GAP_MS)) return;
    cur.events.push({ t, msg: { type: name, data } });
    if (cur.done) return;
    const s = summarize(cur.events);
    if (s.outcome) {
      cur.done = true;
      this.onDone(s);
    }
  }
}

/** The last questions, newest first, as a page: what was heard, how it went, and what was said back. */
export function happenedPage(t: Words, questions: Question[], lang?: string): HTMLElement {
  const box = document.createElement('div');
  box.className = 'gui-happened';
  const add = (parent: HTMLElement, tag: string, cls: string, text: string) => {
    const el = document.createElement(tag);
    el.className = cls;
    el.textContent = text;
    parent.append(el);
    return el;
  };
  const shown = questions.filter((q) => q.events.length).slice().reverse();
  if (!shown.length) add(box, 'p', 'gui-happened-empty', t('act.empty'));
  for (const q of shown) {
    const s = summarize(q.events);
    const turn = add(box, 'div', `gui-happened-turn ${s.outcome ?? ''}`.trim(), '');
    add(turn, 'div', 'gui-happened-time', new Date(q.t).toLocaleTimeString(lang || undefined, { hour: '2-digit', minute: '2-digit' }));
    add(turn, 'b', 'gui-happened-heard', s.text ? `“${s.text}”` : '');
    const secs = s.seconds !== null ? t('act.seconds', { s: s.seconds.toLocaleString(lang || undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) }) : '';
    const how = s.outcome && s.outcome !== 'answered' ? t(`happened.${s.outcome}`) : byLine(t, s.by) || (s.outcome ? t('happened.answered') : '');
    add(turn, 'div', 'gui-happened-by', [s.outcome ? `${MARK[s.outcome]} ${how}` : how, secs].filter(Boolean).join(' · '));
    for (const e of q.events) {
      if (e.msg.type !== 'ovos.utterance.speak') continue;
      // a line with SSML: the words, without the markup
      const line = String(e.msg.data?.utterance ?? '').replace(/<[^>]*>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
      if (line) add(turn, 'p', 'gui-happened-said', line);
    }
  }
  return box;
}
