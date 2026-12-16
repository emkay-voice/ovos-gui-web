/**
 * Pages of the skills OVOS ships with, drawn here because their QML pages are not GUI-1 templates: the clock and
 * date of ovos-skill-date-time, the weather pages of ovos-skill-weather, the timers, alarms and lists of
 * ovos-skill-alerts, and OCP's player. Keyed `<skill_id>/<page>` and reading the same session data the QML pages
 * read, as ovos-gui-visage's lib/pages/router.dart does.
 */
import type { Json } from './gui1/frames';
import { everySecond, h, imageSrc, page, type Template, type TemplateContext } from './templates';

const str = (v: unknown): string => (v === undefined || v === null ? '' : String(v));
const blank = (v: unknown) => v === undefined || v === null || v === '' || v === 'None';
const MISSING = '–';

/** ovos-skill-weather sends numbers in the device's locale ("21,5"). */
function num(v: unknown): number | null {
  if (blank(v)) return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const t = String(v).trim();
  const n = Number(/^-?\d+,\d+$/.test(t) ? t.replace(',', '.') : t);
  return Number.isFinite(n) ? n : null;
}
const degrees = (v: unknown) => (num(v) === null ? MISSING : `${Math.round(num(v)!)}°`);
const percent = (v: unknown) => (num(v) === null ? MISSING : `${Math.round(num(v)!)}%`);

/** The skill's weatherCode (WeatherDelegate.qml): 0 clear day, 1 clear night, 2-7 clouds, 8-11 rain, 12-13 storm, 14-15 snow, 16-17 mist. */
const WEATHER = ['☀️', '🌙', '🌤️', '🌤️', '☁️', '☁️', '⛅', '⛅', '🌦️', '🌦️', '🌧️', '🌧️', '⛈️', '⛈️', '🌨️', '❄️', '🌫️', '🌫️'];
export const weatherIcon = (code: unknown) => {
  const i = num(code);
  return i !== null && i >= 0 && i < WEATHER.length ? WEATHER[Math.trunc(i)] : '☁️';
};

const icon = (code: unknown) => h('span', { class: 'icon', 'aria-hidden': 'true' }, weatherIcon(code));
const chip = (value: string, label: string) => h('li', {}, h('strong', {}, value), h('span', {}, label));
const where = (d: Json) => !blank(d.weatherLocation) && h('p', { class: 'muted' }, str(d.weatherLocation));

/** "12:15 PM" with an empty ampm_string on 12-hour installs: the suffix goes on its own line. */
export function timeParts(d: Json): { time: string; ampm: string } {
  const time = str(d.time_string).trim();
  const ampm = str(d.ampm_string).trim();
  const m = !ampm && /^(.*?)\s*([AaPp][Mm])$/.exec(time);
  return m ? { time: m[1], ampm: m[2].toUpperCase() } : { time, ampm };
}

function weatherNow(single: boolean): Template {
  return (d) => {
    const chips = single
      ? [chip(degrees(d.lowTemperature), 'low'), chip(percent(d.chanceOfPrecipitation), 'rain'), chip(percent(d.humidity), 'humidity')]
      : [chip(degrees(d.highTemperature), 'high'), chip(degrees(d.lowTemperature), 'low'), chip(percent(d.chanceOfPrecipitation), 'rain')];
    const wind = num(d.windSpeed);
    return page(
      'weather skill',
      h('h1', {}, str(single ? d.weatherDate : d.currentTimezone)),
      where(d),
      h('div', { class: 'now' }, icon(d.weatherCode), h('span', { class: 'big' }, degrees(single ? d.highTemperature : d.currentTemperature))),
      h('ul', { class: 'chips' }, ...chips),
      wind !== null && h('p', { class: 'muted' }, [!single && !blank(d.humidity) ? `humidity ${percent(d.humidity)}` : '', `wind ${Math.round(wind)}`].filter(Boolean).join(' · ')),
    );
  };
}

function forecast(hourly: boolean): Template {
  return (d) => {
    const source = (hourly ? d.hourlyForecast : d.forecast) as Json | undefined;
    const raw = source && typeof source === 'object' ? source[hourly ? 'hours' : 'all'] : undefined;
    const items = (Array.isArray(raw) ? raw : []).filter((x): x is Json => !!x && typeof x === 'object');
    return page(
      'weather skill',
      hourly && !blank(d.currentTimezone) && h('h1', {}, str(d.currentTimezone)),
      where(d),
      h(
        'ul',
        { class: 'forecast' },
        ...items.map((it) =>
          h(
            'li',
            {},
            h('span', { class: 'label' }, str(hourly ? it.time : it.date)),
            icon(it.weatherCondition),
            h('strong', {}, degrees(hourly ? it.temperature : it.highTemperature)),
            h('span', { class: 'muted' }, hourly ? percent(it.precipitation) : degrees(it.lowTemperature)),
          ),
        ),
      ),
    );
  };
}

/** ovos-skill-alerts' timeDelta: "[d days, ]h:mm:ss" or "mm:ss". */
export function parseDelta(v: unknown): number | null {
  const m = /^(?:(\d+)\s+days?,\s*)?(\d+(?::\d+){0,2})$/.exec(str(v).trim());
  if (!m) return null;
  const p = [0, 0, 0, ...m[2].split(':').map(Number)].slice(-3);
  return Number(m[1] ?? 0) * 86400 + p[0] * 3600 + p[1] * 60 + p[2];
}

/** A cover that fails to load becomes the plain note, not a broken picture. */
function withFallback(img: HTMLImageElement): HTMLElement {
  img.addEventListener('error', () => img.replaceWith(h('div', { class: 'cover' }, '♪')), { once: true });
  return img;
}

/** "3:07" from milliseconds; "1:02:03" past the hour. */
export function clock(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  const hms = [Math.floor(s / 3600), Math.floor((s % 3600) / 60), s % 60];
  return hms[0] ? `${hms[0]}:${String(hms[1]).padStart(2, '0')}:${String(hms[2]).padStart(2, '0')}` : `${hms[1]}:${String(hms[2]).padStart(2, '0')}`;
}

/** While a slider on a page is dragged, the page is not drawn anew (display.ts): the drag is not lost. */
const holdWhileDragged = (input: HTMLInputElement) => {
  const hold = (on: boolean) => {
    const pageEl = input.closest('.page') as HTMLElement | null;
    if (pageEl) pageEl.dataset.hold = on ? '1' : '';
  };
  input.addEventListener('pointerdown', () => hold(true));
  input.addEventListener('pointerup', () => hold(false));
  input.addEventListener('pointercancel', () => hold(false));
  input.addEventListener('change', () => hold(false));
};

/** Line icons in the ink colour (emoji draw in their own colours and sizes). */
const ICONS: Record<string, string> = {
  shuffle: '<path d="M3 7h3.5c2 0 3 1 4.2 3l2.6 4c1.2 2 2.2 3 4.2 3H21M3 17h3.5c2 0 3-1 4-2.5M13.5 9.5c1-1.5 2-2.5 4-2.5H21M18 4l3 3-3 3M18 14l3 3-3 3"/>',
  repeat: '<path d="M4 11V9a2 2 0 0 1 2-2h13M16 4l3 3-3 3M20 13v2a2 2 0 0 1-2 2H5M8 20l-3-3 3-3"/>',
  quiet: '<path d="M4 9h4l5-4v14l-5-4H4z"/>',
  loud: '<path d="M4 9h4l5-4v14l-5-4H4zM16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11"/>',
};
const lineIcon = (name: string, badge = '') => {
  const el = h('span', { class: 'icon', 'aria-hidden': 'true' });
  el.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS[name]}</svg>${badge ? `<b>${badge}</b>` : ''}`;
  return el;
};

/**
 * OCP's player (OVOSSyncPlayer, as ovos-media's and Emkay's now-playing fill it): the cover, what plays, a seek bar
 * to drag, previous / play-pause / next, shuffle and repeat, the volume, and the queue to pick from. The buttons send
 * what OCP's own QML sends, which ovos-media answers: previous, next, pause, resume, seek {seekValue: ms},
 * shuffle.toggle, repeat.toggle, and play {media, playlist} for an entry of the queue. The volume goes to the
 * host as `volume.set` {percent} (Emkay turns it into mycroft.volume.set; volume shows only when the host gives one).
 */
const nowPlaying: Template = (d, ctx) => {
  const quiet: TemplateContext = { send: ctx.send, fault: () => {} };
  const cover = imageSrc(d.image, quiet);
  const playing = str(d.status).toLowerCase() === 'playing';
  const length = Number(d.length ?? d.duration) || 0;
  const position = Math.min(length, Number(d.position) || 0);
  const button = (label: string, glyph: string, event: string, cls = 'flat', data: Json = {}) =>
    h('button', { class: cls, 'aria-label': label, title: label, onclick: () => ctx.send(event, data) }, glyph);

  // the seek bar: dragged, it sends the new place when let go; the time beside it follows the drag
  let seek: HTMLElement | false = false;
  if (length > 0) {
    const now = h('span', { class: 'time' }, clock(position));
    const bar = h('input', { type: 'range', min: '0', max: String(length), step: '1000', value: String(position), 'aria-label': 'Position' }) as HTMLInputElement;
    bar.style.setProperty('--done', `${(position / length) * 100}%`);
    holdWhileDragged(bar);
    bar.addEventListener('input', () => {
      now.textContent = clock(Number(bar.value));
      bar.style.setProperty('--done', `${(Number(bar.value) / length) * 100}%`);
    });
    bar.addEventListener('change', () => ctx.send('seek', { seekValue: Number(bar.value) }));
    seek = h('div', { class: 'seek' }, now, bar, h('span', { class: 'time' }, clock(length)));
  }

  const loop = str(d.loopStatus) || 'None';
  const shuffled = d.shuffleStatus === true;
  const toggles = h(
    'div',
    { class: 'toggles' },
    h('button', { class: `flat toggle${shuffled ? ' on' : ''}`, 'aria-pressed': String(shuffled), 'aria-label': 'Shuffle', title: 'Shuffle', onclick: () => ctx.send('shuffle.toggle') }, lineIcon('shuffle')),
    h('button', { class: `flat toggle${loop !== 'None' ? ' on' : ''}`, 'aria-pressed': String(loop !== 'None'), 'aria-label': `Repeat: ${loop}`, title: `Repeat: ${loop}`, onclick: () => ctx.send('repeat.toggle') }, lineIcon('repeat', loop === 'Track' ? '1' : '')),
  );

  let volume: HTMLElement | false = false;
  if (typeof d.volume === 'number') {
    const v = h('input', { type: 'range', min: '0', max: '100', step: '5', value: String(Math.round(d.volume * 100)), 'aria-label': 'Volume' }) as HTMLInputElement;
    v.style.setProperty('--done', `${Math.round(d.volume * 100)}%`);
    holdWhileDragged(v);
    v.addEventListener('input', () => v.style.setProperty('--done', `${v.value}%`));
    v.addEventListener('change', () => ctx.send('volume.set', { percent: Number(v.value) / 100 }));
    volume = h('div', { class: 'volume' }, lineIcon('quiet'), v, lineIcon('loud'));
  }

  // the queue: what comes, to pick from (the one playing marked)
  const queue = (Array.isArray(d.playlist) ? d.playlist : []).filter((x): x is Json => !!x && typeof x === 'object');
  const at = Number(d.playlistPosition ?? -1);
  const list =
    queue.length > 1 &&
    h(
      'ol',
      { class: 'queue', 'aria-label': 'Queue' },
      ...queue.slice(0, 50).map((e, i) =>
        h(
          'li',
          { class: i === at ? 'current' : '', role: 'button', tabindex: '0', onclick: () => ctx.send('play', { media: e, playlist: queue }) },
          h('span', { class: 'n' }, String(i + 1)),
          h('span', { class: 'what' }, h('strong', {}, str(e.title) || '…'), !blank(e.artist) && h('small', {}, str(e.artist))),
        ),
      ),
    );

  // the cover, big and blurred, behind it all
  const backdrop = cover && h('div', { class: 'backdrop', 'aria-hidden': 'true' });
  if (backdrop) backdrop.style.backgroundImage = `url("${cover.replace(/"/g, '%22')}")`;
  return page(
    'player',
    backdrop,
    h(
      'div',
      { class: 'now' },
      cover ? withFallback(h('img', { src: cover, alt: '' }) as HTMLImageElement) : h('div', { class: 'cover' }, '♪'),
      h('div', { class: 'what' }, h('h1', {}, str(d.title) || 'Playing'), !blank(d.artist) && h('p', {}, str(d.artist))),
    ),
    seek,
    h(
      'div',
      { class: 'transport' },
      button('Previous', '⏮', 'previous', d.canPrev === false ? 'flat dim' : 'flat'),
      button(playing ? 'Pause' : 'Play', playing ? '❚❚' : '▶', playing ? 'pause' : 'resume', 'round'),
      button('Next', '⏭', 'next', d.canNext === false ? 'flat dim' : 'flat'),
    ),
    h('div', { class: 'more' }, toggles, volume),
    list,
  );
};

/** A skill's own page for `<skill_id>/<page>`; a host or a page pack adds more, or replaces one of these. */
export function registerSkillPage(key: string, page: Template): void {
  SKILL_PAGES[key] = page;
}

const alarmParams = (a: Json): Json => ({ alarmIndex: a.alarmIndex as string, alarmContext: 'overview', alarmName: a.alarmName as string });

/** "ovos-skill-youtube-music.openvoiceos" -> "youtube music". */
const skillName = (id: unknown) =>
  str(id).replace(/\.openvoiceos$/, '').replace(/\.[a-z0-9_-]+$/, '').replace(/^(ovos-skill-|skill-ovos-|skill-)/, '').replace(/[-_]+/g, ' ').trim();

const entries = (model: unknown): Json[] => {
  const data = model && typeof model === 'object' ? (model as Json).data : undefined;
  return (Array.isArray(data) ? data : []).filter((x): x is Json => !!x && typeof x === 'object');
};

/** One OCP entry; a tap plays it, sending what OCP's own QML sends (`playlist.play` / `search.play`, the entry as `playlistData`). */
function entryRow(e: Json, current: string, event: string, ctx: TemplateContext): HTMLElement {
  const quiet: TemplateContext = { send: ctx.send, fault: () => {} };
  const cover = imageSrc(e.image, quiet) ?? imageSrc(e.source, quiet);
  const length = num(e.duration) ? `${Math.floor(num(e.duration)! / 60000)}:${String(Math.floor((num(e.duration)! / 1000) % 60)).padStart(2, '0')}` : '';
  return h(
    'li',
    { class: `${current && e.uri === current ? 'current' : ''}`, role: 'button', tabindex: '0', onclick: () => ctx.send(event, { playlistData: e }) },
    cover ? withFallback(h('img', { src: cover, alt: '' }) as HTMLImageElement) : h('div', { class: 'cover small' }, '♪'),
    h('div', {}, h('strong', {}, str(e.track) || 'Untitled'), h('span', {}, [skillName(e.album), length].filter(Boolean).join(' · '))),
  );
}

const ocpSuggestions: Template = (d, ctx) => {
  const playlist = entries(d.playlistModel);
  const inPlaylist = new Set(playlist.map((e) => e.uri));
  const results = entries(d.searchModel).filter((e) => !inPlaylist.has(e.uri));
  const current = str(d.uri);
  return page(
    'list ocp',
    h('h1', {}, playlist.length ? 'Playlist' : 'Search results'),
    h(
      'ul',
      {},
      ...playlist.map((e) => entryRow(e, current, 'playlist.play', ctx)),
      ...(playlist.length && results.length ? [h('li', { class: 'section' }, 'Search results')] : []),
      ...results.map((e) => entryRow(e, current, 'search.play', ctx)),
    ),
  );
};

const ocpHome: Template = (d, ctx) => {
  const cards = (Array.isArray(d.skillCards) ? d.skillCards : []).filter((x): x is Json => !!x && typeof x === 'object');
  if (cards.length)
    return page('grid ocp', h('h1', {}, 'Media'), h('div', { class: 'tiles' }, ...cards.slice(0, 6).map((c) => {
      const img = imageSrc(c.image, { send: ctx.send, fault: () => {} });
      return h('figure', {}, img ? h('img', { src: img, alt: '' }) : h('div', { class: 'plain' }), h('figcaption', {}, str(c.title) || skillName(c.skill_id)));
    })));
  const current = str(d.uri);
  return page('list ocp', h('h1', {}, 'Recent'), h('ul', {}, ...entries(d.playlistModel).map((e) => entryRow(e, current, 'playlist.play', ctx))));
};

export const SKILL_PAGES: Record<string, Template> = {
  'ovos-skill-date-time.openvoiceos/time': (d) => {
    const { time, ampm } = timeParts(d);
    return page('clock', h('time', { class: 'big' }, time), ampm && h('p', { class: 'ampm' }, ampm), h('p', {}, str(d.date_string)));
  },
  'ovos-skill-date-time.openvoiceos/date': (d) =>
    page(
      'clock',
      h('p', { class: 'weekday' }, str(d.weekday_string).replace(/^./, (c) => c.toUpperCase())),
      h('span', { class: 'big' }, str(d.daymonth_string ?? d.date_string)),
      h('p', { class: 'muted' }, str(d.year_string)),
      !blank(d.location_string) && h('p', { class: 'muted' }, str(d.location_string)),
    ),

  'ovos-skill-weather.openvoiceos/CurrentWeather': weatherNow(false),
  'ovos-skill-weather.openvoiceos/SingleDay': weatherNow(true),
  'ovos-skill-weather.openvoiceos/DailyForecast': forecast(false),
  'ovos-skill-weather.openvoiceos/HourlyForecast': forecast(true),
  'ovos-skill-weather.openvoiceos/SunriseSunset': (d) =>
    page(
      'weather skill',
      h('h1', {}, str(d.currentTimezone)),
      where(d),
      h('ul', { class: 'chips' }, chip(blank(d.sunrise) ? MISSING : str(d.sunrise), 'sunrise 🌅'), chip(blank(d.sunset) ? MISSING : str(d.sunset), 'sunset 🌇')),
    ),

  'ovos-skill-alerts.openvoiceos/Timer': (d, ctx) => {
    const active = d.activeTimers as Json | undefined;
    const timers = (Array.isArray(active?.timers) ? (active!.timers as Json[]) : []).filter((t) => t && typeof t === 'object');
    // The skill updates timeDelta every second; between updates the page counts down on its own.
    const shownAt = Date.now();
    return page(
      'timer',
      ...timers.map((t) => {
        const left = h('time', { class: timers.length > 1 ? 'mid' : 'big' });
        const start = parseDelta(t.timeDelta);
        return h(
          'div',
          { class: `alert${t.expired === true ? ' done' : ''}` },
          h('h1', {}, str(t.timerName) || 'Timer'),
          everySecond(left, () => {
            if (t.expired === true || start === null) return void (left.textContent = str(t.timeDelta) || "Time's up");
            const s = Math.max(0, start - Math.floor((Date.now() - shownAt) / 1000));
            const hh = Math.floor(s / 3600), mm = Math.floor((s % 3600) / 60), ss = s % 60;
            left.textContent = `${hh ? `${hh}:${String(mm).padStart(2, '0')}` : mm}:${String(ss).padStart(2, '0')}`;
          }),
          // as the skill's own TimerCard sends it
          h('button', { class: 'flat', 'aria-label': t.expired === true ? 'Stop' : 'Cancel', onclick: () => ctx.send('ovos.alerts.cancel_timer', { timer: t }) }, t.expired === true ? '■' : '✕'),
        );
      }),
    );
  },
  'ovos-skill-alerts.openvoiceos/AlarmsOverviewCard': (d, ctx) => {
    const alarms = (Array.isArray(d.activeAlarms) ? (d.activeAlarms as Json[]) : []).filter((a) => a && typeof a === 'object');
    return page(
      'list alarms',
      h('h1', {}, 'Alarms'),
      h(
        'ul',
        {},
        ...alarms.map((a) =>
          h(
            'li',
            { class: a.alarmExpired === true ? 'done' : '' },
            h('div', {}, h('strong', {}, `${str(a.alarmTime)} ${str(a.alarmAmPm)}`.trim()), h('span', {}, [str(a.alarmName) || 'Alarm', str(a.alarmRepeatStr)].filter(Boolean).join(' · '))),
            // as the skill's own AlarmButtonView sends them
            a.alarmExpired === true && h('button', { class: 'flat', 'aria-label': 'Snooze', onclick: () => ctx.send('ovos.alerts.snooze_alarm', alarmParams(a)) }, '💤'),
            h('button', { class: 'flat', 'aria-label': 'Cancel', onclick: () => ctx.send('ovos.alerts.cancel_alarm', alarmParams(a)) }, '✕'),
          ),
        ),
      ),
    );
  },
  'ovos-skill-alerts.openvoiceos/ListView': (d) => {
    const items = Array.isArray(d.items) ? d.items : [];
    return page(
      'list',
      !blank(d.header) && h('h1', {}, str(d.header)),
      h(
        'ul',
        {},
        ...items.map((it) => (it && typeof it === 'object' ? h('li', {}, h('div', {}, h('strong', {}, str((it as Json).main)), !blank((it as Json).secondary) && h('span', {}, str((it as Json).secondary)))) : h('li', {}, h('div', {}, h('strong', {}, str(it)))))),
      ),
    );
  },

  'ovos.common_play/PlayerLoader': nowPlaying,
  'ovos.common_play/OVOSSyncPlayer': nowPlaying,
  'ovos.common_play/SuggestionsView': ocpSuggestions,
  // ovos-media-plugin-qt5 shows Home, the player and PlaylistView side by side; the queue from playlistModel, or `playlist`
  'ovos.common_play/PlaylistView': (d, ctx) => ocpSuggestions({ ...d, playlistModel: d.playlistModel ?? { data: Array.isArray(d.playlist) ? d.playlist : [] } }, ctx),
  'ovos.common_play/Home': ocpHome,
  'ovos.common_play/busy': () => page('loading', h('div', { class: 'spinner', 'aria-hidden': 'true' }), h('p', {}, 'Looking for something to play…')),
};
