/**
 * One display: the face, the page for the active namespace and the captions, driven by a GUI-1 client. `mount` puts
 * it into any element, so a host page (Emkay) can run it in its own DOM with no iframe.
 */
import { SCREEN_DEFAULTS, SCREEN_PREFIX, faceLabel, inBedtime, saveSettings, savedSettings, take, type ScreenSettings, type ScreenStore } from './screen';
import { Attention } from './attention';
import { FaceController, FaceView } from './face/face';
import { bundledFace } from './face/packs';
import { LINGER_MS, SpeechPage, type SpeechMode } from './speech';
import { Shell } from './shell';
import { checkPage, pageTemplate } from './pages';
import { registerSkillPage } from './skills';
import { statusRole } from './status';
import { Gui1Client, Transport } from './gui1/client';
import { Frame, Json, focusFrame, interactionFrame } from './gui1/frames';
import { GuiState } from './state';
import { FACE_TEMPLATES, h, page as pageOf, render } from './templates';
import { askEmbedder } from './embedder';
import { MediaService } from './media';
import { FaceSpec, available, buildFace, mergeSpec } from './face/spec';

export interface DisplayOptions {
  transport: () => Transport;
  sessionId?: string;
  /** A bundled face name (visage, emkay, mark1) or the address of a face pack. */
  face?: string;
  /** Origins besides this page's own that may serve code face packs. */
  trustedOrigins?: string[];
  /** Screensavers (see SCREENSAVERS) fill the screen with no face over them; false keeps the face as a badge. Default true. */
  fullscreen?: boolean;
  /**
   * Where a skill's own page comes from (docs/PAGES.md): called once for a page this client has no drawing for, with
   * the skill and the page name; resolves to an ovos-page/1 page, or null to fall back to the readable default.
   */
  pageSource?: (skillId: string, page: string) => Promise<unknown | null>;
  /** Show what is said when no skill shows a page: 'off', 'long' answers (default) or 'always'. */
  speech?: SpeechMode;
  /** 'cut' draws still frames on a slow device, as reduced motion does: no tweening, no blinking (default 'full'). */
  motion?: 'full' | 'cut';
  /**
   * The face changed over the bus (`ovos.face.set`, or `visage.face.set`): the spec to keep for the next start, as the
   * host keeps a face chosen in its own menu. Start with it again by passing `faceSpec`.
   */
  onFaceChange?: (spec: FaceSpec) => void;
  /**
   * The screen's own settings (face, speech bubbles, screensavers, night), as the control panel's Screen page asks
   * for them on the bus (ovos.screen.settings.*): a host that keeps them itself gives them here; without one the
   * screen keeps them in the browser and does the night itself.
   */
  screen?: ScreenStore;
  /** A face spec to start with (one `onFaceChange` gave); it wins over `face`. */
  faceSpec?: FaceSpec;
  /** `ovos.face.picker` asked for the host's face picker. */
  onFacePicker?: () => void;
  /** A swipe sideways over a page: back (a host sends `mycroft.gui.screen.close`, as visage does). */
  onBack?: () => void;
  /** Called on a tap on the face: ask OVOS to listen (a core bus `mycroft.mic.listen`). */
  onTalk?: () => void;
  captions?: boolean;
  onFault?: (message: string) => void;
  /** Every client -> server frame, after it is sent. */
  onSent?: (frame: Json) => void;
}

export interface Display {
  client: Gui1Client;
  state: GuiState;
  face: FaceController;
  /** Switches to a face by name or address; rejects with the reason when the pack cannot be used. */
  setFace(ref: string): Promise<void>;
  /** Switches to a face spec: a preset with other eyes, mouth or colours (face/spec.ts). */
  setFaceSpec(spec: FaceSpec): Promise<void>;
  /** The face shown now, as a spec. */
  readonly faceSpec: FaceSpec;
  /** Whether screensavers fill the screen with no face over them. */
  setFullscreen(on: boolean): void;
  /**
   * Show a page of the host's own – a settings page, a control panel page – as a skill's page is: the face as the
   * badge, × at the top. It stays over the skills' pages until closed (×, a swipe sideways, closePage). Returns close.
   */
  showPage(el: HTMLElement, opts?: { id?: string; title?: string; closeLabel?: string; onClose?: () => void; backLabel?: string; onBack?: () => void }): () => void;
  closePage(): void;
  /** The id of the host's page on the screen, or null. */
  readonly hostPage: string | null;
  /** When to show what is said. */
  setSpeech(mode: SpeechMode): void;
  /** Still frames ('cut') or the full animation. */
  setMotion(motion: 'full' | 'cut'): void;
  /** The places around the page for the host's own icons and bars (corners, top, bottom); they set the free edges. */
  shell: Shell;
  /**
   * Hears what the screen hears on the bus (the status frames: listening, speaking, what was heard and said …), as
   * the corner chips do (corners/). Returns a function that stops it.
   */
  onBus(fn: (topic: string, data: Json) => void): () => void;
  /** Says something on the bus (a GUI-1 `bus` frame; the legacy bridge passes on what it knows); false when not connected. */
  sendBus(type: string, data?: Json): boolean;
  /** A distribution's own colours (its theme's variables: bg, card, ink, muted, line, accent, ok, bad …) and name. */
  brand(b: Branding | null): void;
  stop(): void;
}

/**
 * Screensavers fill the screen with no face over them: a page whose data says `"fullscreen": true`, and the
 * screensaver skills that do not say it yet. A touch shows the face for a moment, to talk.
 */
export const SCREENSAVERS = new Set(['ovos-skill-hygge.emkay-voice', 'ovos-skill-photo-frame.emkay-voice']);
const PEEK_MS = 4000;

/** A distribution's look (the control panel's webui.branding, /static/branding.json); the screen is dark, so it wears colors_dark. */
export interface Branding {
  name?: string;
  logo?: string | null;
  colors?: Record<string, string>;
  colors_dark?: Record<string, string>;
}
const BRAND_VARS = ['bg', 'card', 'ink', 'muted', 'line', 'accent', 'ok', 'warn', 'bad'];

/** A distribution's dark colours on an element of the screen's look: only the theme's own variables, and only a
 * plain colour, so nothing else reaches the style. null takes them off again. */
export function applyBrand(el: HTMLElement, b: Branding | null): void {
  for (const k of BRAND_VARS) el.style.removeProperty(`--${k}`);
  delete el.dataset.brand;
  if (!b) return;
  for (const [k, v] of Object.entries(b.colors_dark ?? {})) {
    if (BRAND_VARS.includes(k) && /^(#[0-9a-f]{3,8}|(rgb|rgba|hsl|hsla)\(\s*[0-9.%\s,/]+\))$/i.test(v)) el.style.setProperty(`--${k}`, v);
  }
  if (b.name) el.dataset.brand = b.name;
}

export function mount(root: HTMLElement, options: DisplayOptions): Display {
  void askEmbedder();
  const canvas = h('canvas', { 'aria-hidden': 'true' }) as HTMLCanvasElement;
  const talk = h('button', { class: 'face', 'aria-label': 'Talk', onclick: () => options.onTalk?.() }, canvas);
  const page = h('div', { class: 'page-area', 'aria-live': 'polite' });
  const caption = h('p', { class: 'caption-line', 'aria-live': 'polite' });
  const dot = h('span', { class: 'link', role: 'status', 'aria-label': 'Not connected' });
  // a question asked while a skill's page is shown: in a speech bubble from the face, over the page (display.css)
  const askOver = h('div', { class: 'ask-over', 'aria-live': 'assertive' });
  const display = h('div', { class: 'gui1-display resting' }, page, askOver, talk, caption, dot);
  root.append(display);
  const shell = new Shell(display);
  // On a page: a tap where nothing is to be pressed listens, as a tap on the face does (the whole screen is the talk
  // button); a swipe sideways goes back.
  const INTERACTIVE = 'button, a, input, select, textarea, label, iframe, [role=button], [tabindex]';
  let down: { x: number; y: number; t: number; target: EventTarget | null } | null = null;
  // while a finger is on the page, new data waits (a skill that updates often – jamband, each bar – would otherwise
  // swap the button under it, and the tap would never become a click); it is drawn just after the click
  let pressed = false;
  let afterPress = false;
  let pressTimer: ReturnType<typeof setTimeout> | undefined;
  const release = () => {
    if (!pressed) return;
    pressed = false;
    clearTimeout(pressTimer);
    if (afterPress) setTimeout(() => {
      afterPress = false;
      refresh();
    }, 0);
  };
  page.addEventListener('pointerdown', (e) => {
    down = { x: e.clientX, y: e.clientY, t: e.timeStamp, target: e.target };
    pressed = true;
    clearTimeout(pressTimer);
    pressTimer = setTimeout(release, 1500);
  });
  page.addEventListener('pointercancel', release);
  page.addEventListener('pointerup', (e) => {
    const d = down;
    down = null;
    setTimeout(release, 0);
    if (!d) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y, dt = e.timeStamp - d.t;
    if (Math.abs(dx) > 60 && Math.abs(dy) < 40 && dt < 700) {
      // a skill with several pages turns them with the swipe (the pager, below) – it goes back only from its first
      // page, swiped back, or its last, swiped on
      const ns = host ? undefined : state.current;
      const count = ns?.entry?.count ?? 1;
      const to = (ns?.entry?.index ?? 0) + (dx < 0 ? 1 : -1);
      if (count > 1 && to >= 0 && to < count) return;
      return void (host ? closeHost() : options.onBack?.());
    }
    if (Math.hypot(dx, dy) > 12 || dt > 500) return;
    if (d.target instanceof Element && d.target.closest(INTERACTIVE)) return;
    if (host) return; // a host's page (settings, a menu) is read and tapped, not talked to
    options.onTalk?.();
  });
  let fullscreenOn = options.fullscreen !== false;
  // A page in a frame of its own (SYSTEM_html: hygge's scenes) can't pass its taps on; it asks with
  // parent.postMessage({type: "mycroft.mic.listen"}), as ovos-skill-hygge does: listen, and show the face.
  // It can tell its own skill something too, as a template's buttons do: {type: "ovos.gui.event", event, data} (a page of
  // the skill's own only, not a web site shown with SYSTEM_url) – ovos-skill-archive-tv says which channel was chosen.
  const fromFrame = (e: MessageEvent) => {
    const frame = [...page.querySelectorAll('iframe')].find((f) => f.contentWindow === e.source);
    const said = e.data as { type?: string; event?: unknown; data?: unknown } | null;
    if (!frame || !said) return;
    if (said.type === 'ovos.gui.event' && typeof said.event === 'string' && frame.hasAttribute('srcdoc') && shownPage.skill) {
      const data = said.data && typeof said.data === 'object' && !Array.isArray(said.data) ? (said.data as Json) : {};
      return send(interactionFrame(shownPage.skill, said.event, data));
    }
    if (said.type !== 'mycroft.mic.listen') return;
    if (display.classList.contains('fullscreen')) peek();
    options.onTalk?.();
  };
  window.addEventListener('message', fromFrame);
  let peekTimer: ReturnType<typeof setTimeout> | undefined;
  const peek = () => {
    display.classList.add('peek');
    clearTimeout(peekTimer);
    peekTimer = setTimeout(() => display.classList.remove('peek'), PEEK_MS);
  };
  display.addEventListener('pointerdown', () => {
    if (display.classList.contains('fullscreen')) peek();
  }, true);

  const told = new Set<string>();
  const fault = (message: string) => {
    if (told.has(message)) return;
    told.add(message);
    options.onFault?.(message);
  };

  const controller = new FaceController();
  const wanted = options.face ?? 'emkay';
  const view = new FaceView(canvas, controller, bundledFace(wanted) ?? bundledFace('visage')!);
  view.forceStill = options.motion === 'cut';
  let spec: FaceSpec = options.faceSpec ?? { preset: wanted };
  const setFaceSpec = async (next: FaceSpec) => {
    view.face = await buildFace(next, { trustedOrigins: options.trustedOrigins });
    spec = next;
    display.dataset.face = next.preset;
    display.dataset.custom = String(view.face.manifest.name === 'custom');
    view.sync();
    view.draw();
  };
  const setFace = (ref: string) => setFaceSpec({ preset: ref });
  if (options.faceSpec || !bundledFace(wanted)) setFaceSpec(spec).catch((err) => fault(`face ${spec.preset}: ${err.message}`));
  display.dataset.face = view.face.manifest.name;
  const state = new GuiState();
  // Wide screens show the page beside a full face; narrow ones show the face as a badge over the page.
  // wide or narrow by the display's own size (as display.css's container queries), not the window's: the display
  // may sit beside a terminal or an editor in a wide window
  const wide = { matches: false };
  const measure = () => {
    const w = display.clientWidth, h = display.clientHeight;
    const now = w >= 720 && h > 0 && w / h >= 4 / 3;
    if (now !== wide.matches) {
      wide.matches = now;
      refresh();
    }
  };
  if (typeof ResizeObserver === 'function') new ResizeObserver(measure).observe(display);
  let shownKey = '';
  let captionTimer: ReturnType<typeof setTimeout> | undefined;
  const speech = new SpeechPage(options.speech ?? 'long', () => {
    // never a key a screen can have ('' is the empty screen's): the next refresh always draws
    shownKey = '\u0000';
    refresh();
  });

  // a skill's own pages, asked for once each (pageSource)
  const asked = new Set<string>();
  const askPage = (skillId: string, template: string): boolean => {
    const key = `${skillId}/${template}`;
    // a skill's own page comes before a drawing this client brings for it (skills.ts), so it is asked for too –
    // and before a GUI-1 template (a skill can ship web/SYSTEM_image.json for its own picture page, say), once
    if (!options.pageSource || asked.has(key) || template === 'SYSTEM_page') return false;
    asked.add(key);
    options
      .pageSource(skillId, template)
      .then((def) => {
        if (def) registerSkillPage(key, pageTemplate(checkPage(def)));
      })
      .catch((e) => fault(`${key}: its page could not be used (${(e as Error).message})`))
      .finally(() => {
        shownKey = '\u0000';
        refresh();
      });
    return true;
  };

  // A namespace with several pages (GUI-1 `index` / `page_count`): dots to tap, arrows, and a swipe turn them.
  // the screen as the media player (media.ts): OCP's video page shows its <video>
  const media = new MediaService((type, data = {}) => send({ type: 'bus', msg_type: type, data }));
  media.changed = () => {
    shownKey = '\u0000';
    refresh();
  };
  const str = (v: unknown) => (typeof v === 'string' ? v : '');
  // the video in the music player's place for the cover: the same title, seek bar and buttons (skills.ts nowPlaying)
  registerSkillPage('ovos.common_play/OVOSVideoPlayer', (d, ctx) => {
    const title = str(media.meta.title) || str(d.title);
    const artist = str(media.meta.artist) || str(d.artist);
    const button = (label: string, glyph: string, cls: string, onclick: () => void) => h('button', { class: cls, 'aria-label': label, title: label, onclick }, glyph);
    return pageOf(
      'player video',
      h('div', { class: 'now' }, media.el, h('div', { class: 'what' }, h('h1', {}, title || 'Video'), artist && h('p', {}, artist))),
      media.seekBar(),
      h(
        'div',
        { class: 'transport' },
        button('Previous', '⏮', 'flat', () => ctx.send('previous')),
        button(media.playing ? 'Pause' : 'Play', media.playing ? '❚❚' : '▶', 'round', () => media.toggle()),
        button('Next', '⏭', 'flat', () => ctx.send('next')),
        button('Full screen', '⛶', 'flat', () => media.fullscreen()),
      ),
    );
  });
  for (const ev of ['play', 'pause'] as const) media.el.addEventListener(ev, () => media.changed());

  // the face over the bus (face/spec.ts): set, get and the picker, under OVOS' names and visage's
  const faceState = () => ({ ...spec, preset: spec.preset, available: available() });
  const announce = (asked?: string) => {
    const state = faceState();
    for (const ns of ['ovos', 'visage']) send({ type: 'bus', msg_type: `${ns}.face.state`, data: state });
    if (asked) send({ type: 'bus', msg_type: `${asked}.response`, data: state });
  };
  const faceBus = (topic: string, data: Json): boolean => {
    const m = /^(ovos|visage)\.face\.(set|get|picker)$/.exec(topic);
    if (!m) return false;
    if (m[2] === 'picker') options.onFacePicker ? options.onFacePicker() : fault('face picker: this display has none');
    else if (m[2] === 'get') announce(topic);
    else {
      const faults: string[] = [];
      const next = mergeSpec(spec, data, faults);
      if (faults.length) fault(`${topic}: not used: ${faults.join(', ')}`);
      setFaceSpec(next)
        .then(() => {
          options.onFaceChange?.(next);
          announce(topic);
        })
        .catch((err) => {
          fault(`${topic}: ${(err as Error).message}`);
          announce(topic);
        });
    }
    return true;
  };

  // the screen's own settings, as the panel's Screen page asks for them (screen.ts): the host's, or the screen's own
  const own: ScreenStore = {
    get: () => {
      const saved = savedSettings();
      return {
        ...SCREEN_DEFAULTS, ...saved, face: spec.preset,
        faces: available().preset.map((value: string) => ({ value, label: faceLabel(value) })),
      } as ScreenSettings;
    },
    async set(changes) {
      const now = { ...own.get(), ...changes };
      saveSettings(now);
      if (changes.face) await setFace(changes.face).catch((err) => fault(`face ${changes.face}: ${err.message}`));
      if ('speech' in changes) {
        speech.mode = changes.speech ? 'always' : 'off';
        if (!changes.speech) speech.close();
      }
      if ('savers' in changes) {
        fullscreenOn = !!changes.savers;
        refresh();
      }
      bedtime();
    },
  };
  const screenStore = options.screen ?? own;
  const screenBus = (topic: string, data: Json): boolean => {
    if (!topic.startsWith(SCREEN_PREFIX)) return false;
    const what = topic.slice(SCREEN_PREFIX.length);
    const answer = () => send({ type: 'bus', msg_type: `${topic}.response`, data: screenStore.get() });
    if (what === 'get') answer();
    else if (what === 'set') {
      const changes = take(data, screenStore.get().faces.map((f) => f.value));
      void Promise.resolve(Object.keys(changes).length ? screenStore.set(changes) : undefined)
        .catch((err) => fault(`${topic}: ${(err as Error).message}`))
        .then(answer);
    } else return false;
    return true;
  };
  // the night, when the screen keeps its own settings: the face sleeps between sleep_from and sleep_to once nothing
  // has happened for a while and nothing is on the screen; anything heard, said or touched wakes it
  const SLEEP_AFTER = 10 * 60e3;
  let lastAwake = Date.now();
  let slept = false;
  const bedtime = () => {
    if (options.screen) return;
    const s = own.get();
    const asleep = s.sleep && inBedtime(new Date(), s.sleep_from, s.sleep_to) && Date.now() - lastAwake >= SLEEP_AFTER && !display.classList.contains('content');
    if (asleep === slept) return;
    slept = asleep;
    onFrame({ type: 'status', eventName: 'ovos.face.dark', data: { dark: asleep }, sessionId: '' } as unknown as Frame);
  };
  const woke = () => {
    lastAwake = Date.now();
    if (slept) bedtime();
  };
  if (!options.screen) {
    const saved = savedSettings();
    if (typeof saved.speech === 'boolean' && options.speech === undefined) speech.mode = saved.speech ? 'always' : 'off';
    if (typeof saved.savers === 'boolean' && options.fullscreen === undefined) fullscreenOn = saved.savers;
    for (const ev of ['pointerdown', 'keydown'] as const) display.addEventListener(ev, woke, { passive: true });
    setInterval(bedtime, 30e3);
  }

  const turn = (skillId: string, to: number) => send(focusFrame(skillId, to));
  const pager = (skillId: string, index: number, count: number) =>
    h(
      'nav',
      { class: 'pager', 'aria-label': 'Pages' },
      h('button', { class: 'turn', 'aria-label': 'Previous page', disabled: index === 0, onclick: () => turn(skillId, index - 1) }, '‹'),
      ...Array.from({ length: count }, (_, i) =>
        h('button', { class: i === index ? 'dot on' : 'dot', 'aria-label': `Page ${i + 1} of ${count}`, 'aria-current': i === index && 'page', onclick: () => turn(skillId, i) }),
      ),
      h('button', { class: 'turn', 'aria-label': 'Next page', disabled: index === count - 1, onclick: () => turn(skillId, index + 1) }, '›'),
    );
  let swipeFrom: [number, number] | null = null;
  page.addEventListener('pointerdown', (e) => {
    const t = e.target as HTMLElement;
    swipeFrom = t.closest('input, textarea, select, iframe, .queue, [data-noswipe]') ? null : [e.clientX, e.clientY];
  });
  page.addEventListener('pointerup', (e) => {
    const ns = state.current;
    if (!swipeFrom || !ns?.entry || ns.entry.count < 2) return;
    const dx = e.clientX - swipeFrom[0];
    const dy = e.clientY - swipeFrom[1];
    swipeFrom = null;
    if (Math.abs(dx) < 60 || Math.abs(dy) > Math.abs(dx) * 0.6) return;
    const to = ns.entry.index + (dx < 0 ? 1 : -1);
    if (to >= 0 && to < ns.entry.count) turn(ns.skillId, to);
  });

  // A spoken question (`speak` with expect_response: get_response, ask_yesno …) while a skill's page is on the screen
  // comes in a speech bubble over it, so it is plain that Emkay waits for an answer; what the skill writes stays on
  // its page. Without a page the speech page shows it already; on the page word for word, it is not shown twice.
  let question = '';
  /** The bubble over the page holds a line said, not a question: it goes a while after the line has been said. */
  let lineOnly = false;
  let askTimer: ReturnType<typeof setTimeout> | undefined;
  /** A page that leaves room for the face's bubble (a framed picture, pictures to choose from): all that is said shows in it. */
  const bubblesOver = () => (page.firstElementChild as HTMLElement | null)?.dataset?.bubbles !== undefined;
  /** The line said last: a page that leaves room for the bubble and comes up while it is said (or just after) shows it. */
  let lastLine = { text: '', said: -Infinity, speaking: false, ended: -Infinity };
  /** A skill that speaks first and shows its picture after (Bricks): the line still comes in the bubble over it. */
  const lineSoFar = () => {
    const now = performance.now();
    if (!lastLine.text || askOver.childElementCount) return;
    const recent = lastLine.speaking || now - lastLine.said < 4000 || now - lastLine.ended < LINGER_MS;
    if (!recent) return;
    question = lastLine.text;
    lineOnly = true;
    showAsk();
    if (!lastLine.speaking && Number.isFinite(lastLine.ended)) {
      clearTimeout(askTimer);
      askTimer = setTimeout(closeAsk, Math.max(1000, LINGER_MS - (now - lastLine.ended)));
    }
  };
  const plain = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const closeAsk = () => {
    question = '';
    clearTimeout(askTimer);
    if (!askOver.childElementCount) return;
    askOver.replaceChildren();
    askOver.classList.remove('on');
  };
  const showAsk = () => {
    const shown = page.firstElementChild;
    const text = question;
    clearTimeout(askTimer);
    if (!text || !shown || shown === speech.el || speech.mode === 'off') return;
    // on the page word for word – its text, or the words of a picture made of words (a teacher's board)
    const says = [shown.textContent ?? '', ...[...shown.querySelectorAll<HTMLElement>('[data-says]')].map((e) => e.dataset.says ?? ''), (shown as HTMLElement).dataset?.says ?? ''];
    if (plain(says.join(' ')).includes(plain(text))) return;
    const bubble = h('div', { class: 'bubble', role: 'status', onclick: () => closeAsk() }, h('p', { class: text.length <= 70 ? 'line q short' : 'line q' }, text));
    askOver.replaceChildren(bubble);
    askOver.classList.add('on');
    // nobody answered: it goes after a while (a skill that waits longer asks again)
    askTimer = setTimeout(closeAsk, 45000);
  };
  askOver.addEventListener('pointerdown', (e) => e.stopPropagation());

  // A page of the host's own – a settings page, a menu – shown as a skill's page is, the face as the badge, with ×
  // at the top. It stays over the skills' pages until it is closed (×, a swipe, closeHostPage); then the screen
  // shows what it would have.
  let host: { id: string; el: HTMLElement; onClose?: () => void; n: number } | null = null;
  // each host page shown gets its own number: shown again with the same id, it is drawn anew (not kept as the same page)
  let hostShown = 0;
  /** When the host's page was last tapped: a skill's page that comes soon after was asked for there. */
  let hostTapped = -Infinity;
  const ASKED_FROM_HOST_MS = 15000;
  const closeHost = () => {
    if (!host) return;
    const was = host;
    host = null;
    refresh();
    was.onClose?.();
  };
  const showHost = (el: HTMLElement, opts: { id?: string; title?: string; closeLabel?: string; onClose?: () => void; backLabel?: string; onBack?: () => void } = {}) => {
    const x = h('button', { class: 'host-x', 'aria-label': opts.closeLabel ?? 'Close', onclick: () => closeHost() }, '×');
    // ‹ back to where it was opened from (a menu): the host says where; × closes it all
    const back = opts.onBack ? h('button', { class: 'host-back', 'aria-label': opts.backLabel ?? 'Back', onclick: () => opts.onBack!() }, '‹') : null;
    const head = h('div', { class: 'host-head' }, ...(back ? [back] : []), opts.title ? h('h1', {}, opts.title) : h('span'), x);
    const wrap = h('section', { class: 'page host-page', 'data-noswipe': '' }, head, el);
    // a tap on it (a button: "Start on the device") may start a skill, whose own page should then show
    wrap.addEventListener('pointerdown', () => (hostTapped = performance.now()), { capture: true });
    const was = host;
    host = { id: opts.id ?? 'host', el: wrap, onClose: opts.onClose, n: ++hostShown };
    refresh();
    if (was && was.onClose && was.id !== host.id) was.onClose();
    return closeHost;
  };

  let shownPage = { id: '', skill: '', index: 0 };
  // new data for the page on the screen comes often and a few keys at a time (self.gui["a"] = …; self.gui["b"] = …):
  // drawn at most every DATA_MS, the last data winning
  const DATA_MS = 50;
  let drawnAt = 0;
  let dataTimer: ReturnType<typeof setTimeout> | undefined;
  const refresh = () => {
    const hadFirst = page.firstElementChild;
    // the same page with new data: drawn in place, without coming in anew
    let samePage = false;
    const ns = state.current;
    const asPage = !host && ns && ns.template && !FACE_TEMPLATES.has(ns.template);
    const key = host ? `host|${host.id}|${host.n}` : (ns ? `${ns.skillId}|${ns.template}|${ns.entry?.index ?? 0}/${ns.entry?.count ?? 1}|${JSON.stringify(ns.data)}` : '') + (speech.open ? '|speech' : '');
    // a slider on the page is being dragged (the player's seek bar): the new data waits until it is let go
    const held = page.querySelector('.page[data-hold="1"]');
    if (key !== shownKey && held) {
      held.addEventListener('pointerup', () => refresh(), { once: true });
      held.addEventListener('change', () => refresh(), { once: true });
    }
    const pageNow = ns && asPage ? `${ns.skillId}|${ns.template}|${ns.entry?.index ?? 0}` : '';
    const dataOnly = key !== shownKey && !!pageNow && hadFirst !== null && hadFirst !== speech.el && pageNow === `${shownPage.id}|${shownPage.index}`;
    if (key !== shownKey && !held && pressed) {
      afterPress = true;
      return;
    }
    if (dataOnly && !held && performance.now() - drawnAt < DATA_MS) {
      clearTimeout(dataTimer);
      dataTimer = setTimeout(refresh, DATA_MS);
      return;
    }
    if (key !== shownKey && !held) {
      shownKey = key;
      clearTimeout(dataTimer);
      drawnAt = performance.now();
      // a skill's own page is being fetched: the face stays until it is here
      if (asPage && askPage(ns.skillId, ns.template!)) return;
      const el = host ? host.el :
        asPage &&
        render(ns.template!, ns.data, {
          send: (event, data = {}) => send(interactionFrame(ns.skillId, event, data)),
          fault: (m) => fault(`${ns.template}: ${m}`),
        }, ns.skillId);
      if (asPage && !el) fault(`${ns.template}: not a template this display renders; declined`);
      if (el) speech.close();
      if (el && !host && ns?.entry && ns.entry.count > 1) el.append(pager(ns.skillId, ns.entry.index, ns.entry.count));
      // a new page comes in softly; a page turned slides in from its side; new data on the same page just shows
      const pageId = host ? `host|${host.id}` : ns && el ? `${ns.skillId}|${ns.template}` : '';
      const index = ns?.entry?.index ?? 0;
      const turned = el && ns && hadFirst && ns.skillId === shownPage.skill && (ns.entry?.count ?? 1) > 1 && index !== shownPage.index;
      if (turned) el.classList.add(index > shownPage.index ? 'turn-next' : 'turn-prev');
      samePage = !!el && dataOnly && !turned;
      // another page (or none): a question asked over the last one goes with it
      if (pageId !== shownPage.id || !el) closeAsk();
      shownPage = { id: pageId, skill: ns?.skillId ?? '', index };
      const next = el ? [el] : speech.open ? [speech.el] : [];
      // the last page fades out where it was, while the face grows back
      if (!next.length && page.childElementCount && !page.querySelector('iframe') && moves()) leave();
      // where the page was scrolled to stays, when only its data changed
      const scrolled = samePage && hadFirst instanceof HTMLElement ? hadFirst.scrollTop : 0;
      page.replaceChildren(...next);
      if (scrolled && el) el.scrollTop = scrolled;
      // choices shown as pictures: their question goes in the face's own bubble over them (templates.ts pictures)
      if (el && el.dataset.ask && !samePage) {
        question = el.dataset.ask;
        lineOnly = false;
        showAsk();
      } else if (el && el.dataset.bubbles !== undefined && !samePage) lineSoFar();
      if (ns?.template === 'SYSTEM_face') controller.sleeping = Boolean(ns.data.sleeping);
    }
    const content = page.childElementCount > 0;
    const before = talk.getBoundingClientRect();
    const hadContent = display.classList.contains('content');
    const full = content && !host && !!ns && fullscreenOn && (ns.data.fullscreen === true || SCREENSAVERS.has(ns.skillId));
    display.classList.toggle('fullscreen', full);
    if (!full) display.classList.remove('peek');
    display.classList.toggle('content', content);
    display.classList.toggle('speaking-page', content && page.firstElementChild === speech.el);
    display.classList.toggle('resting', !content);
    if (content !== hadContent && !full && moves()) move(before, content);
    else if (moving && content === hadContent) view.sync(); // gliding: it becomes the badge when it is there
    else {
      badge(content && !wide.matches);
      view.sync();
      view.draw();
    }
    if (content && page.firstElementChild !== hadFirst && !samePage && !full && moves()) {
      // the page comes in softly, a little after the face has started on its way
      page.animate([{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }], {
        duration: 320, delay: hadContent ? 0 : 140, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards',
      });
    }
  };

  const leave = () => {
    const ghost = page.cloneNode(true) as HTMLElement;
    const at = getComputedStyle(page);
    ghost.classList.add('leaving');
    ghost.removeAttribute('aria-live');
    Object.assign(ghost.style, { display: 'block', left: at.left, right: at.right, top: at.top, bottom: at.bottom, pointerEvents: 'none' });
    page.after(ghost);
    const out = ghost.animate([{ opacity: 1 }, { opacity: 0, transform: 'translateY(10px)' }], { duration: 240, easing: 'ease-in' });
    out.onfinish = out.oncancel = () => ghost.remove();
  };

  // The face moves between full size and its place beside or over a page (FLIP): it keeps its round shape and
  // glides, and only turns into the badge when it is there. Reduced motion and motion 'cut' jump, as before.
  /** The face as the badge or full size; the display says which (data-badge), for a host's checks. */
  const badge = (on: boolean) => {
    view.compact = on;
    display.dataset.badge = String(on);
  };
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const moves = () => !view.forceStill && !reduced.matches && typeof talk.animate === 'function';
  let moving: Animation | null = null;
  const move = (from: DOMRect, toContent: boolean) => {
    moving?.cancel();
    const to = talk.getBoundingClientRect();
    const size = (r: DOMRect) => Math.min(r.width, r.height);
    const centre = (r: DOMRect) => [r.left + r.width / 2, r.top + r.height / 2];
    if (!from.width || !to.width) {
      badge(toContent && !wide.matches);
      view.sync();
      view.draw();
      return;
    }
    const [fx, fy] = centre(from), [tx, ty] = centre(to);
    const easing = 'cubic-bezier(.3,.7,.2,1)';
    if (toContent) {
      // shrinking: the full face stays as it is drawn and is scaled down into the new place, then becomes the badge
      talk.classList.add('holding');
      const held = talk.getBoundingClientRect();
      const [hx, hy] = centre(held);
      const s = size(to) / size(held);
      const anim = talk.animate([{ transform: 'none' }, { transform: `translate(${tx - hx}px, ${ty - hy}px) scale(${s})` }], { duration: 420, easing });
      moving = anim;
      // a cancel comes later than the grow that cancelled it: only the glide still going decides, and from what is
      // on the screen now, so a page shown and gone in a moment never leaves the badge drawn full size
      anim.onfinish = anim.oncancel = () => {
        if (moving !== anim) return;
        talk.classList.remove('holding');
        badge(display.classList.contains('content') && !wide.matches);
        view.sync();
        view.draw();
        moving = null;
      };
    } else {
      // growing: the badge's place is where the full face starts from
      talk.classList.remove('holding');
      badge(false);
      view.sync();
      view.draw();
      const s = size(from) / size(to);
      const anim = talk.animate([{ transform: `translate(${fx - tx}px, ${fy - ty}px) scale(${s})` }, { transform: 'none' }], { duration: 420, easing });
      moving = anim;
      anim.onfinish = anim.oncancel = () => {
        if (moving === anim) moving = null;
      };
    }
  };

  const attention = new Attention(controller, () => {
    display.dataset.mode = controller.mode;
    view.sync();
  });

  const send = (frame: Json) => {
    if (client.send(frame)) options.onSent?.(frame);
    else fault('not connected; the answer was not sent');
  };

  const busListeners = new Set<(topic: string, data: Json) => void>();
  const onFrame = (frame: Frame) => {
    state.apply(frame);
    if (frame.type === 'status') for (const fn of busListeners) {
      try {
        fn(frame.eventName, frame.data);
      } catch (e) {
        console.warn('[gui-web] a bus listener failed', e);
      }
    }
    // a skill shows its page right after a button on the host's page was tapped (Start on the device): the
    // host's page steps aside, so what was started is seen; a skill's page on its own never covers it
    if (host && frame.type === 'template' && performance.now() - hostTapped < ASKED_FROM_HOST_MS) closeHost();
    if (frame.type === 'status') {
      if (media.handle(frame.eventName, frame.data)) return;
      if (faceBus(frame.eventName, frame.data)) return;
      if (screenBus(frame.eventName, frame.data)) return;
      if (/^(recognizer_loop:|speak$|ovos\.utterance|mycroft\.audio\.|ovos\.common_play\.)/.test(frame.eventName)) woke();
      attention.handle(frame.eventName, frame.data);
      const role = statusRole(frame.eventName);
      const spoken = role === 'thinkEnd' && frame.eventName.endsWith('speak') && typeof frame.data.utterance === 'string';
      if (spoken) speech.said(frame.data.utterance as string);
      else if (role === 'speakStart') speech.started();
      else if (role === 'visemes') speech.timing(frame.data.visemes);
      else if (role === 'speakEnd') speech.ended();
      // a skill that wants its face seen big says so (`show`): a bubble that is only lingering goes
      else if (role === 'expression' && frame.data.show === true) speech.faceWanted();
      else if (role === 'listenStart' || role === 'thinkStart' || role === 'stopped') speech.close();
      // a question over the page: shown when its audio starts (or soon, if no audio says so); any other line, an
      // answer heard, or stop takes it away
      // the question the bubble already shows (pictures to choose from, then the skill asks it aloud): it stays
      if (spoken) lastLine = { text: (frame.data.utterance as string).trim(), said: performance.now(), speaking: false, ended: -Infinity };
      else if (role === 'speakStart') lastLine.speaking = true;
      else if (role === 'speakEnd') lastLine = { ...lastLine, speaking: false, ended: performance.now() };
      else if (role === 'listenStart' || role === 'thinkStart' || role === 'stopped') lastLine = { ...lastLine, text: '' };
      const same = spoken && askOver.childElementCount > 0 && plain(question) === plain(frame.data.utterance as string);
      if (same) lineOnly = lineOnly && frame.data.expect_response !== true;
      else if (spoken) {
        closeAsk();
        const asks = frame.data.expect_response === true;
        // a question over any page; over a page that leaves room for it, every line said
        if (asks || bubblesOver()) {
          question = (frame.data.utterance as string).trim();
          lineOnly = !asks;
          askTimer = setTimeout(showAsk, 1500);
        }
      } else if (role === 'speakStart' && question && !askOver.childElementCount) showAsk();
      else if (role === 'speakEnd' && lineOnly && askOver.childElementCount) {
        clearTimeout(askTimer);
        askTimer = setTimeout(closeAsk, LINGER_MS);
      } else if (role === 'thinkStart' || role === 'stopped') closeAsk();
      if (options.captions !== false && frame.eventName === 'ovos.utterance.speak' && typeof frame.data.utterance === 'string') {
        caption.textContent = frame.data.utterance;
        clearTimeout(captionTimer);
        captionTimer = setTimeout(() => (caption.textContent = ''), 6000);
      }
      return;
    }
    refresh();
    // A touch on the page keeps the namespace from timing out (gui.page.focus on the active entry).
    const ns = state.current;
    if (frame.type === 'template' && ns?.entry) page.onpointerdown = () => send(focusFrame(ns.skillId, ns.entry!.index));
  };

  const client = new Gui1Client(options.transport, {
    sessionId: options.sessionId,
    onFrame,
    onFault: fault,
    onStatus: (up) => {
      dot.classList.toggle('up', up);
      dot.setAttribute('aria-label', up ? 'Connected' : 'Not connected');
    },
  });
  void client.connect();
  refresh();

  return {
    client,
    state,
    face: controller,
    setFace,
    setFaceSpec,
    get faceSpec() {
      return spec;
    },
    shell,
    onBus(fn) {
      busListeners.add(fn);
      return () => void busListeners.delete(fn);
    },
    sendBus: (type, data = {}) => {
      const frame = { type: 'bus', msg_type: type, data };
      const sent = client.send(frame);
      if (sent) options.onSent?.(frame);
      return sent;
    },
    brand(b) {
      applyBrand(display, b);
    },
    setMotion: (motion: 'full' | 'cut') => {
      view.forceStill = motion === 'cut';
      view.sync();
    },
    setSpeech: (mode: SpeechMode) => {
      speech.mode = mode;
      if (mode === 'off') speech.close();
    },
    setFullscreen: (on: boolean) => {
      fullscreenOn = on;
      refresh();
    },
    /** Show a page of the host's own (a settings page, a panel page) as a skill's page is, with × at the top. */
    showPage: showHost,
    /** Close the host's page, if one is shown. */
    closePage: closeHost,
    /** The id of the host's page on the screen, or null. */
    get hostPage() {
      return host?.id ?? null;
    },
    stop: () => {
      client.stop();
      shell.stop();
      window.removeEventListener('message', fromFrame);
      display.remove();
    },
  };
}
