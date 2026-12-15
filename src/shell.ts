/**
 * The shell (issue #1): named places around the page for a host's or a pack's own things – corner icons, a status
 * bar, a bottom bar. What is placed decides the free edges: the page and the face's badge keep clear of it through
 * the --gui1-inset-* properties, measured, instead of fixed numbers a host had to guess.
 *
 * Step 1 is the places and icons. Panels (menus and choices behind an icon) and shell packs as data come next.
 */
import { h } from './templates';

export const SLOTS = ['top-left', 'top', 'top-right', 'bottom-left', 'bottom', 'bottom-right'] as const;
export type Slot = (typeof SLOTS)[number];

/** Space kept between what is placed and the page. */
const GAP = 8;

export interface IconOptions {
  /** Shown to screen readers and as the tooltip. */
  label: string;
  /** An image (http(s), data: or same-origin), or a short text/emoji glyph. */
  icon: string;
  onClick: () => void;
  /** Shown as a small dot on the icon (say, something new). */
  badge?: boolean;
}

export class Shell {
  private readonly places = new Map<Slot, HTMLElement>();
  private readonly observer: ResizeObserver;

  constructor(private readonly display: HTMLElement) {
    for (const slot of SLOTS) {
      const el = h('div', { class: `slot slot-${slot}`, 'data-slot': slot });
      this.places.set(slot, el);
      display.append(el);
    }
    this.observer = new ResizeObserver(() => this.measure());
    for (const el of this.places.values()) this.observer.observe(el);
  }

  /** The element of a place, to put anything in. */
  slot(name: Slot): HTMLElement {
    const el = this.places.get(name);
    if (!el) throw new Error(`no shell place ${name}`);
    return el;
  }

  /** Puts an element in a place (after what is there); returns a function that takes it away again. */
  place(name: Slot, el: HTMLElement): () => void {
    this.slot(name).append(el);
    this.measure();
    return () => {
      el.remove();
      this.measure();
    };
  }

  /** A round icon button in a place. */
  icon(name: Slot, options: IconOptions): { el: HTMLButtonElement; remove: () => void; setBadge: (on: boolean) => void } {
    const image = /^(https?:|data:image\/|\/|\.\/)/.test(options.icon);
    const el = h(
      'button',
      { class: 'shell-icon', 'aria-label': options.label, title: options.label, onclick: () => options.onClick() },
      image ? h('img', { src: options.icon, alt: '' }) : h('span', { 'aria-hidden': 'true' }, options.icon),
    ) as HTMLButtonElement;
    el.classList.toggle('badged', !!options.badge);
    const remove = this.place(name, el);
    return { el, remove, setBadge: (on) => el.classList.toggle('badged', on) };
  }

  /**
   * The free edges, from what is placed: the top edge clears the top places, the bottom edge the bottom ones. An edge
   * with nothing placed is left to the host (it inherits --gui1-inset-* from around the display).
   */
  measure(): void {
    const box = this.display.getBoundingClientRect();
    const used = (slots: Slot[]) => slots.map((s) => this.places.get(s)!).filter((el) => el.childElementCount).map((el) => el.getBoundingClientRect());
    // how far into the display the top places reach, and how far up from its bottom the bottom places reach
    const top = Math.max(0, ...used(['top-left', 'top', 'top-right']).map((r) => r.bottom - box.top));
    const bottom = Math.max(0, ...used(['bottom-left', 'bottom', 'bottom-right']).map((r) => box.bottom - r.top));
    const set = (edge: 'top' | 'bottom', px: number) => {
      if (px > 0) this.display.style.setProperty(`--gui1-inset-${edge}`, `${Math.ceil(px + GAP)}px`);
      else this.display.style.removeProperty(`--gui1-inset-${edge}`);
    };
    set('top', top);
    set('bottom', bottom);
  }

  stop(): void {
    this.observer.disconnect();
  }
}
