/**
 * The gui-1.md 3.4 templates as plain HTML. A template turns the namespace's data into an element; a template this
 * client does not know returns null, and the client declines it as a no-op (gui-1.md 6.5): the face stays.
 * Keys follow the catalogue; a missing or mistyped key is reported through `ctx.fault` and the page shows what it has.
 * Images must be http(s) URLs or `data:image/` URIs over GUI-1 (amendment G).
 */
import type { Json } from './gui1/frames';
import { siteWithoutCookies } from './embedder';
import { SKILL_PAGES } from './skills';
import { checkPage, renderPage } from './pages';
import { markdown } from './markdown';

export interface TemplateContext {
  /** Sends a page event as a GUI-1 `interaction` frame in this namespace. */
  send: (event: string, data?: Json) => void;
  fault: (message: string) => void;
}

export type Template = (data: Json, ctx: TemplateContext) => HTMLElement;

type Child = Node | string | null | undefined | false;

export function h(tag: string, attrs: Record<string, string | boolean | ((e: Event) => void)> = {}, ...children: Child[]): HTMLElement {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (v === true) el.setAttribute(k, '');
    else if (v !== false) el.setAttribute(k, v);
  }
  for (const c of children) if (c) el.append(c);
  return el;
}

const text = (data: Json, key: string, ctx: TemplateContext, required = false): string | undefined => {
  const v = data[key];
  if (v === undefined || v === null) {
    if (required) ctx.fault(`${key} is missing`);
    return undefined;
  }
  if (typeof v === 'string') return v;
  if (typeof v === 'number' || typeof v === 'boolean') {
    ctx.fault(`${key} should be a string`);
    return String(v);
  }
  ctx.fault(`${key} should be a string`);
  return undefined;
};

/** An image source GUI-1 allows, or undefined (reported) for anything else. */
export function imageSrc(v: unknown, ctx: TemplateContext, key = 'image'): string | undefined {
  if (v === undefined || v === null || v === '') return undefined;
  if (typeof v === 'string' && (/^https?:\/\//.test(v) || v.startsWith('data:image/'))) return v;
  ctx.fault(`${key} must be an http(s) URL or a data:image/ URI`);
  return undefined;
}

const list = (data: Json, key: string, ctx: TemplateContext): Json[] => {
  const v = data[key];
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v)) {
    ctx.fault(`${key} should be a list`);
    return [];
  }
  return v.filter((x): x is Json => x !== null && typeof x === 'object');
};

const title = (data: Json, ctx: TemplateContext) => {
  const t = text(data, 'title', ctx);
  return t ? h('h1', {}, t) : null;
};

/**
 * The map's tiles: an address with {z}, {x} and {y} (OpenStreetMap's by default), and the line that credits them.
 * A host sets its own with setMapTiles, or null for no map (the place's name and coordinates only).
 */
export const MAP: { tiles: string | null; credit: string } = {
  tiles: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
  credit: '© OpenStreetMap contributors',
};
export function setMapTiles(tiles: string | null, credit = MAP.credit): void {
  MAP.tiles = tiles;
  MAP.credit = credit;
}

/** Web Mercator: the place in pixels of the whole world at zoom z (256-pixel tiles). */
export function worldPixel(lat: number, lon: number, z: number): [number, number] {
  const n = 256 * 2 ** z;
  const s = Math.sin((Math.max(-85.0511, Math.min(85.0511, lat)) * Math.PI) / 180);
  return [((lon + 180) / 360) * n, (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n];
}

/** A slippy map around the place: tiles laid out from the middle, the pin there, + and − to zoom. */
function mapView(lat: number, lon: number, zoom0: number): HTMLElement {
  let zoom = Math.max(2, Math.min(18, Math.round(zoom0)));
  const tiles = h('div', { class: 'tiles', 'aria-hidden': 'true' });
  const draw = () => {
    const [px, py] = worldPixel(lat, lon, zoom);
    const tx = Math.floor(px / 256),
      ty = Math.floor(py / 256),
      n = 2 ** zoom;
    const imgs: HTMLElement[] = [];
    for (let dy = -3; dy <= 3; dy++)
      for (let dx = -4; dx <= 4; dx++) {
        const x = (((tx + dx) % n) + n) % n,
          y = ty + dy;
        if (y < 0 || y >= n) continue;
        const img = h('img', { src: MAP.tiles!.replace('{z}', String(zoom)).replace('{x}', String(x)).replace('{y}', String(y)), alt: '', draggable: 'false', loading: 'lazy' });
        img.style.left = `${(tx + dx) * 256 - px}px`;
        img.style.top = `${y * 256 - py}px`;
        img.addEventListener('error', () => img.remove(), { once: true });
        imgs.push(img);
      }
    tiles.replaceChildren(...imgs);
  };
  draw();
  const step = (by: number) => () => {
    zoom = Math.max(2, Math.min(18, zoom + by));
    draw();
  };
  return h(
    'div',
    { class: 'map-view', 'data-noswipe': '' },
    tiles,
    h('div', { class: 'pin', 'aria-hidden': 'true' }),
    h('div', { class: 'zoom' }, h('button', { 'aria-label': 'Zoom in', onclick: step(1) }, '+'), h('button', { 'aria-label': 'Zoom out', onclick: step(-1) }, '−')),
    h('small', { class: 'credit' }, MAP.credit),
  );
}

/** A question on the screen in the face's speech bubble, as what it says is (a short one written big), the answers in it. */
const asked = (question: string, answers: HTMLElement) =>
  h('div', { class: 'bubble ask' }, question && h('h1', { class: question.length <= 70 ? 'q short' : 'q' }, question), answers);

/** The words in an SVG picture given as a data: address (its <text>s, in order), or ''. */
export function svgWords(src: string): string {
  const m = /^data:image\/svg\+xml(;base64)?,(.*)$/s.exec(src);
  if (!m) return '';
  let svg: string;
  try {
    svg = m[1] ? new TextDecoder().decode(Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0))) : decodeURIComponent(m[2]);
  } catch {
    return '';
  }
  const words = [...svg.matchAll(/<text\b[^>]*>([\s\S]*?)<\/text>/g)].map((t) => t[1].replace(/<[^>]*>/g, ''));
  const tmp = document.createElement('textarea');
  tmp.innerHTML = words.join(' ').slice(0, 20000);
  return tmp.value;
}

export const page = (kind: string, ...children: Child[]) => h('section', { class: `page ${kind}` }, ...children);

const formatClock = (d: Date) => d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

/** Repaints `el` once a second while it is in the document. */
export function everySecond(el: HTMLElement, paint: () => void): HTMLElement {
  paint();
  const timer = setInterval(() => (el.isConnected ? paint() : clearInterval(timer)), 1000);
  return el;
}

function remaining(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, '0')}`;
}

export const TEMPLATES: Record<string, Template> = {
  SYSTEM_loading: (d, ctx) => page('loading', h('div', { class: 'spinner', 'aria-hidden': 'true' }), h('p', {}, text(d, 'label', ctx) ?? 'Loading…')),

  SYSTEM_status: (d, ctx) => {
    const ok = d.success !== false && d.status !== false;
    return page('status', h('div', { class: `mark ${ok ? 'ok' : 'bad'}`, 'aria-hidden': 'true' }, ok ? '✓' : '✕'), h('p', {}, text(d, 'label', ctx) ?? ''));
  },

  SYSTEM_error: (d, ctx) =>
    page('error', h('div', { class: 'mark bad', 'aria-hidden': 'true' }, '!'), h('h1', {}, text(d, 'label', ctx, true) ?? 'Something went wrong'), text(d, 'detail', ctx) && h('p', {}, text(d, 'detail', ctx)!)),

  /** `"format": "markdown"`: headings, lists, tables … drawn safely (markdown.ts); any other format is plain text. */
  SYSTEM_text: (d, ctx) => {
    const body = text(d, 'text', ctx, true) ?? '';
    const md = d.format === 'markdown';
    return page(md ? 'text markdown' : 'text', title(d, ctx), md ? markdown(body, ctx) : h('p', { class: 'body' }, body));
  },

  SYSTEM_image: (d, ctx) => {
    const src = imageSrc(d.image, ctx);
    if (!src && d.image === undefined) ctx.fault('image is missing');
    const fill = text(d, 'fill', ctx) ?? 'PreserveAspectFit';
    const fit = /Crop/.test(fill) ? 'cover' : fill === 'Stretch' ? 'fill' : 'contain';
    const bg = text(d, 'background_color', ctx);
    // `"frame": true`: the picture in a frame, not the whole page – room left for the face's speech bubble, which
    // then shows what is said while the page is up (a brick, a product: the picture and the words at once)
    const framed = d.frame === true;
    const img = src ? h('img', { src, alt: text(d, 'caption', ctx) ?? '', style: `object-fit:${fit}` }) : h('p', { class: 'muted' }, 'Image unavailable');
    const el = page(
      framed ? 'image framed' : 'image',
      title(d, ctx),
      framed && src ? h('div', { class: 'frame' }, img) : img,
      text(d, 'caption', ctx) && h('p', { class: 'caption' }, text(d, 'caption', ctx)!),
    );
    if (framed) el.dataset.bubbles = '';
    // the colour fills the page, as SYSTEM_ImageFrame's does – not a box round the picture (a teacher's board)
    // framed, the colour is the picture's own, behind it in the frame – the page stays the screen's
    if (bg && /^(#[0-9a-f]{3,8}|[a-z]+|rgba?\([^;{}]*\))$/i.test(bg.trim())) ((framed && el.querySelector<HTMLElement>('.frame')) || el).style.background = bg.trim();
    // what a picture made of words says (an SVG board), for a question asked over it: not shown twice
    if (src) el.dataset.says = svgWords(src);
    return el;
  },

  SYSTEM_list: (d, ctx) =>
    page(
      'list',
      title(d, ctx),
      h(
        'ul',
        {},
        ...list(d, 'items', ctx).map((item) => {
          const src = imageSrc(item.image, ctx);
          const t = text(item, 'title', ctx, true);
          const sub = text(item, 'subtitle', ctx);
          return h('li', {}, src && h('img', { src, alt: '' }), h('div', {}, h('strong', {}, t ?? sub ?? ''), t && sub && h('span', {}, sub)));
        }),
      ),
    ),

  SYSTEM_grid: (d, ctx) =>
    page(
      'grid',
      title(d, ctx),
      h(
        'div',
        { class: 'tiles' },
        ...list(d, 'items', ctx).map((item) => {
          const src = imageSrc(item.image, ctx);
          if (!src) ctx.fault('a grid item has no usable image');
          return h('figure', {}, src ? h('img', { src, alt: '' }) : h('div', { class: 'plain' }), text(item, 'title', ctx) && h('figcaption', {}, text(item, 'title', ctx)!));
        }),
      ),
    ),

  SYSTEM_table: (d, ctx) => {
    const columns = Array.isArray(d.columns) ? d.columns.map(String) : (ctx.fault('columns is missing'), []);
    const rows = Array.isArray(d.rows) ? (d.rows as unknown[][]) : (ctx.fault('rows is missing'), []);
    const fit = (r: unknown[]) => (columns.length ? Array.from({ length: columns.length }, (_, i) => r[i] ?? '') : r);
    return page(
      'table',
      title(d, ctx),
      h(
        'div',
        { class: 'scroll' },
        h(
          'table',
          {},
          columns.length ? h('thead', {}, h('tr', {}, ...columns.map((c) => h('th', { scope: 'col' }, c)))) : null,
          h('tbody', {}, ...(rows.length ? rows.map((r) => h('tr', {}, ...fit(Array.isArray(r) ? r : [r]).map((c) => h('td', {}, String(c))))) : [h('tr', {}, h('td', {}, 'No rows'))])),
        ),
      ),
    );
  },

  // Raw passthrough (gui-1.md 3.6, discouraged): sandboxed, no scripts reach this page. It may play sound without a tap
  // of its own (the screen has had one) and use the browser's own translator (ovos-skill-archive-tv's subtitles).
  SYSTEM_html: (d, ctx) => page('frame', h('iframe', { sandbox: 'allow-scripts', allow: 'autoplay; fullscreen; translator; language-detector', srcdoc: text(d, 'html', ctx, true) ?? '', title: 'Skill page' })),
  // A web site may play too (a TV station's own player). An isolated page (Emkay in a browser) can only show a site that
  // asks for nothing special without its cookies; elsewhere the site keeps them (a Home Assistant one is logged in to).
  SYSTEM_url: (d, ctx) => {
    const url = text(d, 'url', ctx, true) ?? '';
    return page('frame site', /^https?:\/\//.test(url) ? h('iframe', { sandbox: 'allow-scripts allow-same-origin', allow: 'autoplay; fullscreen; encrypted-media', credentialless: siteWithoutCookies(), src: url, title: 'Web page' }) : h('p', { class: 'muted' }, 'Page unavailable'));
  },

  SYSTEM_clock: () => {
    const time = h('time', { class: 'big' });
    return page('clock', everySecond(time, () => (time.textContent = formatClock(new Date()))));
  },

  SYSTEM_timer: (d, ctx) => {
    const end = typeof d.end_time === 'number' ? d.end_time : (ctx.fault('end_time is missing'), NaN);
    const up = d.count_up === true;
    const left = h('time', { class: 'big' });
    return page(
      'timer',
      text(d, 'label', ctx) && h('h1', {}, text(d, 'label', ctx)!),
      everySecond(left, () => {
        if (Number.isNaN(end)) return void (left.textContent = '--:--');
        const s = end - Date.now() / 1000;
        left.textContent = up ? remaining(Math.max(0, -s)) : s > 0 ? remaining(s) : `Time's up +${remaining(-s)}`;
      }),
    );
  },

  SYSTEM_weather: (d, ctx) => {
    const temp = d.current_temp;
    if (temp === undefined) ctx.fault('current_temp is missing');
    const icon = imageSrc(d.icon, ctx, 'icon');
    const forecast = list(d, 'forecast', ctx).slice(0, 3);
    return page(
      'weather',
      text(d, 'location', ctx) && h('h1', {}, text(d, 'location', ctx)!),
      h('div', { class: 'now' }, icon && h('img', { src: icon, alt: '' }), h('span', { class: 'big' }, temp === undefined ? '' : `${temp}°`)),
      h('p', {}, text(d, 'condition', ctx, true) ?? ''),
      (d.min_temp !== undefined || d.max_temp !== undefined) && h('p', { class: 'muted' }, `${d.min_temp ?? '–'}° / ${d.max_temp ?? '–'}°`),
      forecast.length > 0 && h('ul', { class: 'forecast' }, ...forecast.map((f) => h('li', {}, h('strong', {}, typeof f.time === 'number' ? new Date(f.time * 1000).toLocaleDateString([], { weekday: 'short' }) : ''), `${f.min_temp ?? ''}°–${f.max_temp ?? ''}°`))),
    );
  },

  SYSTEM_audio_player: (d, ctx) => {
    const src = imageSrc(d.image, ctx);
    const playing = d.playing === true;
    const sub = [text(d, 'artist', ctx), text(d, 'album', ctx)].filter(Boolean).join(' · ');
    const button = h('button', { class: 'round', 'aria-label': playing ? 'Pause' : 'Play', onclick: () => ctx.send(playing ? 'ovos.common_play.pause' : 'ovos.common_play.resume') }, playing ? '❚❚' : '▶');
    return page('player', src ? h('img', { src, alt: '' }) : h('div', { class: 'cover' }), h('h1', {}, text(d, 'title', ctx, true) ?? ''), sub && h('p', {}, sub), button);
  },

  SYSTEM_video_player: (d, ctx) => page('player', h('div', { class: 'cover' }, '▶'), h('h1', {}, text(d, 'title', ctx) ?? String(d.uri ?? '').split('/').pop() ?? ''), h('p', { class: 'muted' }, 'Video is not shown on this display.')),

  SYSTEM_media_player: (d, ctx) => TEMPLATES.SYSTEM_audio_player({ title: d.media_title, artist: d.media_artist, album: d.media_album, image: d.media_image, playing: d.media_playback_state === 'playing' || d.media_playback_state === 1 }, ctx),

  SYSTEM_map: (d, ctx) => {
    const lat = Number(d.latitude),
      lon = Number(d.longitude);
    const ok = Math.abs(lat) <= 90 && Math.abs(lon) <= 180;
    if (!ok) ctx.fault('latitude or longitude out of range');
    const label = text(d, 'label', ctx) ?? '';
    const where = h('p', { class: 'muted' }, ok ? `${lat.toFixed(4)}, ${lon.toFixed(4)}` : 'Location unavailable');
    if (!ok || !MAP.tiles) return page('map', h('div', { class: 'mark', 'aria-hidden': 'true' }, '⌖'), h('h1', {}, label), where);
    return page('map', mapView(lat, lon, Number(d.zoom) || 13), h('div', { class: 'map-text' }, h('h1', {}, label), where));
  },

  // Interactive companions (amendment A, drafted): replies go back as `interaction` frames.
  SYSTEM_confirm: (d, ctx) =>
    page(
      'confirm',
      asked(
        text(d, 'question', ctx, true) ?? '',
        h(
          'div',
          { class: 'answers' },
          h('button', { onclick: () => ctx.send('confirm', { answer: true }) }, text(d, 'yes_label', ctx) ?? 'Yes'),
          h('button', { onclick: () => ctx.send('confirm', { answer: false }) }, text(d, 'no_label', ctx) ?? 'No'),
        ),
      ),
    ),

  SYSTEM_select: (d, ctx) => (list(d, 'items', ctx).some((item) => imageSrc(item.image, { send: () => {}, fault: () => {} })) ? pictures(d, ctx) : choices(d, ctx)),

  SYSTEM_input: (d, ctx) => {
    const field = h('input', { type: d.secret === true ? 'password' : 'text', id: 'answer', placeholder: text(d, 'placeholder', ctx) ?? '', autocomplete: 'off' }) as HTMLInputElement;
    const form = h(
      'form',
      { onsubmit: (e: Event) => (e.preventDefault(), ctx.send('input', { text: field.value })) },
      h('label', { for: 'answer' }, text(d, 'prompt', ctx, true) ?? ''),
      field,
      h('button', { type: 'submit' }, 'Send'),
    );
    return page('input', form);
  },
};

/** The items of a SYSTEM_select that can be shown: a label and a string or number value. */
const selectItems = (d: Json, ctx: TemplateContext) =>
  list(d, 'items', ctx).filter((item) => {
    const ok = typeof item.label === 'string' && (typeof item.value === 'string' || typeof item.value === 'number');
    if (!ok) ctx.fault('a select item needs a label and a string or number value');
    return ok;
  });

/** SYSTEM_select with pictures: the choices as pictures in frames, the question in the face's own speech bubble. */
function pictures(d: Json, ctx: TemplateContext): HTMLElement {
  const el = page(
    'select pictures',
    h(
      'div',
      { class: 'cards' },
      ...selectItems(d, ctx).map((item) => {
        const src = imageSrc(item.image, ctx);
        return h(
          'button',
          { class: 'card', onclick: () => ctx.send('select', { value: item.value as string }) },
          h('span', { class: 'frame' }, src ? h('img', { src, alt: '' }) : h('span', { class: 'plain' })),
          h('span', { class: 'label' }, String(item.label)),
        );
      }),
    ),
  );
  el.dataset.bubbles = '';
  el.dataset.ask = text(d, 'prompt', ctx, true) ?? '';
  return el;
}

/** SYSTEM_select with words only: the question and its answers as buttons in the face's speech bubble. */
const choices = (d: Json, ctx: TemplateContext) =>
    page(
      'select',
      asked(
        text(d, 'prompt', ctx, true) ?? '',
        h(
          'div',
          { class: 'answers column' },
          ...selectItems(d, ctx).map((item) => {
            const src = imageSrc(item.image, ctx);
            return h('button', { onclick: () => ctx.send('select', { value: item.value as string }) }, src && h('img', { src, alt: '' }), String(item.label));
          }),
        ),
      ),
    );

/** Templates where the face itself is the page: shown full size, not as the badge. */
export const FACE_TEMPLATES = new Set(['SYSTEM_face']);

TEMPLATES.SYSTEM_animated_image = TEMPLATES.SYSTEM_image;

/** A page carried in the data itself (docs/PAGES.md): `page` is an ovos-page/1 tree, the rest of the data its values. */
TEMPLATES.SYSTEM_page = (d, ctx) => {
  try {
    return renderPage(checkPage(d.page), d, ctx);
  } catch (e) {
    ctx.fault(`page: ${(e as Error).message}`);
    return page('text', h('p', { class: 'muted' }, ''));
  }
};

/**
 * The page for a skill's page: the skill's own page when this client draws one (skills.ts), else the GUI-1 template
 * the name stands for, else the nearest page that shows its data (an image, or a title and text), else null.
 */
export function render(template: string, data: Json, ctx: TemplateContext, skillId = ''): HTMLElement | null {
  const own = SKILL_PAGES[`${skillId}/${template}`];
  if (own) return own(data, ctx);
  const make = TEMPLATES[template];
  if (make) return make(data, ctx);
  return template.startsWith('SYSTEM_') ? null : degraded(data);
}

/** A page this client has no drawing for still shows what it can read: an image, or a title and a text. */
export function degraded(data: Json): HTMLElement | null {
  const quiet: TemplateContext = { send: () => {}, fault: () => {} };
  const str = (k: string) => (typeof data[k] === 'string' && (data[k] as string).trim() ? (data[k] as string) : undefined);
  if (typeof data.image === 'string' && imageSrc(data.image, quiet)) return TEMPLATES.SYSTEM_image(data, quiet);
  const t = str('title') ?? str('header') ?? str('heading');
  const body = str('text') ?? str('body') ?? str('description') ?? str('caption') ?? str('label');
  if (!t && !body) return null;
  return page('text', t && h('h1', {}, t), body && h('p', { class: 'body' }, body));
}
