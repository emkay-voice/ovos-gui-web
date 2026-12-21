import { describe, expect, it } from 'vitest';
import { TEMPLATES, imageSrc, render } from '../src/templates';

const ctx = () => {
  const sent: [string, unknown][] = [];
  const faults: string[] = [];
  return { sent, faults, c: { send: (e: string, d?: unknown) => sent.push([e, d]), fault: (m: string) => faults.push(m) } };
};

describe('templates', () => {
  it('renders text with its title', () => {
    const { c } = ctx();
    const el = render('SYSTEM_text', { title: 'T', text: 'Hello' }, c)!;
    expect(el.querySelector('h1')?.textContent).toBe('T');
    expect(el.textContent).toContain('Hello');
  });

  it('declines a template it does not know', () => {
    expect(render('SYSTEM_nope', {}, ctx().c)).toBeNull();
    expect(render('my-skill/Page.qml', {}, ctx().c)).toBeNull();
  });

  it('reports a missing required key and still shows the rest', () => {
    const { c, faults } = ctx();
    const el = render('SYSTEM_list', { title: 'L', items: [{ subtitle: 'only sub' }] }, c)!;
    expect(faults).toContain('title is missing');
    expect(el.textContent).toContain('only sub');
  });

  it('accepts only http(s) and data:image/ sources', () => {
    const { c, faults } = ctx();
    expect(imageSrc('https://x/y.png', c)).toBe('https://x/y.png');
    expect(imageSrc('data:image/png;base64,AA', c)).toBe('data:image/png;base64,AA');
    expect(imageSrc('/home/ovos/pic.png', c)).toBeUndefined();
    expect(faults.length).toBe(1);
  });

  it('pads and trims table rows to the columns', () => {
    const { c } = ctx();
    const el = render('SYSTEM_table', { columns: ['a', 'b'], rows: [[1], [1, 2, 3]] }, c)!;
    expect([...el.querySelectorAll('tbody tr')].map((r) => r.children.length)).toEqual([2, 2]);
  });

  it('answers confirm, select and input as interaction events', () => {
    const { c, sent } = ctx();
    (render('SYSTEM_confirm', { question: 'Sure?' }, c)!.querySelector('button') as HTMLButtonElement).click();
    const sel = render('SYSTEM_select', { prompt: 'Pick', items: [{ label: 'A', value: 'a' }, { label: 'bad' }] }, c)!;
    expect(sel.querySelectorAll('button').length).toBe(1);
    (sel.querySelector('button') as HTMLButtonElement).click();
    const form = render('SYSTEM_input', { prompt: 'Name?' }, c)!;
    (form.querySelector('input') as HTMLInputElement).value = 'Ada';
    form.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    expect(sent).toEqual([
      ['confirm', { answer: true }],
      ['select', { value: 'a' }],
      ['input', { text: 'Ada' }],
    ]);
  });

  it('puts a picture in a frame when asked, leaving room for the face’s bubble', () => {
    const { c } = ctx();
    expect(render('SYSTEM_image', { image: 'https://x/a.png' }, c)!.classList.contains('framed')).toBe(false);
    const framed = render('SYSTEM_image', { image: 'https://x/a.png', caption: 'Brick', frame: true }, c)!;
    expect(framed.classList.contains('framed')).toBe(true);
    expect(framed.querySelector('.frame img')?.getAttribute('src')).toBe('https://x/a.png');
    expect(framed.dataset.bubbles).toBe('');
  });

  it('shows choices with pictures as framed cards, the question left for the face’s bubble', () => {
    const { c, sent } = ctx();
    const el = render('SYSTEM_select', { prompt: 'Which one?', items: [
      { label: '1. Brick', value: '0', image: 'https://x/1.png' }, { label: '2. Plate', value: '1', image: 'https://x/2.png' }] }, c)!;
    expect(el.classList.contains('pictures')).toBe(true);
    expect(el.dataset.ask).toBe('Which one?');
    expect(el.querySelector('.bubble')).toBeNull();
    expect([...el.querySelectorAll('.card .label')].map((l) => l.textContent)).toEqual(['1. Brick', '2. Plate']);
    (el.querySelectorAll('.card')[1] as HTMLButtonElement).click();
    expect(sent).toEqual([['select', { value: '1' }]]);
    // words only: as before, in the bubble
    expect(render('SYSTEM_select', { prompt: 'Pick', items: [{ label: 'A', value: 'a' }] }, c)!.querySelector('.bubble.ask')).not.toBeNull();
  });

  it('covers the whole gui-1.md 3.4 catalogue but SYSTEM_idle and SYSTEM_face (the face itself)', () => {
    const catalogue = ['loading', 'status', 'error', 'text', 'image', 'animated_image', 'list', 'grid', 'table', 'html', 'url', 'audio_player', 'video_player', 'media_player', 'clock', 'timer', 'weather', 'map'];
    for (const t of catalogue) expect(TEMPLATES[`SYSTEM_${t}`], t).toBeTypeOf('function');
  });
});
