import { describe, expect, it } from 'vitest';
import { svgWords } from '../src/templates';

const board = `<svg xmlns="http://www.w3.org/2000/svg"><text x="1">Fractions &amp; shapes</text><text>How many slices are</text><text font-weight="bold">coloured?</text></svg>`;

describe('svgWords: the words of a picture made of words', () => {
  it('reads an SVG board, base64 or not, its lines joined', () => {
    const b64 = 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(board)));
    expect(svgWords(b64)).toBe('Fractions & shapes How many slices are coloured?');
    expect(svgWords('data:image/svg+xml,' + encodeURIComponent(board))).toContain('How many slices are coloured?');
  });
  it('nothing from another picture', () => {
    expect(svgWords('https://example.org/a.svg')).toBe('');
    expect(svgWords('data:image/png;base64,AAAA')).toBe('');
  });
});
