// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { render } from '../src/templates';
import { clock } from '../src/skills';

const NS = 'ovos.common_play';
const sent: [string, unknown][] = [];
const ctx = { send: (e: string, d: unknown = {}) => void sent.push([e, d]), fault: () => {} };
const queue = [
  { title: 'Svantes lykkelige dag', artist: 'Povl Dissing', uri: 'a' },
  { title: 'Kringsat af fjender', artist: 'Povl Dissing', uri: 'b' },
  { title: 'Under stjernerne på himlen', artist: 'Povl Dissing', uri: 'c' },
];
const data = { title: 'Kringsat af fjender', artist: 'Povl Dissing', status: 'Playing', length: 185000, position: 61000, loopStatus: 'None', shuffleStatus: true, volume: 0.6, playlist: queue, playlistPosition: 1 };
const player = (d: object = data) => render('OVOSSyncPlayer', d as never, ctx, NS)!;
const tap = (el: Element) => (el as HTMLElement).click();

describe('the media player', () => {
  it('shows time and length and sends the place a drag ends on', () => {
    sent.length = 0;
    const el = player();
    expect(el.querySelector('.seek')!.textContent).toBe('1:013:05');
    const bar = el.querySelector('input[aria-label=Position]') as HTMLInputElement;
    bar.value = '120000';
    bar.dispatchEvent(new Event('input'));
    expect(el.querySelector('.seek .time')!.textContent).toBe('2:00');
    expect(sent).toEqual([]);
    bar.dispatchEvent(new Event('change'));
    expect(sent).toEqual([['seek', { seekValue: 120000 }]]);
  });
  it('has previous, pause and next, and shuffle and repeat that say whether they are on', () => {
    sent.length = 0;
    const el = player();
    for (const label of ['Previous', 'Pause', 'Next', 'Shuffle']) tap(el.querySelector(`[aria-label="${label}"]`)!);
    tap(el.querySelector('[aria-label^="Repeat"]')!);
    expect(sent.map((s) => s[0])).toEqual(['previous', 'pause', 'next', 'shuffle.toggle', 'repeat.toggle']);
    expect(el.querySelector('[aria-label=Shuffle]')!.getAttribute('aria-pressed')).toBe('true');
    expect(el.querySelector('[aria-label^="Repeat"]')!.getAttribute('aria-pressed')).toBe('false');
    expect(player({ ...data, loopStatus: 'Track' }).querySelector('[aria-label^="Repeat"]')!.textContent).toBe('1');
  });
  it('plays what is tapped in the queue, and marks the one playing', () => {
    sent.length = 0;
    const el = player();
    const items = el.querySelectorAll('.queue li');
    expect(items).toHaveLength(3);
    expect(items[1].classList.contains('current')).toBe(true);
    tap(items[2]);
    expect(sent).toEqual([['play', { media: queue[2], playlist: queue }]]);
  });
  it('sends the volume the slider is let go on', () => {
    sent.length = 0;
    const v = player().querySelector('input[aria-label=Volume]') as HTMLInputElement;
    expect(v.value).toBe('60');
    v.value = '35';
    v.dispatchEvent(new Event('change'));
    expect(sent).toEqual([['volume.set', { percent: 0.35 }]]);
  });
  it('leaves out what it is not given: no length, no volume, one track', () => {
    const el = player({ title: 'Radio', status: 'Paused' });
    expect(el.querySelector('.seek')).toBeNull();
    expect(el.querySelector('.volume')).toBeNull();
    expect(el.querySelector('.queue')).toBeNull();
    expect(el.querySelector('[aria-label=Play]')).not.toBeNull();
  });
  it('writes times as minutes and seconds, hours when there are some', () => {
    expect(clock(5000)).toBe('0:05');
    expect(clock(3723000)).toBe('1:02:03');
  });
});
