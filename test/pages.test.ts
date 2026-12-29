// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { bind, checkPage, renderPage } from '../src/pages';
import { render } from '../src/templates';

const ctx = { send: (e: string, d?: unknown) => sent.push([e, d]), fault: (m: string) => faults.push(m) };
let sent: unknown[] = [];
let faults: string[] = [];

const forecast = {
  format: 'ovos-page/1',
  children: [
    { type: 'heading', text: '{{location}}' },
    { type: 'big', text: '{{temp}}°' },
    { type: 'text', text: 'Feels like {{feels}}°', muted: true, if: '{{feels}}' },
    { type: 'list', style: 'tiles', each: '{{days}}', item: { label: '{{.day}}', title: '{{.high}}°', subtitle: '{{.low}}°' } },
    { type: 'buttons', children: [{ type: 'button', label: 'More', event: 'more', data: { place: '{{location}}' } }] },
  ],
};

describe('pages as data (ovos-page/1)', () => {
  it('binds values, keeps a whole binding’s type, and reads an item with {{.key}}', () => {
    expect(bind('{{a.b}} and {{c}}', [{ a: { b: 1 }, c: 'x' }])).toBe('1 and x');
    expect(bind('{{list}}', [{ list: [1, 2] }])).toEqual([1, 2]);
    expect(bind('{{.n}}/{{m}}', [{ n: 3 }, { m: 4 }])).toBe('3/4');
    expect(bind('{{missing}}!', [{}])).toBe('!');
  });

  it('draws a page from its data, leaves out what is empty, and sends its button events', () => {
    sent = [];
    const el = renderPage(checkPage(forecast), { location: 'Kvistgård', temp: 4, days: [{ day: 'Wed', high: 6, low: 1 }, { day: 'Thu', high: 5, low: 0 }] }, ctx);
    expect(el.querySelector('h1')!.textContent).toBe('Kvistgård');
    expect(el.querySelector('.big')!.textContent).toBe('4°');
    expect(el.textContent).not.toContain('Feels like');
    expect(el.querySelectorAll('li')).toHaveLength(2);
    (el.querySelector('button') as HTMLButtonElement).click();
    expect(sent).toEqual([['more', { place: 'Kvistgård' }]]);
  });

  it('taps a list item with an event, and lights the ones that are on (a grid of instruments)', () => {
    sent = [];
    const page = { format: 'ovos-page/1', children: [{ type: 'list', style: 'grid', each: '{{band}}',
      item: { title: '{{.icon}}', label: '{{.name}}', on: '{{.on}}', event: 'toggle', data: { part: '{{.part}}' } } }] };
    const el = renderPage(checkPage(page), { band: [{ part: 'drums', name: 'Drums', icon: 'D', on: true }, { part: 'bass', name: 'Bass', icon: 'B', on: false }] }, ctx);
    const items = el.querySelectorAll('li');
    expect(el.querySelector('ul')!.className).toBe('p-grid');
    expect(items[0].className).toBe('tap on');
    expect(items[1].getAttribute('aria-pressed')).toBe('false');
    (items[1] as HTMLElement).click();
    expect(sent).toEqual([['toggle', { part: 'bass' }]]);
  });

  it('takes a grid as wide as the page says, and only dims what is off', () => {
    const grid = (more: object, item: object) => renderPage(checkPage({ format: 'ovos-page/1', children: [{ type: 'list', style: 'grid', each: '{{x}}',
      item: { title: '{{.t}}', event: 'pick', ...item }, ...more }] }), { x: [{ t: 'a' }] }, ctx).querySelector('ul')!;
    expect(grid({ columns: [4, 6] }, {}).getAttribute('style')).toBe('--across:4;--across-wide:6');
    expect(grid({ columns: 5 }, {}).getAttribute('style')).toBe('--across:5;--across-wide:5');
    expect(grid({ columns: '9;color:red' }, {}).getAttribute('style')).toBeNull();
    expect(grid({}, {}).querySelector('li')!.getAttribute('aria-pressed')).toBeNull();
    expect(grid({ dim: false }, { on: '{{.on}}' }).className).toBe('p-grid bright');
  });

  it('draws meters: a half ring filled by the value, the reading in it (style gauges)', () => {
    const page = { format: 'ovos-page/1', children: [{ type: 'list', style: 'gauges', each: '{{meters}}',
      item: { value: '{{.value}}', min: '{{.min}}', max: '{{.max}}', title: '{{.text}}', label: '{{.name}}', subtitle: '{{.sub}}' } }] };
    const el = renderPage(checkPage(page), { meters: [
      { value: 78, min: 0, max: 100, text: '78 %', name: 'Renault 5', sub: 'lader · 214 km' },
      { value: 40, min: 10, max: 30, text: '40°', name: 'Too hot' }] }, ctx);
    expect(el.querySelector('ul')!.className).toBe('p-gauges');
    const fills = [...el.querySelectorAll('path.fill')].map((p) => Number(p.getAttribute('stroke-dasharray')!.split(' ')[0]));
    expect(fills[0]).toBeCloseTo(Math.PI * 40 * 0.78, 3);
    expect(fills[1]).toBeCloseTo(Math.PI * 40, 3);                  // kept inside its max
    expect(el.querySelector('.gauge strong')!.textContent).toBe('78 %');
    expect(el.querySelector('.gauge .muted')!.textContent).toBe('lader · 214 km');
  });

  it('draws the page tabs as one row of pills, the current one lit (style tabs)', () => {
    const page = { format: 'ovos-page/1', children: [{ type: 'list', style: 'tabs', each: '{{tabs}}',
      item: { title: '{{.name}}', on: '{{.current}}', event: 'go', data: { index: '{{.index}}' } } }] };
    const sent: unknown[] = [];
    const el = renderPage(checkPage(page), { tabs: [{ index: 0, name: '📌 Køkken', current: true },
      { index: 1, name: 'Lige nu', current: false }, { index: 2, name: 'Mere ▾', current: false }] },
      { ...ctx, send: (e: string, d: unknown) => sent.push([e, d]) });
    expect(el.querySelector('ul')!.className).toBe('p-tabs');
    expect([...el.querySelectorAll('li')].map((li) => li.className)).toEqual(['tap on', 'tap', 'tap']);
    (el.querySelectorAll('li')[2] as HTMLElement).click();
    expect(sent).toEqual([['go', { index: 2 }]]);
  });

  it('comes in the data as SYSTEM_page, and refuses what is not a page', () => {
    faults = [];
    const el = render('SYSTEM_page', { page: forecast, location: 'Here', temp: 1, days: [] }, ctx, 'a.skill')!;
    expect(el.querySelector('h1')!.textContent).toBe('Here');
    render('SYSTEM_page', { page: { format: 'nope' } }, ctx, 'a.skill');
    expect(faults.some((f) => f.includes('ovos-page/1'))).toBe(true);
    expect(() => checkPage({ format: 'ovos-page/1' })).toThrow();
  });

  it('leaves out a block it does not know, and says so', () => {
    faults = [];
    const el = renderPage(checkPage({ format: 'ovos-page/1', children: [{ type: 'hologram' }, { type: 'text', text: 'ok' }] }), {}, ctx);
    expect(el.textContent).toBe('ok');
    expect(faults[0]).toContain('hologram');
  });
});
