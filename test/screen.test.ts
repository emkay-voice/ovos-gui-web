import { describe, expect, it } from 'vitest';
import { faceLabel, inBedtime, take } from '../src/screen';

describe('the screen’s own settings', () => {
  it('takes only settings, each checked', () => {
    expect(take({ face: 'visage', speech: false, sleep_from: '23:15', sleep_to: '7:00', evil: 1 }, ['emkay', 'visage'])).toEqual({
      face: 'visage', speech: false, sleep_from: '23:15',
    });
    expect(take({ face: 'nope', savers: 'yes' }, ['emkay'])).toEqual({});
    expect(take(null, [])).toEqual({});
  });
  it('bedtime over midnight and within a day', () => {
    const at = (h: number, m = 0) => new Date(2026, 11, 18, h, m);
    expect(inBedtime(at(23, 30), '22:00', '06:00')).toBe(true);
    expect(inBedtime(at(5), '22:00', '06:00')).toBe(true);
    expect(inBedtime(at(12), '22:00', '06:00')).toBe(false);
    expect(inBedtime(at(14), '13:00', '15:00')).toBe(true);
    expect(inBedtime(at(15), '13:00', '15:00')).toBe(false);
  });
  it('a face pack’s name as a label', () => {
    expect(faceLabel('mark1')).toBe('Mark 1');
    expect(faceLabel('visage')).toBe('Visage');
  });
});
