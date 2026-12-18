/**
 * The screen's own settings (#8, step 4): the face, speech bubbles, screensavers and when it sleeps at night – the
 * control panel's "Screen" page, answered by the screen itself on the bus (ovos.screen.settings.get / .set – the
 * same page and topics as ovos-gui-tui, #9), so every
 * OVOS with ovos-gui-web has the page, not only Emkay. The page itself is ovos-gui-web's (python/, controlpanel.json).
 *
 * The settings are kept in the browser on the device (a host may keep them itself: DisplayOptions.screen).
 */

export interface ScreenSettings {
  face: string;
  faces: { value: string; label: string }[];
  /** What is said, in a speech bubble from the face. */
  speech: boolean;
  /** Screensavers fill the screen with no face over them. */
  savers: boolean;
  /** The face sleeps at night, once nothing has happened for a while. */
  sleep: boolean;
  sleep_from: string;
  sleep_to: string;
}

/** A host that keeps the screen's settings itself (Emkay keeps them with its own). */
export interface ScreenStore {
  get(): ScreenSettings;
  set(changes: Partial<ScreenSettings>): void | Promise<void>;
}

export const SCREEN_PREFIX = 'ovos.screen.settings.';
const KEY = 'ovos-gui-web.screen';
const TIME = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;

export const SCREEN_DEFAULTS: Omit<ScreenSettings, 'face' | 'faces'> = {
  speech: true, savers: true, sleep: true, sleep_from: '22:00', sleep_to: '06:00',
};

/** What of `values` is a setting, each checked (the panel checked them too; a bus message may come from anywhere). */
export function take(values: unknown, faces: string[]): Partial<ScreenSettings> {
  const v = (values ?? {}) as Record<string, unknown>;
  const out: Partial<ScreenSettings> = {};
  if (typeof v.face === 'string' && faces.includes(v.face)) out.face = v.face;
  for (const k of ['speech', 'savers', 'sleep'] as const) if (typeof v[k] === 'boolean') out[k] = v[k] as boolean;
  for (const k of ['sleep_from', 'sleep_to'] as const) if (typeof v[k] === 'string' && TIME.test(v[k] as string)) out[k] = v[k] as string;
  return out;
}

/** "22:00" to "06:00" holds 23:30 and 05:00; "13:00" to "15:00" holds 14:00. */
export function inBedtime(now: Date, from: string, to: string): boolean {
  const m = (s: string) => {
    const [h, mm] = String(s).split(':').map(Number);
    return (h || 0) * 60 + (mm || 0);
  };
  const t = now.getHours() * 60 + now.getMinutes();
  const a = m(from);
  const b = m(to);
  return a <= b ? t >= a && t < b : t >= a || t < b;
}

/** The settings kept in the browser: what was saved over the defaults. */
export function savedSettings(): Partial<ScreenSettings> {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '{}') ?? {};
  } catch {
    return {};
  }
}

export function saveSettings(s: Partial<ScreenSettings>): void {
  try {
    const { face, speech, savers, sleep, sleep_from, sleep_to } = s;
    localStorage.setItem(KEY, JSON.stringify({ face, speech, savers, sleep, sleep_from, sleep_to }));
  } catch {
    /* a browser that keeps nothing: the settings last until the page goes */
  }
}

/** A face pack's name as a label: "visage" → "Visage", "mark1" → "Mark 1". */
export const faceLabel = (name: string) => name.replace(/(\d+)$/, ' $1').replace(/^./, (c) => c.toUpperCase());
