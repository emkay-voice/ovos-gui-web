/**
 * The screen as OVOS' media player, as mycroft-gui is one: ovos-media's GUI backends (ovos-media-plugin-qt5: video,
 * and audio when it is chosen) send `gui.player.media.service.play` {track, mime} and pause / resume / stop, and the
 * screen plays the track itself and says what happened – `…sync.status` {state: PlayerState} and
 * `…current.media.status` {status: MediaState} – and asks for the title (`…get.meta`, answered by `…set.meta`).
 * One <video> element plays it, kept across redraws, and OCP's OVOSVideoPlayer page shows it.
 */
import type { Json } from './gui1/frames';
import { clock } from './skills';

export const MEDIA_PREFIX = 'gui.player.media.service.';
const PLAYER = { STOPPED: 0, PLAYING: 1, PAUSED: 2 };
const MEDIA = { LOADING: 2, LOADED: 3, STALLED: 4, BUFFERING: 5, END: 7, INVALID: 8 };

/** play(), whose refusal (no tap yet, say) is not an error here: the page's controls are there to start it. */
const play = (v: HTMLMediaElement) => {
  try {
    void v.play()?.catch(() => {});
  } catch {
    /* not playable here */
  }
};

export class MediaService {
  readonly el: HTMLVideoElement;
  meta: Json = {};
  /** Something to redraw: the title came, or it started or stopped. */
  changed: () => void = () => {};
  private stopping = false;
  /** It should play: asked to, and not paused or stopped since. */
  private wanted = false;

  private whenBack(tries = 0): void {
    if (!this.wanted || this.stopping) return;
    if (this.el.isConnected) return play(this.el);
    // gone for good (the page closed): a few seconds, then it stays paused
    if (tries < 120) setTimeout(() => this.whenBack(tries + 1), 50);
    else {
      this.wanted = false;
      this.emit(MEDIA_PREFIX + 'sync.status', { state: PLAYER.PAUSED });
    }
  }

  constructor(private readonly emit: (type: string, data?: Json) => void) {
    const v = document.createElement('video');
    v.className = 'media';
    v.playsInline = true;
    // the page's own seek bar and buttons, as the music player's (display.ts): a tap on the picture plays or pauses
    v.controls = false;
    v.addEventListener('click', () => this.toggle());
    v.addEventListener('timeupdate', () => this.tick());
    v.addEventListener('durationchange', () => this.changed());
    v.preload = 'auto';
    this.el = v;
    const state = (s: number) => emit(MEDIA_PREFIX + 'sync.status', { state: s });
    const media = (s: number) => emit(MEDIA_PREFIX + 'current.media.status', { status: s });
    v.addEventListener('loadstart', () => media(MEDIA.LOADING));
    v.addEventListener('loadeddata', () => media(MEDIA.LOADED));
    v.addEventListener('waiting', () => media(MEDIA.BUFFERING));
    v.addEventListener('stalled', () => media(MEDIA.STALLED));
    v.addEventListener('playing', () => {
      state(PLAYER.PLAYING);
      this.changed();
    });
    // the page's own controls pause it too: OCP hears it either way. But a redraw takes the element off the page a
    // moment, and the browser pauses it for that: not a pause anyone asked for, so it plays on when it is back.
    v.addEventListener('pause', () => {
      if (this.stopping || v.ended) return;
      if (!v.isConnected && this.wanted) return this.whenBack();
      this.wanted = false;
      state(PLAYER.PAUSED);
    });
    v.addEventListener('ended', () => {
      media(MEDIA.END);
      state(PLAYER.STOPPED);
      this.changed();
    });
    v.addEventListener('error', () => {
      if (v.getAttribute('src')) media(MEDIA.INVALID);
    });
  }

  get playing(): boolean {
    return !!this.el.getAttribute('src') && !this.el.paused && !this.el.ended;
  }

  /** A status frame: true when it was for the player. */
  handle(topic: string, data: Json): boolean {
    if (!topic.startsWith(MEDIA_PREFIX)) return false;
    const v = this.el;
    switch (topic.slice(MEDIA_PREFIX.length)) {
      case 'play':
        if (typeof data.track !== 'string' || !/^(https?|blob|data):/i.test(data.track)) {
          this.emit(MEDIA_PREFIX + 'current.media.status', { status: MEDIA.INVALID });
          break;
        }
        this.meta = {};
        this.stopping = false;
        v.src = data.track;
        v.loop = data.repeat === true;
        this.wanted = true;
        play(v);
        this.emit(MEDIA_PREFIX + 'get.meta');
        this.changed();
        break;
      case 'pause':
        this.wanted = false;
        v.pause();
        break;
      case 'resume':
        this.wanted = true;
        play(v);
        break;
      case 'stop':
        this.stopping = true;
        this.wanted = false;
        v.pause();
        v.removeAttribute('src');
        v.load();
        this.emit(MEDIA_PREFIX + 'sync.status', { state: PLAYER.STOPPED });
        this.changed();
        break;
      case 'set.meta':
        this.meta = data;
        this.changed();
        break;
    }
    return true;
  }

  /** The seek bar drawn last: kept moving by the video itself, not by redraws. */
  private bar?: { input: HTMLInputElement; now: HTMLElement };

  private tick(): void {
    const b = this.bar;
    if (!b || !b.input.isConnected || b.input.dataset.drag) return;
    const at = this.el.currentTime * 1000;
    b.input.value = String(at);
    b.input.style.setProperty('--done', `${(at / Number(b.input.max)) * 100}%`);
    b.now.textContent = clock(at);
  }

  /** The seek bar for the page (the music player's look): false while the length is not known (a stream, say). */
  seekBar(): HTMLElement | false {
    const length = this.el.duration * 1000;
    if (!Number.isFinite(length) || length <= 0) return false;
    const at = this.el.currentTime * 1000;
    const now = document.createElement('span');
    now.className = 'time';
    now.textContent = clock(at);
    const input = document.createElement('input');
    Object.assign(input, { type: 'range', min: '0', max: String(length), step: '1000', value: String(at) });
    input.setAttribute('aria-label', 'Position');
    input.style.setProperty('--done', `${(at / length) * 100}%`);
    const hold = (on: boolean) => {
      input.dataset.drag = on ? '1' : '';
      const page = input.closest('.page') as HTMLElement | null;
      if (page) page.dataset.hold = on ? '1' : '';
    };
    input.addEventListener('pointerdown', () => hold(true));
    input.addEventListener('pointerup', () => hold(false));
    input.addEventListener('pointercancel', () => hold(false));
    input.addEventListener('input', () => {
      now.textContent = clock(Number(input.value));
      input.style.setProperty('--done', `${(Number(input.value) / length) * 100}%`);
    });
    input.addEventListener('change', () => {
      hold(false);
      this.el.currentTime = Number(input.value) / 1000;
    });
    const end = document.createElement('span');
    end.className = 'time';
    end.textContent = clock(length);
    const seek = document.createElement('div');
    seek.className = 'seek';
    seek.append(now, input, end);
    this.bar = { input, now };
    return seek;
  }

  /** The whole screen for the picture, where the browser lets it. */
  fullscreen(): void {
    try {
      void this.el.requestFullscreen?.()?.catch(() => {});
    } catch {
      /* not here */
    }
  }

  toggle(): void {
    if (this.el.paused) {
      this.wanted = true;
      play(this.el);
    } else {
      this.wanted = false;
      this.el.pause();
    }
  }
}
