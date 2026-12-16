// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { degraded, render } from '../src/templates';
import { parseDelta, timeParts, weatherIcon } from '../src/skills';

const ctx = { send: () => {}, fault: () => {} };

describe('skill pages', () => {
  it('draws the date-time skill clock', () => {
    const el = render('time', { time_string: '7:34 PM', ampm_string: '', date_string: '12/15/2026' }, ctx, 'ovos-skill-date-time.openvoiceos')!;
    expect(el.querySelector('.big')!.textContent).toBe('7:34');
    expect(el.textContent).toContain('PM');
    expect(el.textContent).toContain('12/15/2026');
  });
  it('draws the current weather from the session data the skill sends', () => {
    const el = render('CurrentWeather', { weatherCode: 0, currentTimezone: 'Tue, December 15', currentTemperature: 1.7, weatherLocation: 'Lawrence', highTemperature: 4.8, lowTemperature: -6.1, chanceOfPrecipitation: 0, windSpeed: 4.14, humidity: 50 }, ctx, 'ovos-skill-weather.openvoiceos')!;
    expect(el.querySelector('.big')!.textContent).toBe('2°');
    expect(el.textContent).toContain('Lawrence');
    expect(el.textContent).toContain('5°');
    expect(el.textContent).toContain('☀️');
  });
  it('draws the hourly forecast', () => {
    const el = render('HourlyForecast', { hourlyForecast: { hours: [{ time: '8 PM', precipitation: 0, temperature: 2.8, weatherCondition: 0 }, { time: '9 PM', precipitation: 10, temperature: '3,9', weatherCondition: 10 }] } }, ctx, 'ovos-skill-weather.openvoiceos')!;
    expect(el.querySelectorAll('.forecast li')).toHaveLength(2);
    expect(el.textContent).toContain('4°');
  });
  it('only uses a skill page for its own skill', () => {
    expect(render('time', { time_string: '7:34' }, ctx, 'someone.else')).toBeNull();
  });
  it('degrades an unknown page to its title and text, and declines when there is nothing to read', () => {
    const el = render('Joke', { title: 'A joke', text: 'Why did …' }, ctx, 'ovos-skill-jokes.openvoiceos')!;
    expect(el.querySelector('h1')!.textContent).toBe('A joke');
    expect(degraded({ weatherCode: 3 })).toBeNull();
    expect(render('SYSTEM_nothing', { text: 'x' }, ctx, 'a')).toBeNull();
  });
  it('reads the helpers the way the skills send values', () => {
    expect(timeParts({ time_string: '12:15 PM', ampm_string: '' })).toEqual({ time: '12:15', ampm: 'PM' });
    expect(parseDelta('1 day, 2:03:04')).toBe(86400 + 7384);
    expect(parseDelta('05:30')).toBe(330);
    expect(weatherIcon(99)).toBe('☁️');
  });
});

describe('OCP lists and the alerts buttons', () => {
  it('plays an entry from the search results as OCP’s own page does', () => {
    const sent: unknown[] = [];
    const c = { send: (e: string, d?: unknown) => sent.push([e, d]), fault: () => {} };
    const entry = { uri: 'https://x/1', track: 'Jazz FM', album: 'ovos-skill-radio.openvoiceos', duration: 0 };
    const el = render('SuggestionsView', { searchModel: { data: [entry] }, playlistModel: { data: [] } }, c, 'ovos.common_play')!;
    expect(el.querySelector('h1')!.textContent).toBe('Search results');
    expect(el.textContent).toContain('radio');
    (el.querySelector('li') as HTMLElement).click();
    expect(sent).toEqual([['search.play', { playlistData: entry }]]);
  });
  it('cancels a timer and snoozes an alarm with what the skill’s QML sends', () => {
    const sent: [string, any][] = [];
    const c = { send: (e: string, d?: unknown) => sent.push([e, d]), fault: () => {} };
    const timer = { alertId: 't1', timerName: 'eggs', timeDelta: '04:59', expired: false };
    render('Timer', { activeTimers: { timers: [timer] } }, c, 'ovos-skill-alerts.openvoiceos')!.querySelector('button')!.click();
    expect(sent[0]).toEqual(['ovos.alerts.cancel_timer', { timer }]);
    const alarm = { alarmIndex: '3', alarmTime: '7:00', alarmAmPm: 'AM', alarmName: 'wake', alarmExpired: true };
    const el = render('AlarmsOverviewCard', { activeAlarms: [alarm] }, c, 'ovos-skill-alerts.openvoiceos')!;
    (el.querySelector('button[aria-label=Snooze]') as HTMLButtonElement).click();
    expect(sent[1]).toEqual(['ovos.alerts.snooze_alarm', { alarmIndex: '3', alarmContext: 'overview', alarmName: 'wake' }]);
  });
});

describe('the map', () => {
  it('lays out tiles around the place, with its pin and credit, and zooms', async () => {
    const { render, worldPixel } = await import('../src/templates');
    const [x, y] = worldPixel(0, 0, 1);
    expect([x, y]).toEqual([256, 256]);
    const el = render('SYSTEM_map', { latitude: 55.9887, longitude: 12.5137, label: 'Kvistgård', zoom: 14 }, { send: () => {}, fault: () => {} }, 'x')!;
    const imgs = [...el.querySelectorAll('.tiles img')] as HTMLImageElement[];
    expect(imgs.length).toBeGreaterThan(20);
    expect(imgs[0].src).toMatch(/tile\.openstreetmap\.org\/14\//);
    expect(el.querySelector('.pin')).not.toBeNull();
    expect(el.textContent).toContain('OpenStreetMap');
    (el.querySelector('[aria-label="Zoom in"]') as HTMLElement).click();
    expect((el.querySelector('.tiles img') as HTMLImageElement).src).toMatch(/\/15\//);
  });
  it('shows only the place when the host has no tiles', async () => {
    const { render, setMapTiles } = await import('../src/templates');
    setMapTiles(null);
    const el = render('SYSTEM_map', { latitude: 55.9, longitude: 12.5, label: 'X' }, { send: () => {}, fault: () => {} }, 'x')!;
    expect(el.querySelector('.map-view')).toBeNull();
    setMapTiles('https://tile.openstreetmap.org/{z}/{x}/{y}.png');
  });
});
