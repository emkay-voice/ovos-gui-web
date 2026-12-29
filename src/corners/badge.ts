/**
 * A badge in a corner: a picture and a word or two that somebody on the bus keeps, and a tap that goes back to them.
 * The screen knows neither who that is nor what it means – a plugin, a skill or a distribution's own service:
 *
 *   ovos.gui-web.badge.get  {id}                          the screen → who shows this one? (at start)
 *   ovos.gui-web.badge      {id, icon, label, title, quiet}   what stands on it now; nothing but the id takes it away
 *   ovos.gui-web.badge.tap  {id}                          the screen → it was tapped
 *
 * `icon` is a short glyph (an emoji, a letter) or a picture (http(s), data:image/ or the screen's own address),
 * `label` the words beside it, `title` what it is, for a screen reader and the tooltip, and `quiet` keeps it as faint
 * as the chips at rest. Until somebody has said something, there is nothing there.
 */
import type { Json } from '../gui1/frames';

/** What stands on a badge; null: nothing. */
export interface BadgeState {
  icon: string;
  label: string;
  title: string;
  quiet: boolean;
}

const text = (v: unknown, most: number): string => (typeof v === 'string' ? [...v.trim()].slice(0, most).join('') : '');
const PICTURE = /^(https?:\/\/|data:image\/|\/|\.\/)/;

/** What a message says should stand there. */
export function badgeOf(data: Json): BadgeState | null {
  const raw = typeof data.icon === 'string' ? data.icon.trim() : '';
  // a glyph of one emoji can be several characters
  const icon = PICTURE.test(raw) ? raw : text(raw, 8);
  const label = text(data.label, 24);
  if (!icon && !label) return null;
  return { icon, label, title: text(data.title, 80) || label || icon, quiet: data.quiet === true };
}

export interface Badge {
  el: HTMLButtonElement;
  show(state: BadgeState | null): void;
}

export function createBadge(onTap: () => void): Badge {
  const el = document.createElement('button');
  el.type = 'button';
  el.className = 'gui-chip badge';
  el.hidden = true;
  el.addEventListener('click', onTap);
  const show = (s: BadgeState | null) => {
    el.hidden = !s;
    el.replaceChildren();
    if (!s) return;
    if (PICTURE.test(s.icon)) {
      const img = document.createElement('img');
      img.src = s.icon;
      img.alt = '';
      el.append(img);
    } else if (s.icon) {
      const glyph = document.createElement('span');
      glyph.className = 'badge-glyph';
      glyph.setAttribute('aria-hidden', 'true');
      glyph.textContent = s.icon;
      el.append(glyph);
    }
    if (s.label) {
      const label = document.createElement('span');
      label.className = 'badge-label';
      label.textContent = s.label;
      el.append(label);
    }
    el.title = s.title;
    el.setAttribute('aria-label', s.title);
    el.classList.toggle('open', !s.quiet);
  };
  return { el, show };
}
