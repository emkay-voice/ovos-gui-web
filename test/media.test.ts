// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { MediaService } from '../src/media';
import { LegacyBridge } from '../src/gui1/legacy';
import type { Json } from '../src/gui1/frames';

describe('the screen as the media player', () => {
  it('plays what ovos-media sends, asks for the title, and says when it stopped or ended', () => {
    const sent: [string, Json | undefined][] = [];
    const m = new MediaService((t, d) => void sent.push([t, d]));
    vi.spyOn(m.el, 'play').mockImplementation(() => Promise.resolve());
    expect(m.handle('gui.player.media.service.play', { track: 'https://x/film.mp4', mime: ['video', 'mp4'] })).toBe(true);
    expect(m.el.getAttribute('src')).toBe('https://x/film.mp4');
    expect(sent.map((s) => s[0])).toContain('gui.player.media.service.get.meta');
    m.handle('gui.player.media.service.set.meta', { title: 'Bamse og Kylling' });
    expect(m.meta.title).toBe('Bamse og Kylling');
    m.el.dispatchEvent(new Event('ended'));
    expect(sent.slice(-2)).toEqual([
      ['gui.player.media.service.current.media.status', { status: 7 }],
      ['gui.player.media.service.sync.status', { state: 0 }],
    ]);
    m.handle('gui.player.media.service.stop', {});
    expect(m.el.getAttribute('src')).toBeNull();
    expect(m.handle('ovos.common_play.play', {})).toBe(false);
  });
  it('plays on after a redraw took it off the page a moment; a pause someone asked for is told', async () => {
    vi.useFakeTimers();
    const sent: [string, Json | undefined][] = [];
    const m = new MediaService((t, d) => void sent.push([t, d]));
    const played = vi.spyOn(m.el, 'play').mockImplementation(() => Promise.resolve());
    m.handle('gui.player.media.service.play', { track: 'https://x/film.mp4' });
    played.mockClear();
    const paused = () => sent.filter(([t, d]) => t.endsWith('sync.status') && d?.state === 2).length;
    // off the page: the browser pauses it
    m.el.dispatchEvent(new Event('pause'));
    document.body.append(m.el);
    vi.advanceTimersByTime(60);
    expect(played).toHaveBeenCalled();
    expect(paused()).toBe(0);
    // on the page, paused by OCP (or a tap): told, and it stays paused when it is drawn again
    m.handle('gui.player.media.service.pause', {});
    m.el.dispatchEvent(new Event('pause'));
    expect(paused()).toBe(1);
    played.mockClear();
    m.el.remove();
    m.el.dispatchEvent(new Event('pause'));
    document.body.append(m.el);
    vi.advanceTimersByTime(200);
    expect(played).not.toHaveBeenCalled();
    m.el.remove();
    vi.useRealTimers();
  });
  it('a seek bar once the length is known, which moves the video', () => {
    const m = new MediaService(() => {});
    expect(m.seekBar()).toBe(false);
    Object.defineProperty(m.el, 'duration', { value: 90, configurable: true });
    const bar = m.seekBar() as HTMLElement;
    const input = bar.querySelector('input') as HTMLInputElement;
    expect(input.max).toBe('90000');
    expect(bar.textContent).toContain('1:30');
    input.value = '30000';
    input.dispatchEvent(new Event('change'));
    expect(m.el.currentTime).toBe(30);
  });
  it('refuses a track the page cannot fetch', () => {
    const sent: string[] = [];
    const m = new MediaService((t) => void sent.push(t));
    m.handle('gui.player.media.service.play', { track: 'file:///home/film.mp4' });
    expect(m.el.getAttribute('src')).toBeNull();
    expect(sent).toEqual(['gui.player.media.service.current.media.status']);
  });
  it('the bridge forwards the player\'s messages both ways, and nothing else from the client', async () => {
    const chan = () => ({ sent: [] as Json[], onMessage: (_: string) => {}, onClose: () => {}, async open() {}, send(t: string) { this.sent.push(JSON.parse(t)); }, close() {} });
    const gui = chan(), core = chan();
    const bridge = new LegacyBridge(gui, core, { settleMs: 0 });
    const frames: Json[] = [];
    bridge.onMessage = (t) => frames.push(JSON.parse(t));
    await bridge.open();
    bridge.send(JSON.stringify({ type: 'hello' }));
    core.onMessage(JSON.stringify({ type: 'gui.player.media.service.play', data: { track: 'https://x' } }));
    expect(frames.pop()).toMatchObject({ type: 'status', event_name: 'gui.player.media.service.play' });
    bridge.send(JSON.stringify({ type: 'bus', msg_type: 'gui.player.media.service.sync.status', data: { state: 1 } }));
    bridge.send(JSON.stringify({ type: 'bus', msg_type: 'mycroft.stop', data: {} }));
    expect(core.sent.map((m) => m.type)).toEqual(['gui.player.media.service.sync.status']);
  });
});
