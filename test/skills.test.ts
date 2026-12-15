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
