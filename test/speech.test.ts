// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LINGER_MS, SpeechPage } from '../src/speech';

describe('show what is said', () => {
  let t = 0;
  beforeEach(() => {
    vi.useFakeTimers();
    t = 0;
  });
  afterEach(() => vi.useRealTimers());
  const advance = (ms: number) => {
    t += ms;
    vi.advanceTimersByTime(ms);
  };

  it('keeps a short answer on the face, and opens for a long one', () => {
    const s = new SpeechPage('long', () => {}, () => t);
    s.said('It is twenty past eight.');
    s.started();
    expect(s.open).toBe(false);
    s.ended();
    advance(10000);
    s.said('Once upon a time there was a little tin soldier who stood on one leg, as steady as the others on two.');
    s.started();
    expect(s.open).toBe(true);
  });

  it('never shows a line before it is spoken, and reveals it word by word over its visemes', () => {
    const s = new SpeechPage('always', () => {}, () => t);
    s.said('Why did the skeleton stay home?');
    s.said('It had no body to go with.');
    s.started();
    s.timing([['0', 0.5], ['3', 2.0]]);
    expect(s.el.textContent).not.toContain('no body');
    advance(1000);
    const half = s.el.textContent!.split(' ').length;
    expect(half).toBeGreaterThan(1);
    expect(half).toBeLessThan(6);
    advance(1500);
    s.ended();
    expect(s.el.textContent).toContain('stay home?');
    expect(s.el.textContent).not.toContain('no body');
    s.started();
    advance(5000);
    expect(s.el.textContent).toContain('no body to go with.');
  });

  it('a line right after another continues the page; it goes after a while, or at once on a new question', () => {
    const s = new SpeechPage('long', () => {}, () => t);
    s.said('Knock knock.');
    s.started();
    s.ended();
    advance(500);
    s.said("Who's there?");
    s.started();
    expect(s.open).toBe(true);
    s.ended();
    advance(LINGER_MS + 10);
    expect(s.open).toBe(false);
    s.said('One more line that is long enough to open the page on its own, surely, with plenty of words in it.');
    s.started();
    expect(s.open).toBe(true);
    s.close();
    expect(s.open).toBe(false);
  });

  it('goes at once when a skill asks for an expression after the line, so the face is seen big', () => {
    const s = new SpeechPage('always', () => {}, () => t);
    s.said('Here are some of my faces.');
    s.started();
    s.faceWanted();
    expect(s.open).toBe(true); // still speaking
    s.ended();
    advance(500);
    s.faceWanted();
    expect(s.open).toBe(false);
    s.said('I did not see that coming.');
    s.started();
    expect(s.open).toBe(true);
  });

  it('goes by itself when the audio never says it ended (stopped, cut off), so the face comes back', () => {
    const s = new SpeechPage('always', () => {}, () => t);
    s.said('Once upon a time there was a little tin soldier.');
    s.started();
    expect(s.open).toBe(true);
    advance(60000);
    expect(s.open).toBe(false);
  });

  it('a few words go in a big bubble, many at reading size', () => {
    const s = new SpeechPage('always', () => {}, () => t);
    s.said('Lettuce in!');
    s.started();
    expect(s.el.querySelector('.bubble')!.classList.contains('short')).toBe(true);
    s.said('Once upon a time there was a little tin soldier who stood on one leg, as steady as the others on two.');
    s.started();
    expect(s.el.querySelector('.bubble')!.classList.contains('short')).toBe(false);
  });

  it('off shows nothing', () => {
    const s = new SpeechPage('off', () => {}, () => t);
    s.said('Once upon a time there was a little tin soldier who stood on one leg, as steady as the others on two.');
    s.started();
    expect(s.open).toBe(false);
  });
});
