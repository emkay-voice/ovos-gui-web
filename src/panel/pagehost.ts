/**
 * The settings shell with no face (#90 in emkay-home): the panel's pages on a page of their own, for a host that is
 * a web page rather than a screen – a house server's own page, a setup page in a browser.
 *
 *   const host = mountPages(document.getElementById('app'), { front: 'settings', onEmpty: () => settings.open() });
 *   const settings = createSettings(host, { panel: httpPanel('panel/'), lang: () => 'da' });
 *
 * It has what the shell needs of a screen (showPage, closePage, brand, shell) and nothing else: no face, no GUI-1.
 * A page fills it, with the same head as on the screen – ‹, the title, × – in the screen's look and the
 * distribution's colours. The front page (⚙) has no ×: there is nothing under it to go back to.
 */
import type { Branding, Display } from '../display';
import { Shell } from '../shell';
import { h } from '../templates';
import { applyBrand } from '../display';

/** What the settings shell needs of the screen it is drawn on: a screen (Display) has it, and so has mountPages. */
export type PageHost = Pick<Display, 'showPage' | 'closePage' | 'shell'> & {
  brand?: (b: Branding | null) => void;
  readonly hostPage?: string | null;
};

export interface PagesOptions {
  /** The page that is the front (the shell's ⚙ is 'settings'): it has no ×. Several, for pages with nothing under
   * them either – a sign-in (the shell's 'unlock'), the first code ('code'). The first wears the logo. */
  front?: string | string[];
  /** A page was closed and none is left: the host shows its front again. */
  onEmpty?: () => void;
  /** Shown before the first page comes. */
  loading?: string;
}

export interface Pages extends PageHost {
  readonly hostPage: string | null;
  /** The element the pages are drawn in. */
  readonly el: HTMLElement;
  stop(): void;
}

export function mountPages(root: HTMLElement, opts: PagesOptions = {}): Pages {
  const fronts = ([] as string[]).concat(opts.front ?? 'settings');
  const area = h('div', { class: 'page-area', 'aria-live': 'polite' });
  const el = h('div', { class: 'gui1-display content pages-only' }, area);
  if (opts.loading) area.append(h('p', { class: 'pages-loading' }, opts.loading));
  root.append(el);
  const shell = new Shell(el);
  let shown: { id: string; onClose?: () => void } | null = null;
  let logo: string | null = null;
  let name = '';

  const closePage = () => {
    if (!shown) return;
    const was = shown;
    shown = null;
    area.replaceChildren();
    was.onClose?.();
    // a page that closes itself and shows another (the shell's ‹) has put the new one up by now
    if (!shown) opts.onEmpty?.();
  };

  const showPage: Display['showPage'] = (page, o = {}) => {
    const id = o.id ?? 'host';
    const isFront = fronts.includes(id);
    const back = o.onBack ? h('button', { class: 'host-back', 'aria-label': o.backLabel ?? 'Back', onclick: () => o.onBack!() }, '‹') : null;
    const x = isFront ? null : h('button', { class: 'host-x', 'aria-label': o.closeLabel ?? 'Close', onclick: () => closePage() }, '×');
    const title = h('h1', {});
    // the front wears the distribution's logo and name before its title
    if (id === fronts[0] && logo) title.append(h('img', { class: 'pages-logo', src: logo, alt: '' }));
    title.append(o.title ?? (id === fronts[0] ? name : ''));
    const head = h('div', { class: 'host-head' }, ...(back ? [back] : []), title, ...(x ? [x] : [h('span')]));
    const wrap = h('section', { class: 'page host-page' }, head, page);
    const was = shown;
    shown = { id, onClose: o.onClose };
    area.replaceChildren(wrap);
    if (was && was.onClose && was.id !== id) was.onClose();
    return closePage;
  };

  return {
    el,
    shell,
    showPage,
    closePage,
    get hostPage() {
      return shown?.id ?? null;
    },
    brand(b) {
      applyBrand(el, b);
      logo = b?.logo || null;
      name = b?.name || '';
      if (b?.name && typeof document !== 'undefined' && !document.title) document.title = b.name;
    },
    stop() {
      shown = null;
      el.remove();
    },
  };
}
