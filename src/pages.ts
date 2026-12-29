/**
 * Pages as data (issue #4): `ovos-page/1`. A page is a small tree of building blocks – headings, text, a big number,
 * chips, a list, an image, buttons – bound to the skill's session data with `{{key}}`. It runs no code, so it may
 * come from anywhere: a skill's own `ui/web/<Page>.json`, a pack, or the session data itself (`SYSTEM_page`).
 * See docs/PAGES.md.
 */
import type { Json } from './gui1/frames';
import { h, imageSrc, page as section, type Template, type TemplateContext } from './templates';
import { markdown } from './markdown';

export const PAGE_FORMAT = 'ovos-page/1';

export interface PageNode {
  type: string;
  /** Shown only when this binds to something that is not empty, false, 0 or "None". */
  if?: string;
  [key: string]: unknown;
}

export interface PageDef {
  format: string;
  /** How the page sits: 'center' (default) or 'top'. */
  align?: 'center' | 'top';
  children: PageNode[];
}

type Scope = Json[];

/** The value at a dotted path, from the innermost scope out: `{{title}}`, `{{forecast.all}}`, `{{.time}}` (the item itself). */
function lookup(path: string, scope: Scope): unknown {
  const p = path.trim();
  if (p === '.') return scope[0];
  const parts = p.replace(/^\./, '').split('.');
  for (const s of scope) {
    let v: unknown = s;
    for (const k of parts) v = v !== null && typeof v === 'object' ? (v as Json)[k] : undefined;
    if (v !== undefined) return v;
    if (p.startsWith('.')) return undefined;
  }
  return undefined;
}

const WHOLE = /^\s*\{\{([^}]+)\}\}\s*$/;

/** A string with its `{{bindings}}` filled in; a binding that is the whole string keeps the value's own type. */
export function bind(v: unknown, scope: Scope): unknown {
  if (typeof v !== 'string') return v;
  const whole = WHOLE.exec(v);
  if (whole) return lookup(whole[1], scope);
  return v.replace(/\{\{([^}]+)\}\}/g, (_, k) => {
    const x = lookup(k, scope);
    return x === undefined || x === null || x === 'None' ? '' : typeof x === 'object' ? JSON.stringify(x) : String(x);
  });
}

const str = (v: unknown, scope: Scope) => {
  const x = bind(v, scope);
  return x === undefined || x === null || x === 'None' ? '' : String(x);
};
const truthy = (v: unknown) => !(v === undefined || v === null || v === '' || v === false || v === 0 || v === 'None' || (Array.isArray(v) && !v.length));

type Block = (n: PageNode, scope: Scope, ctx: TemplateContext) => Node | null;

const children = (n: PageNode, scope: Scope, ctx: TemplateContext) => (Array.isArray(n.children) ? (n.children as PageNode[]).map((c) => node(c, scope, ctx)) : []);


/** A meter: a half ring filled from `min` to `max` by `value`, the reading (`title`) in it, the name (`label`)
 * and a line under it (`subtitle`). For a list with style "gauges": a temperature, a car's charge. */
function gauge(item: Json, scope: Json[]): Node {
  const num = (v: unknown, d: number) => { const x = Number(bind(v as never, scope)); return Number.isFinite(x) ? x : d; };
  const min = num(item.min, 0), max = num(item.max, 100);
  const v = Math.min(max, Math.max(min, num(item.value, min)));
  const part = max > min ? (v - min) / (max - min) : 0;
  const r = 40, len = Math.PI * r;
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 100 56');
  svg.setAttribute('aria-hidden', 'true');
  for (const [cls, dash] of [['track', len], ['fill', len * part]] as const) {
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', `M 10 50 A ${r} ${r} 0 0 1 90 50`);
    path.setAttribute('class', cls);
    path.setAttribute('stroke-dasharray', `${dash} ${len}`);
    svg.append(path);
  }
  return h('div', { class: 'gauge' }, svg,
    h('strong', {}, str(item.title, scope)),
    item.label !== undefined && h('span', { class: 'label' }, str(item.label, scope)),
    item.subtitle !== undefined && h('span', { class: 'muted' }, str(item.subtitle, scope)));
}

const BLOCKS: Record<string, Block> = {
  heading: (n, s) => h('h1', {}, str(n.text, s)),
  text: (n, s) => h('p', { class: `body${n.muted ? ' muted' : ''}${n.size === 'large' ? ' large' : ''}` }, str(n.text, s)),
  /** Markdown, bound first: `{"type": "markdown", "text": "# {{title}}\n\n- …"}` (markdown.ts – never read as HTML). */
  markdown: (n, s, ctx) => markdown(str(n.text, s), ctx),
  big: (n, s) => h('span', { class: 'big' }, str(n.text, s)),
  image: (n, s, ctx) => {
    const src = imageSrc(bind(n.src, s), ctx, 'src');
    return src ? h('img', { src, alt: str(n.alt ?? '', s), style: `object-fit:${n.fit === 'cover' ? 'cover' : 'contain'}` }) : null;
  },
  row: (n, s, ctx) => h('div', { class: 'p-row' }, ...children(n, s, ctx)),
  column: (n, s, ctx) => h('div', { class: 'p-column' }, ...children(n, s, ctx)),
  chips: (n, s) => {
    const items = Array.isArray(n.items) ? (n.items as Json[]) : [];
    return h('ul', { class: 'chips' }, ...items.map((c) => h('li', {}, h('strong', {}, str(c.value, s)), h('span', {}, str(c.label, s)))));
  },
  /** One `item` per element of `each` (a binding to a list); inside it `{{.key}}` is the element's own. */
  list: (n, s, ctx) => {
    const each = bind(n.each, s);
    const items = Array.isArray(each) ? each : [];
    const item = (n.item ?? {}) as Json;
    const cls = n.style === 'tiles' ? 'forecast' : n.style === 'grid' ? 'p-grid' : n.style === 'gauges' ? 'p-gauges'
      : n.style === 'tabs' ? 'p-tabs' : 'p-list';
    // a grid is three across, or what the page says: a number, or [upright, lying down]
    const columns = (n.style === 'grid' ? [n.columns].flat() : []).map(Number).filter((c) => Number.isInteger(c) && c >= 2 && c <= 8);
    const across = columns.length ? `--across:${columns[0]};--across-wide:${columns[1] ?? columns[0]}` : '';
    return h(
      'ul',
      { class: n.dim === false ? `${cls} bright` : cls, ...(across ? { style: across } : {}) },
      ...items.map((x) => {
        const scope = [x as Json, ...s];
        const img = item.image !== undefined ? imageSrc(bind(item.image, scope), ctx, 'image') : undefined;
        // an item with an `event` is tapped like a button; `on` lights it (an instrument that plays, a chosen one)
        const on = item.on !== undefined && truthy(bind(item.on, scope));
        const attrs: Record<string, string | ((e: Event) => void)> = on ? { class: 'on' } : {};
        if (item.event !== undefined) {
          const data = (item.data ?? {}) as Json;
          const bound = Object.fromEntries(Object.entries(data).map(([k, v]) => [k, bind(v, scope)])) as Json;
          const send = () => ctx.send(String(item.event), bound);
          Object.assign(attrs, { role: 'button', tabindex: '0', class: `tap${on ? ' on' : ''}`, onclick: send,
            onkeydown: (e: Event) => {
              const k = (e as KeyboardEvent).key;
              if (k === 'Enter' || k === ' ') { e.preventDefault(); send(); }
            } });
          if (item.on !== undefined) attrs['aria-pressed'] = String(on);
        }
        if (n.style === 'gauges') return h('li', attrs, gauge(item, scope));
        return h(
          'li',
          attrs,
          img && h('img', { src: img, alt: '' }),
          item.label !== undefined && h('span', { class: 'label' }, str(item.label, scope)),
          h('strong', {}, str(item.title, scope)),
          item.subtitle !== undefined && h('span', { class: 'muted' }, str(item.subtitle, scope)),
        );
      }),
    );
  },
  /** Sends `event` (with `data`, bound) back to the skill, as a page's own buttons do. */
  button: (n, s, ctx) => {
    const data = (n.data ?? {}) as Json;
    const bound = Object.fromEntries(Object.entries(data).map(([k, v]) => [k, bind(v, s)])) as Json;
    return h('button', { onclick: () => ctx.send(String(n.event ?? 'button'), bound) }, str(n.label, s));
  },
  buttons: (n, s, ctx) => h('div', { class: 'answers' }, ...children(n, s, ctx)),
  spacer: () => h('div', { class: 'p-spacer' }),
};

function node(n: PageNode, scope: Scope, ctx: TemplateContext): Node | string {
  if (!n || typeof n !== 'object') return '';
  if (n.if !== undefined && !truthy(bind(n.if, scope))) return '';
  const make = BLOCKS[n.type];
  if (!make) {
    ctx.fault(`a page block of type ${String(n.type)} is not known; left out`);
    return '';
  }
  return make(n, scope, ctx) ?? '';
}

/** Checks a page; throws with the reason when it cannot be shown. */
export function checkPage(def: unknown): PageDef {
  const d = def as PageDef;
  if (!d || d.format !== PAGE_FORMAT) throw new Error(`a page must say format ${PAGE_FORMAT}`);
  if (!Array.isArray(d.children)) throw new Error('a page needs children');
  return d;
}

/** The page drawn from its data. */
export function renderPage(def: PageDef, data: Json, ctx: TemplateContext): HTMLElement {
  const el = section(`p ${def.align === 'top' ? 'p-top' : 'p-center'}`, ...def.children.map((c) => node(c, [data], ctx)));
  return el;
}

/** A page definition as a template, for the registry of skill pages. */
export const pageTemplate = (def: PageDef): Template => (data, ctx) => renderPage(def, data, ctx);

/**
 * A pageSource that fetches pages over http(s): `base` with {skill} and {page} in it, say an OVOS device's GUI file
 * server, "http://mycroft.local:8000/{skill}/ui/web/{page}.json". A 404 means the skill brings no page.
 */
export function pagesOverHttp(base: string): (skill: string, page: string) => Promise<unknown | null> {
  return async (skill, page) => {
    const url = base.replace('{skill}', encodeURIComponent(skill)).replace('{page}', encodeURIComponent(page));
    if (!/^https?:/.test(new URL(url, location.href).protocol)) throw new Error('pages come over http(s)');
    const res = await fetch(url);
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`${url} answered ${res.status}`);
    return res.json();
  };
}
