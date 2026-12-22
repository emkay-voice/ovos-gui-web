/**
 * The panel's menu on the screen: its groups and pages, as the panel orders them (webui.pages / webui.groups),
 * pinned ones first, the advanced groups folded under one heading. A page drawn from a controlpanel.json opens on the
 * screen (openPanelPage); any other page is the host's to open (the panel itself, in a frame) – the screen knows
 * nothing of a page it can't draw.
 */
import { type PanelClient, type PanelNav, type PanelNavPage } from './client';
import { COMMON, drawPanelPage, type DrawnPage, type DrawOptions } from './draw';

export interface MenuOptions {
  lang: string;
  /** A page was chosen. */
  onOpen: (page: PanelNavPage) => void;
  /** The heading over the menu (a host's own name for it). */
  title?: string;
  /** The panel's favourites first, under their own heading (default true). False where they are shown
   * already (⚙'s tiles): every page is in its own group anyway. */
  favourites?: boolean;
  /** The whole panel, in the host's frame. When the panel says `screen.frame_pages: "one"` (webui.screen), the
   * pages a screen can't draw are left out and this is the menu's last row instead; otherwise unused. */
  wholePanel?: { label: string; image?: string; onOpen: () => void };
  /** Pages the host has a place for elsewhere: not in this menu. */
  leaveOut?: (page: PanelNavPage) => boolean;
}

/** How a host shows one of the pinned pages as a tile: its own name, picture and a line on how it is now. */
export interface TileLook {
  label?: string;
  /** A picture (an address): drawn as it is, not as the panel's one-colour icons. */
  image?: string;
  hint?: string;
  /** Not shown (the host has no use for it now). */
  hidden?: boolean;
}

export interface PinnedOptions extends MenuOptions {
  /** At most this many pinned pages (default 8); the rest are in the whole menu. */
  max?: number;
  /** The last tile, always there: the whole menu. */
  all: { label: string; image?: string; onOpen: () => void };
  /** The host's look for a pinned page's tile. */
  look?: (page: PanelNavPage) => TileLook | null | undefined;
}

/**
 * A page's icon as the panel's own menu takes it: a small SVG as a data: URL (from the page's package), or one of
 * the panel's own files (/static/…); with none or anything else, the panel's stand-in for a page.
 */
const DATA_SVG = /^data:image\/svg\+xml;base64,[A-Za-z0-9+/=]+$/;
export function iconUrl(client: PanelClient, icon: string | null | undefined): string {
  const i = String(icon ?? '');
  if (DATA_SVG.test(i)) return i;
  // a path of the panel's own (/static/nav/…, /api/skillinfo/<package>/icon …), never another site's
  const own = /^\/[\w-][\w./-]*$/.test(i) && !i.includes('..');
  const path = own ? i.replace(/^\//, '') : 'static/nav/page-plugin.svg';
  return client.url(path).replace(/"/g, '%22');
}

const MENU_WORDS: Record<string, string> = { 'nav.advanced': 'Advanced', 'nav.group.favourites': 'Favourites' };

/**
 * An address for a CSS custom property: absolute, since a relative url() in a property is read against the
 * stylesheet that uses it (ovos-gui-web.css), not the page – the panel's own icons were missing for that.
 */
const absolute = (url: string) => {
  try {
    return new URL(url, document.baseURI).href.replace(/"/g, '%22');
  } catch {
    return url;
  }
};

/** The menu, read from the panel and drawn. */
export async function drawPanelMenu(client: PanelClient, opts: MenuOptions): Promise<HTMLElement> {
  const [nav, strings] = await Promise.all([client.nav(), client.strings(opts.lang)]);
  return menuOf(client, nav, strings, opts);
}

/** The menu from a nav the host already has. */
export function menuOf(client: PanelClient, nav: PanelNav, strings: Record<string, string>, opts: MenuOptions): HTMLElement {
  const t = (key: string | undefined, fallback = '') => (key && (strings[key] ?? MENU_WORDS[key])) || fallback || key || '';
  const root = document.createElement('nav');
  root.className = 'cp-menu';
  root.lang = opts.lang; // a long word is hyphenated in its own language, not broken anywhere
  if (opts.title) {
    const h = document.createElement('h1');
    h.textContent = opts.title;
    root.append(h);
  }
  // a row each – icon, name and › on one line, all the same height; a name too long for it ends in …
  // (the whole of it is the row's title) – the panel's menu is large, and read as a list
  const tile = (p: PanelNavPage) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'cp-row';
    b.dataset.page = p.id;
    const name = t(p.key, p.label ?? p.id);
    b.title = p.from ? `${name} – ${p.from}` : name;
    const text = document.createElement('span');
    text.className = 'cp-row-text';
    text.append(nameEl(name));
    if (p.from) {
      const from = document.createElement('span');
      from.className = 'cp-from';
      from.textContent = p.from;
      text.append(from);
    }
    const go = document.createElement('span');
    go.className = 'cp-go';
    go.setAttribute('aria-hidden', 'true');
    go.textContent = '›';
    b.append(iconEl(client, p.icon), text, go);
    b.addEventListener('click', () => opts.onOpen(p));
    return b;
  };
  const groupEl = (heading: string, pages: PanelNavPage[]) => {
    const g = document.createElement('section');
    g.className = 'cp-group';
    const grid = document.createElement('div');
    grid.className = 'cp-list';
    for (const p of pages) grid.append(tile(p));
    if (heading) {
      const h = document.createElement('h2');
      h.textContent = heading;
      g.append(h);
    }
    g.append(grid);
    return g;
  };
  const byId = new Map(nav.pages.map((p) => [p.id, p]));
  const pinned = (nav.pinned ?? []).map((id) => byId.get(id)).filter((p): p is PanelNavPage => !!p);
  // the panel's favourites (webui.pages.pinned), headed as the panel heads them
  if (pinned.length && opts.favourites !== false) root.append(groupEl(t('nav.group.favourites', 'Favourites'), pinned));
  // a distribution's screen may list only the pages it draws, and one row for the panel itself (webui.screen)
  const one = nav.screen?.frame_pages === 'one' && !!opts.wholePanel;
  const listed = nav.pages.filter((p) => (!one || p.described) && !opts.leaveOut?.(p));
  let more: HTMLDetailsElement | null = null;
  for (const g of nav.groups) {
    const pages = listed.filter((p) => p.group === g.id);
    if (!pages.length) continue;
    // the panel's own everyday pages have no heading in its menu either
    const el = groupEl(g.id === 'everyday' ? '' : t(g.key ?? `nav.group.${g.id}`, g.label ?? g.id), pages);
    if (g.level === 'advanced') {
      if (!more) {
        more = document.createElement('details');
        more.className = 'cp-more';
        const s = document.createElement('summary');
        s.textContent = t('nav.advanced', 'Advanced');
        more.append(s);
      }
      more.append(el);
    } else root.append(el);
  }
  if (more) root.append(more);
  if (one) {
    const w = opts.wholePanel!;
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'cp-row cp-whole';
    b.dataset.page = '';
    b.title = w.label;
    const text = document.createElement('span');
    text.className = 'cp-row-text';
    text.append(nameEl(w.label));
    const go = document.createElement('span');
    go.className = 'cp-go';
    go.setAttribute('aria-hidden', 'true');
    go.textContent = '›';
    b.append(iconEl(client, null, w.image), text, go);
    b.addEventListener('click', () => w.onOpen());
    const g = document.createElement('section');
    g.className = 'cp-group';
    const list = document.createElement('div');
    list.className = 'cp-list';
    list.append(b);
    g.append(list);
    root.append(g);
  }
  return root;
}

function iconEl(client: PanelClient, icon: string | null | undefined, image?: string): HTMLElement {
  if (image) {
    const img = document.createElement('img');
    img.className = 'cp-img';
    img.alt = '';
    img.src = image;
    return img;
  }
  const el = document.createElement('span');
  el.className = 'cp-icon';
  const url = iconUrl(client, icon);
  el.style.setProperty('--icon', `url("${absolute(url)}")`);
  // a panel reached with a token (from another site): the icon fetched with it, as the mask can't send it
  if (client.asset && !DATA_SVG.test(url)) {
    const path = url.startsWith(client.url('')) ? url.slice(client.url('').length) : null;
    if (path) void client.asset(path).then((own) => own && el.style.setProperty('--icon', `url("${own}")`));
  }
  return el;
}

function nameEl(text: string): HTMLElement {
  const name = document.createElement('span');
  name.className = 'cp-name';
  name.textContent = text;
  return name;
}

/**
 * The pinned pages only, as one grid of tiles – a host's settings, in the order the panel keeps them
 * (webui.pages.pinned) – and last a tile for the whole menu. The host may give a tile its own name, picture and a
 * line on how it is now, or leave it out.
 */
export async function drawPinnedMenu(client: PanelClient, opts: PinnedOptions): Promise<HTMLElement> {
  const [nav, strings] = await Promise.all([client.nav(), client.strings(opts.lang)]);
  return pinnedOf(client, nav, strings, opts);
}

export function pinnedOf(client: PanelClient, nav: PanelNav, strings: Record<string, string>, opts: PinnedOptions): HTMLElement {
  const t = (key: string | undefined, fallback = '') => (key && strings[key]) || fallback || key || '';
  const root = document.createElement('nav');
  root.className = 'cp-menu cp-pinned';
  root.lang = opts.lang;
  if (opts.title) {
    const h = document.createElement('h1');
    h.textContent = opts.title;
    root.append(h);
  }
  const grid = document.createElement('div');
  grid.className = 'cp-tiles';
  const byId = new Map(nav.pages.map((p) => [p.id, p]));
  let shown = 0;
  for (const id of nav.pinned ?? []) {
    const p = byId.get(id);
    if (!p || shown >= (opts.max ?? 8)) continue;
    const look = opts.look?.(p) ?? {};
    if (look.hidden) continue;
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'cp-tile';
    b.dataset.page = p.id;
    b.append(iconEl(client, p.icon, look.image), nameEl(look.label || t(p.key, p.label ?? p.id)));
    if (look.hint) {
      const hint = document.createElement('span');
      hint.className = 'cp-from';
      hint.textContent = look.hint;
      b.append(hint);
    }
    b.addEventListener('click', () => opts.onOpen(p));
    grid.append(b);
    shown += 1;
  }
  const all = document.createElement('button');
  all.type = 'button';
  all.className = 'cp-tile cp-all';
  all.append(iconEl(client, '/static/nav/advanced.svg', opts.all.image), nameEl(opts.all.label));
  all.addEventListener('click', () => opts.all.onOpen());
  grid.append(all);
  root.append(grid);
  return root;
}

/**
 * A described page, read and drawn: false when the page is not drawn from a controlpanel.json (the host opens it its
 * own way). `onLocked`: a change needed the token.
 */
export async function openPanelPage(client: PanelClient, id: string, opts: { lang: string; onLocked?: () => void; onTap?: DrawOptions['onTap']; only?: DrawOptions['only']; canChange?: DrawOptions['canChange']; onUnlock?: DrawOptions['onUnlock']; lockedWords?: DrawOptions['lockedWords']; onOpen?: DrawOptions['onOpen'] }): Promise<DrawnPage | false> {
  let got;
  try {
    got = await client.page(id, opts.lang.split(/[-_]/)[0] || 'en');
  } catch {
    return false;
  }
  if (!got?.page?.blocks) return false;
  const common = { ...COMMON, ...(await client.strings(opts.lang)) };
  const drawn = drawPanelPage(client, got, { lang: opts.lang, common, onLocked: opts.onLocked, onTap: opts.onTap, only: opts.only, canChange: opts.canChange, onUnlock: opts.onUnlock, lockedWords: opts.lockedWords, onOpen: opts.onOpen });
  const t = (l: unknown) => (typeof l === 'string' ? (got.strings?.[l] ?? common[l] ?? got.page.en?.[l] ?? l) : l && typeof l === 'object' ? String((l as { key: string }).key) : '');
  const heading = got.page.heading ?? got.page.title;
  if (heading) {
    const h = document.createElement('h1');
    h.textContent = typeof heading === 'string' ? t(heading) : t((heading as { key: string }).key);
    drawn.el.prepend(h);
  }
  return drawn;
}
