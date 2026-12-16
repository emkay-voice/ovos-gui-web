/**
 * The screen as OVOS' media player, as mycroft-gui is one: ovos-media's GUI backends (ovos-media-plugin-qt5: video,
 * and audio when it is chosen) send `gui.player.media.service.play` {track, mime} and pause / resume / stop, and the
 * screen plays the track itself and says what happened – `…sync.status` {state: PlayerState} and
 * `…current.media.status` {status: MediaState} – and asks for the title (`…get.meta`, answered by `…set.meta`).
 * One <video> element plays it, kept across redraws, and OCP's OVOSVideoPlayer page shows it.
 */
import type { Json } from './gui1/frames';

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

  constructor(private readonly emit: (type: string, data?: Json) => void) {
    const v = document.createElement('video');
    v.className = 'media';
    v.playsInline = true;
    v.controls = true;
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
    // the page's own controls pause it too: OCP hears it either way
    v.addEventListener('pause', () => {
      if (!this.stopping && !v.ended) state(PLAYER.PAUSED);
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
        play(v);
        this.emit(MEDIA_PREFIX + 'get.meta');
        this.changed();
        break;
      case 'pause':
        v.pause();
        break;
      case 'resume':
        play(v);
        break;
      case 'stop':
        this.stopping = true;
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

  toggle(): void {
    if (this.el.paused) play(this.el);
    else this.el.pause();
  }
}
