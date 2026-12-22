/**
 * The settings shell (#8): ⚙ and the control panel's pages on the screen, for any host – the same for Emkay and for
 * everyone else who uses ovos-gui-web; a host only configures it.
 *
 *   ⚙ (open)        the pinned pages (webui.pages.pinned) as tiles, and last "All settings"
 *   All settings    the panel's whole menu (menu), a row per page
 *   a page          drawn on the screen (show, page); one the screen can't draw goes to the host (openFrame)
 *
 * ‹ goes one step back – from a page of the whole menu to the menu, from the menu or a ⚙ tile's page to ⚙ – and the
 * new page takes the old one's place, so the face stays at the side. What the browser only allows in a tap (full
 * screen, installing as an app) is done in the tap. A host gives its lock (may changes be made, unlock, the words),
 * its own look for a tile, tiles and pages of its own; with none, the panel's answers say what is locked.
 */
import { type PanelClient, type PanelNavPage, type PanelBlock } from './client';
import { labelKey, type DrawOptions, type DrawnPage } from './draw';
import { drawPanelMenu, drawPinnedMenu, openPanelPage, type TileLook } from './menu';
import type { PageHost } from './pagehost';
import { mountCorners, type CornerItem, type MountCornersOptions } from '../corners';

/** The shell's words; a host gives its own (in its language). */
export interface SettingsWords {
  settings: string;
  all: string;
  close: string;
  back: string;
  /** The Setup guide's title (Settings.guide). */
  setup: string;
  /** The whole panel in the host's frame: the menu's last row when the panel says webui.screen.frame_pages "one". */
  panel: string;
}
const WORDS: SettingsWords = {
  settings: 'Settings', all: 'All settings', close: 'Close', back: 'Back', setup: 'Setup', panel: 'Control panel',
};

/** A part of the screen's page: a panel page, or some of its blocks. */
export interface PagePart {
  id: string;
  only?: (block: PanelBlock, index: number) => boolean;
}

export interface SettingsLock {
  /** Changes can be made now (the access token is there). */
  canChange?: () => boolean;
  /** The bar's button: unlock, or set a code. True when changes can be made after it. */
  unlock?: () => Promise<boolean> | boolean;
  /** Asked before what can't be drawn locked (the whole menu, a page in the host's frame): true to go on. */
  allow?: () => Promise<boolean>;
  /** The bar's words, when the host has its own ("Set a code first"). */
  words?: () => { text?: string; button?: string };
  /** Resolves once the lock knows how it stands. */
  ready?: () => Promise<unknown>;
  /** Locked now: nothing of the panel can be read. With `tryCode`, a page asks for the code itself, in the
   * pages' own look, before the panel is read – in place of `allow`. */
  locked?: () => boolean;
  /** The code typed on that page: true when it was right (and the settings are open now); `keep`, the tick. */
  tryCode?: (code: string, keep: boolean) => Promise<boolean>;
  /** That page's words, in the host's language. */
  codeWords?: () => Partial<CodeWords>;
  /** No code yet: set the first one (the access token); true when it was taken. Settings.newCode asks for it. */
  setCode?: (code: string, keep: boolean) => Promise<boolean | string>;
  /** Called when the lock changes. */
  onChange?: (fn: () => void) => void;
}

/** The words of the page that asks for the code. */
export interface CodeWords {
  title: string;
  hint: string;
  unlock: string;
  wrong: string;
  keep: string;
  keepHint: string;
  /** Setting the first code (Settings.newCode). */
  newTitle: string;
  newHint: string;
  repeat: string;
  differ: string;
  set: string;
}
const CODE_WORDS: CodeWords = {
  title: 'The settings are locked', hint: 'Type the code to open them.', unlock: 'Unlock', wrong: "That isn't the code.",
  keep: 'Keep the settings unlocked', keepHint: 'On this device. Without it they lock again after a while.',
  newTitle: 'Set a code', newHint: 'The code locks the settings. Choose one you remember: it is not shown again.',
  repeat: 'The same code again', differ: 'The two are not the same.', set: 'Set the code',
};

/** A ⚙ tile the host opens its own way, or shows in its own look. */
export interface SettingsTile extends TileLook {
  /** Opens it the host's way, in place of ⚙; without it, the page is drawn from the panel. */
  open?: () => void;
}

export interface SettingsOptions {
  panel: PanelClient;
  lang: () => string;
  words?: Partial<SettingsWords> | (() => Partial<SettingsWords>);
  lock?: SettingsLock;
  /** At most this many pinned pages on ⚙ (default 8). */
  max?: number;
  /** The look of a pinned page's tile, and how the host opens it; null for the panel's. */
  tile?: (page: PanelNavPage) => SettingsTile | null | undefined;
  /** ⚙'s last tile, the whole menu: the host's picture for it. */
  allImage?: string;
  /** The whole panel's row (webui.screen.frame_pages "one"): the host's picture for it; default allImage. */
  panelImage?: string;
  /** Pages left out of the whole menu: the host has them under a tile of its own. The panel itself (its last row,
   * frame_pages "one") still has them all. */
  leaveOut?: (page: PanelNavPage) => boolean;
  /** Tiles of the host's own after the pinned ones (a developers' corner when it is on). */
  extraTiles?: () => { label: string; image?: string; open: () => void }[];
  /**
   * What can be changed even while the settings are locked (the screen, the sound, where it listens): tiles under
   * the code on ⚙, so a locked ⚙ is never empty. ⚙ asks for the code first, as the panel's menu and pages do – the
   * panel can't be read while it is locked.
   */
  openTiles?: () => { label: string; image?: string; open: () => void }[];
  /** Elements of the host's own above and below ⚙'s tiles (a lock bar, a storage line); `closed` when ⚙ closes. */
  around?: () => { top?: HTMLElement[]; bottom?: HTMLElement[]; closed?: () => void };
  /** Called before ⚙ is drawn: the host brings its tiles' looks up to date. */
  beforeOpen?: () => void;
  /** A page the screen can't draw (no controlpanel.json): the host opens it its own way, the panel in a frame. */
  openFrame?: (path: string) => void;
  /** Where the panel's own pages are, for a frame, when not where its API is (the API proxied under a host's own
   * address, the panel itself on its own): the address of a path; default the panel client's. */
  frameUrl?: (path: string) => string;
  /** Show such a page, and the whole panel, in a frame inside one of the screen's pages – its title, ‹ and × as
   * every other page – instead of handing it to the host (openFrame). */
  frameInPage?: boolean;
  /** Taps the host does itself, before the shell's own (DrawOptions.onTap). */
  onTap?: DrawOptions['onTap'];
  /** An address a button's answer opens (DrawOptions.onOpen): the host may open it itself. */
  onOpen?: DrawOptions['onOpen'];
  /** Full screen on or off, done in the tap; default: the document's own. */
  fullscreen?: (on: boolean) => void | Promise<void>;
  /** Install as an app, in the tap; default: the browser's offer (beforeinstallprompt), when it made one. */
  install?: () => Promise<unknown>;
  /** Wear the distribution's colours from the panel (webui.branding); default true. False when the host brands it. */
  brand?: boolean;
}

export interface Settings {
  /** ⚙: the pinned pages and "All settings". False when it can't be drawn (the host shows its own). */
  open(): Promise<boolean>;
  /** The panel's whole menu. False when it can't be read. */
  menu(): Promise<boolean>;
  /**
   * Pages (or parts of them) one under the other on one page; `extra`, the host's own, under them. ‹ goes to ⚙,
   * unless `back` is null (a page opened from a corner: only ×).
   */
  show(id: string, title: string, parts: PagePart[], extra?: HTMLElement | null, closed?: () => void, back?: (() => void) | null): Promise<void>;
  /** A page of the menu: drawn, or – not a described page – the host's frame. `back` for ‹. */
  page(p: PanelNavPage, back?: () => void): Promise<void>;
  /** The panel's Setup guide on one page, its steps in the order the panel gives (/api/setup/guide): the panel's
   * own from its Setup page, a distribution's own as their pages. False when the panel has no guide. */
  guide(title?: string): Promise<boolean>;
  /** No code yet: a page asking for the first one, in the pages' look (lock.setCode). True once it is set. */
  newCode(): Promise<boolean>;
  /** The lock's own page, for a host that must be unlocked before anything is drawn (a sign-in): true once it is
   * open – at once when it is not locked, or has no lock. */
  unlock(title?: string): Promise<boolean>;
  /** Ask the pages on the screen again. */
  redraw(): void;
  /**
   * Places the corners' buttons; returns a function that takes them away again. A spec in the corners' words – a
   * string ("activity,listen,settings") or a list of {name, slot, icon, label} – places the chips and the buttons
   * together (corners/), as a distribution says it in its configuration.
   */
  corners(spec: string | CornerItem[], options?: Omit<MountCornersOptions, 'open'>): () => void;
}

/** The browser's offer to install, kept from when it came (it comes once, early). */
let installOffer: (Event & { prompt?: () => Promise<unknown> }) | null = null;
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    installOffer = e;
  });
}

export function createSettings(display: PageHost, opts: SettingsOptions): Settings {
  const words = (): SettingsWords => ({ ...WORDS, ...(typeof opts.words === 'function' ? opts.words() : opts.words) });
  const lock = opts.lock ?? {};
  let drawn: DrawnPage[] = [];
  const redraw = () => drawn.forEach((d) => d.reload());
  const stop = () => {
    drawn.forEach((d) => d.stop());
    drawn = [];
  };
  lock.onChange?.(() => drawn.forEach((d) => d.lockChanged()));
  // the distribution's own look: the panel's webui.branding, the same colours its own pages wear
  // its logo as an address under the panel, so it shows where the panel's API is proxied too ('/panel/')
  if (opts.brand !== false) void opts.panel.branding?.().then((b) => b && display.brand?.({
    ...b, logo: b.logo && b.logo.startsWith('/') && !b.logo.startsWith('//') ? opts.panel.url(b.logo) : b.logo,
  }));

  const onTap: DrawOptions['onTap'] = (send, info) => {
    if (opts.onTap?.(send, info) === true) return true;
    const data = (info?.data ?? {}) as { enabled?: boolean };
    if (send.endsWith('.kiosk.fullscreen')) {
      const on = data.enabled !== false;
      void Promise.resolve(
        opts.fullscreen ? opts.fullscreen(on) : on ? document.documentElement.requestFullscreen?.() : document.exitFullscreen?.(),
      )
        .catch(() => {})
        .then(() => setTimeout(redraw, 400));
      return true;
    }
    if (send.endsWith('.kiosk.install')) {
      const offer = installOffer;
      void (opts.install ? opts.install() : offer?.prompt?.())?.catch?.(() => {});
      installOffer = opts.install ? installOffer : null;
      setTimeout(redraw, 400);
      return true;
    }
    return false;
  };

  const drawOptions = () => ({
    lang: opts.lang(),
    onTap,
    onOpen: opts.onOpen,
    onLocked: () => void lock.allow?.().then((ok) => ok && redraw()),
    canChange: lock.canChange,
    onUnlock: lock.unlock,
    lockedWords: lock.words,
  });

  /** What the host lent ⚙ (around) goes back when ⚙ goes – also when ⚙ is drawn anew or its code page takes its place:
   * a page with the same id, so the screen doesn't call that a close. */
  let giveBack: (() => void) | null = null;
  const leave = () => {
    const back = giveBack;
    giveBack = null;
    back?.();
  };

  // ‹ from a ⚙ tile's page or the whole menu: ⚙ again, in their place (the face stays at the side)
  const toSettings = () => void open();

  /** Locked: a page asking for the code, in the pages' look, where the page would be; `go` once it is right.
   * Without the host's `tryCode`, its own `allow` asks. True when the page may be drawn now. */
  /** Tiles of the host's own (extraTiles, openTiles) as buttons in a grid. */
  function hostTiles(grid: Element | null, tiles: { label: string; image?: string; open: () => void }[]): void {
    for (const extra of tiles) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'cp-tile';
      if (extra.image) b.append(Object.assign(document.createElement('img'), { className: 'cp-img', alt: '', src: extra.image }));
      b.append(Object.assign(document.createElement('span'), { className: 'cp-name', textContent: extra.label }));
      b.addEventListener('click', () => extra.open());
      grid?.append(b);
    }
  }

  async function opened(id: string, title: string, go: () => void, back: (() => void) | null = toSettings,
    tiles: { label: string; image?: string; open: () => void }[] = []): Promise<boolean> {
    if (lock.locked && lock.tryCode) {
      await lock.ready?.();
      if (!lock.locked()) return true;
      const w = { ...CODE_WORDS, ...(lock.codeWords?.() ?? {}) };
      const page = document.createElement('div');
      page.className = 'cp-page cp-code';
      const form = document.createElement('form');
      const h = Object.assign(document.createElement('h2'), { textContent: `🔒 ${w.title}` });
      const hint = Object.assign(document.createElement('p'), { className: 'hint', textContent: w.hint });
      const input = Object.assign(document.createElement('input'), { type: 'password', required: true, autocomplete: 'current-password' });
      input.setAttribute('aria-label', w.title);
      const keep = document.createElement('label');
      keep.className = 'cp-check';
      const tick = Object.assign(document.createElement('input'), { type: 'checkbox' });
      const keepText = document.createElement('span');
      keepText.append(w.keep, Object.assign(document.createElement('small'), { className: 'hint', textContent: w.keepHint }));
      keep.append(tick, keepText);
      // no words for it: the host's lock has nothing to keep (a sign-in that lasts by itself)
      keep.hidden = !w.keep;
      const err = Object.assign(document.createElement('p'), { className: 'cp-msg bad', hidden: true, textContent: w.wrong });
      const ok = Object.assign(document.createElement('button'), { type: 'submit', textContent: w.unlock });
      form.append(h, hint, input, keep, err, ok);
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        ok.disabled = true;
        const right = await lock.tryCode!(input.value, tick.checked).catch(() => false);
        ok.disabled = false;
        if (!right) {
          err.hidden = false;
          input.select();
          return;
        }
        go();
      });
      page.append(form);
      // what is never locked, under the code (⚙ locked)
      if (tiles.length) {
        // in the menu's look: the same tiles as ⚙ unlocked
        const menu = document.createElement('div');
        menu.className = 'cp-menu cp-pinned cp-open';
        const grid = document.createElement('div');
        grid.className = 'cp-tiles cp-open-tiles';
        hostTiles(grid, tiles);
        menu.append(grid);
        page.append(menu);
      }
      const words_ = words();
      display.showPage(page, { id, title, closeLabel: words_.close, backLabel: words_.back, ...(back ? { onBack: back } : {}) });
      setTimeout(() => input.focus(), 50);
      return false;
    }
    if (lock.allow) return lock.allow();
    return true;
  }

  async function show(id: string, title: string, parts: PagePart[], extra: HTMLElement | null = null, closed?: () => void,
    back: (() => void) | null = toSettings) {
    if (parts.length && lock.locked && !(await opened(id, title, () => void show(id, title, parts, extra, closed, back), back))) return;
    const box = document.createElement('div');
    box.className = 'cp-pages';
    stop();
    await lock.ready?.();
    for (const part of parts) {
      const d = await openPanelPage(opts.panel, part.id, { ...drawOptions(), only: part.only }).catch((e) => {
        console.warn('[gui-web] panel page', part.id, e);
        return false as const;
      });
      if (!d) continue;
      drawn.push(d);
      box.append(d.el);
    }
    if (extra) box.append(extra);
    // no title given: the first page's own, in its words (and not twice) – or its name in the panel's menu
    if (!title) {
      const h = box.querySelector('h1');
      title = h?.textContent ?? '';
      h?.remove();
    }
    if (!title && parts[0]) {
      const [nav, strings] = await Promise.all([opts.panel.nav().catch(() => null), opts.panel.strings(opts.lang()).catch(() => ({}) as Record<string, string>)]);
      const p = nav?.pages.find((x) => x.id === parts[0].id);
      title = (p?.key && strings[p.key]) || p?.label || '';
    }
    const w = words();
    display.showPage(box, {
      id, title, closeLabel: w.close, ...(back ? { backLabel: w.back, onBack: back } : {}),
      onClose: () => {
        stop();
        closed?.();
      },
    });
  }

  /** The panel itself, in the host's frame: asked for the code first where it is locked. */
  async function frame(path: string, title: string, back: () => void) {
    if (!opts.openFrame && !opts.frameInPage) return;
    if (lock.locked && lock.tryCode && !(await opened(`frame:${path}`, title, () => void frame(path, title, back), back))) return;
    if (!opts.frameInPage) display.closePage();
    const ok = lock.tryCode || !lock.allow ? true : await lock.allow();
    if (!ok) return;
    if (!opts.frameInPage) return void opts.openFrame!(path);
    // the panel's own page in a frame, in a page of the screen's look: its title, ‹ back and × close
    stop();
    const box = document.createElement('div');
    box.className = 'cp-frame';
    const f = document.createElement('iframe');
    f.title = title;
    // bare: the panel leaves its own header out, since this page has the title and the way back (ovos-control-panel)
    const u = opts.frameUrl ? opts.frameUrl(path) : opts.panel.url(path);
    f.src = `${u}${u.includes('?') ? '&' : '?'}bare=1`;
    box.append(f);
    const w = words();
    display.showPage(box, { id: `frame:${path}`, title, closeLabel: w.close, backLabel: w.back, onBack: back, onClose: stop });
  }

  async function page(p: PanelNavPage, back: () => void = toSettings) {
    if (lock.locked && lock.tryCode && !(await opened(`panel:${p.id}`, p.label || '', () => void page(p, back), back))) return;
    const d = await openPanelPage(opts.panel, p.id, drawOptions()).catch(() => false as const);
    if (!d) {
      // not a described page: the panel itself in a frame – in a page of the screen's (frameInPage), or the host's
      const strings = await opts.panel.strings(opts.lang()).catch(() => ({}) as Record<string, string>);
      return void frame(String(p.path || p.id).replace(/^\//, ''), (p.key && strings[p.key]) || p.label || p.id, back);
    }
    stop();
    drawn = [d];
    const strings = await opts.panel.strings(opts.lang()).catch(() => ({}) as Record<string, string>);
    const w = words();
    display.showPage(d.el, {
      id: `panel:${p.id}`, title: (p.key && strings[p.key]) || p.label || '', closeLabel: w.close,
      backLabel: w.back, onBack: back, onClose: stop,
    });
  }

  async function menu(): Promise<boolean> {
    if (!(await opened('panel', words().all, () => void menu()))) return true;
    stop();
    const w0 = words();
    const wholePanel = opts.openFrame || opts.frameInPage
      ? { label: w0.panel, image: opts.panelImage ?? opts.allImage, onOpen: () => void frame('', w0.panel, () => void menu()) }
      : undefined;
    const el = await drawPanelMenu(opts.panel, {
      lang: opts.lang(), favourites: false, wholePanel, leaveOut: opts.leaveOut, onOpen: (p) => void page(p, () => void menu()),
    }).catch((e) => {
      console.warn('[gui-web] panel menu', e);
      return null;
    });
    if (!el) return false;
    const w = words();
    display.showPage(el, { id: 'panel', title: w.all, closeLabel: w.close, backLabel: w.back, onBack: toSettings });
    return true;
  }

  async function open(): Promise<boolean> {
    leave();
    // locked, the panel can't be read: the code first, with what is never locked under it
    if (lock.locked && lock.tryCode && !(await opened('settings', words().settings, () => void open(), null, opts.openTiles?.() ?? []))) return true;
    stop();
    opts.beforeOpen?.();
    const w = words();
    const looks = new Map<string, SettingsTile>();
    const el = await drawPinnedMenu(opts.panel, {
      lang: opts.lang(), max: opts.max ?? 8,
      look: (p) => {
        const look = opts.tile?.(p) ?? null;
        if (look) looks.set(p.id, look);
        return look;
      },
      all: { label: w.all, image: opts.allImage, onOpen: () => void menu() },
      // a tile the host opens its own way replaces ⚙ itself; any other is drawn from the panel
      onOpen: (p) => (looks.get(p.id)?.open ? looks.get(p.id)!.open!() : void page(p)),
    }).catch((e) => {
      console.warn('[gui-web] settings', e);
      return null;
    });
    if (!el) return false;
    const grid = el.querySelector('.cp-tiles');
    hostTiles(grid, opts.extraTiles?.() ?? []);
    const box = document.createElement('div');
    box.className = 'cp-pages cp-settings';
    leave(); // opened twice at once: the first one's
    const around = opts.around?.() ?? {};
    giveBack = around.closed ?? null;
    box.append(...(around.top ?? []), el, ...(around.bottom ?? []));
    display.showPage(box, { id: 'settings', title: w.settings, closeLabel: w.close, onClose: leave });
    return true;
  }

  /** What a corner's `open` says, as a function. */
  function opener(open: string, title: string): (() => void) | null {
    if (!open) return null;
    if (open === 'settings') return () => void open_();
    if (open === 'menu') return () => void menu();
    const m = /^pages?:(.+)$/.exec(open);
    if (m) {
      const ids = m[1].split(/[,+]/).map((x) => x.trim()).filter(Boolean);
      // from a corner: its own page, × only; titled as the page is when the spec gives no title (show)
      return () => void show(`corner:${ids.join(',')}`, title, ids.map((id) => ({ id })), null, undefined, null);
    }
    console.warn('[gui-web] a corner opens', open, '– not something the shell knows');
    return null;
  }
  const open_ = open;

  function corners(spec: string | CornerItem[], options: Omit<MountCornersOptions, 'open'> = {}): () => void {
    // the corners' words: chips and buttons together, the buttons to ⚙, the menu and pages opened here
    return mountCorners(display, spec, { lang: opts.lang(), ...options, open: (name, title) => opener(name, title) });
  }


  /** The Setup guide (Settings.guide). The panel's own steps are the Setup page's blocks headed setup.d.<step>. */
  async function guide(title?: string): Promise<boolean> {
    const got = await opts.panel.guide?.().catch(() => null);
    if (!got || !Array.isArray(got.steps) || !got.steps.length) return false;
    // the panel's own steps need its Setup page described (ovos-control-panel from #222); an older panel's
    // guide stays in its own page
    if (got.steps.some((st) => !st.page) && !(await opts.panel.page('setup', opts.lang()).then(() => true, () => false))) return false;
    const parts: PagePart[] = got.steps.map((step) =>
      step.page
        ? { id: step.id }
        : { id: 'setup', only: (b: PanelBlock) => (labelKey(b.heading) ?? '').replace(/\.job$/, '') === `setup.d.${step.id}` },
    );
    await show('setup', title || words().setup, parts);
    return true;
  }

  /** Settings.newCode: two fields, the keep tick, and the host's setCode. */
  function newCode(): Promise<boolean> {
    if (!lock.setCode) return Promise.resolve(false);
    return new Promise((resolve) => {
      const w = { ...CODE_WORDS, ...(lock.codeWords?.() ?? {}) };
      const page = document.createElement('div');
      page.className = 'cp-page cp-code';
      const form = document.createElement('form');
      const pass = () => Object.assign(document.createElement('input'), { type: 'password', required: true, autocomplete: 'new-password' });
      const one = pass();
      const two = pass();
      one.setAttribute('aria-label', w.newTitle);
      two.setAttribute('aria-label', w.repeat);
      const label = (text: string, input: HTMLInputElement) => {
        const l = document.createElement('label');
        l.append(Object.assign(document.createElement('span'), { textContent: text }), input);
        return l;
      };
      const keep = document.createElement('label');
      keep.className = 'cp-check';
      const tick = Object.assign(document.createElement('input'), { type: 'checkbox' });
      const keepText = document.createElement('span');
      keepText.append(w.keep, Object.assign(document.createElement('small'), { className: 'hint', textContent: w.keepHint }));
      keep.append(tick, keepText);
      // no words for it: the host's lock has nothing to keep (a sign-in that lasts by itself)
      keep.hidden = !w.keep;
      const err = Object.assign(document.createElement('p'), { className: 'cp-msg bad', hidden: true });
      const ok = Object.assign(document.createElement('button'), { type: 'submit', textContent: w.set });
      form.append(Object.assign(document.createElement('h2'), { textContent: `🔒 ${w.newTitle}` }),
        Object.assign(document.createElement('p'), { className: 'hint', textContent: w.newHint }),
        label(w.newTitle, one), label(w.repeat, two), keep, err, ok);
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (one.value !== two.value) {
          err.textContent = w.differ;
          err.hidden = false;
          return;
        }
        ok.disabled = true;
        const done = await lock.setCode!(one.value, tick.checked).catch((x) => String(x?.message ?? x));
        ok.disabled = false;
        if (done !== true) {
          err.textContent = typeof done === 'string' && done ? done : w.wrong;
          err.hidden = false;
          return;
        }
        resolve(true);
        display.closePage();
      });
      page.append(form);
      const ws = words();
      display.showPage(page, { id: 'code', title: w.newTitle, closeLabel: ws.close, onClose: () => resolve(false) });
      setTimeout(() => one.focus(), 50);
    });
  }

  function unlock(title?: string): Promise<boolean> {
    if (!lock.locked || !lock.tryCode) return Promise.resolve(true);
    return new Promise((resolve) => {
      const w = { ...CODE_WORDS, ...(lock.codeWords?.() ?? {}) };
      void opened('unlock', title ?? w.title, () => resolve(true), null).then((now) => now && resolve(true));
    });
  }

  return { open, menu, show, page, redraw, corners, guide, newCode, unlock };
}
