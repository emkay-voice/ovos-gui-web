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

const ocpSend = (ctx: TemplateContext, event: string) => () => ctx.send(event);

/** A cover that fails to load becomes the plain note, not a broken picture. */
function withFallback(img: HTMLImageElement): HTMLElement {
  img.addEventListener('error', () => img.replaceWith(h('div', { class: 'cover' }, '♪')), { once: true });
  return img;
}

const nowPlaying: Template = (d, ctx) => {
  const quiet: TemplateContext = { send: ctx.send, fault: () => {} };
  const cover = imageSrc(d.image, quiet);
  const playing = str(d.status).toLowerCase() === 'playing';
  const button = (label: string, glyph: string, event: string, large = false) => h('button', { class: large ? 'round' : 'flat', 'aria-label': label, onclick: ocpSend(ctx, event) }, glyph);
  return page(
    'player',
    cover ? withFallback(h('img', { src: cover, alt: '' }) as HTMLImageElement) : h('div', { class: 'cover' }, '♪'),
    h('h1', {}, str(d.title) || 'Playing'),
    !blank(d.artist) && h('p', {}, str(d.artist)),
    h(
      'div',
      { class: 'transport' },
      d.canPrev === true && button('Previous', '⏮', 'previous'),
      button(playing ? 'Pause' : 'Play', playing ? '❚❚' : '▶', playing ? 'pause' : 'resume', true),
      d.canNext === true && button('Next', '⏭', 'next'),
    ),
  );
};

/** A skill's own page for `<skill_id>/<page>`; a host or a page pack adds more, or replaces one of these. */
export function registerSkillPage(key: string, page: Template): void {
  SKILL_PAGES[key] = page;
}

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

  'ovos-skill-alerts.openvoiceos/Timer': (d) => {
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
        );
      }),
    );
  },
  'ovos-skill-alerts.openvoiceos/AlarmsOverviewCard': (d) => {
    const alarms = (Array.isArray(d.activeAlarms) ? (d.activeAlarms as Json[]) : []).filter((a) => a && typeof a === 'object');
    return page(
      'list alarms',
      h('h1', {}, 'Alarms'),
      h(
        'ul',
        {},
        ...alarms.map((a) =>
          h('li', { class: a.alarmExpired === true ? 'done' : '' }, h('div', {}, h('strong', {}, `${str(a.alarmTime)} ${str(a.alarmAmPm)}`.trim()), h('span', {}, [str(a.alarmName) || 'Alarm', str(a.alarmRepeatStr)].filter(Boolean).join(' · ')))),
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
  'ovos.common_play/busy': () => page('loading', h('div', { class: 'spinner', 'aria-hidden': 'true' }), h('p', {}, 'Looking for something to play…')),
};
