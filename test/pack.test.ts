import { describe, expect, it } from 'vitest';
import { PackError, resolve, Manifest } from '../src/face/pack';
import { bundledFace, bundledFaces, loadFace } from '../src/face/packs';
import visage from '../packs/visage/pack.json';

const base = () => JSON.parse(JSON.stringify(visage)) as Manifest;

describe('face packs', () => {
  it('bundles visage, emkay and mark1, and visage\'s other faces', () => {
    expect(bundledFaces).toEqual(['visage', 'emkay', 'mark1', 'scanner', 'robot', 'retro', 'hybrid', 'camera', 'pod', 'led', 'orbit', 'buddy']);
    expect(bundledFace('visage')?.badge).toEqual({ shape: 'circle', centre: [240, 310], radius: 363, corner: 363 });
    expect(bundledFace('mark1')).toBeNull(); // a code pack loads on demand
  });

  it('loads the Mark 1 code pack, which registers its own styles', async () => {
    const face = await loadFace('mark1');
    expect(face.manifest.name).toBe('mark1');
    expect(face.eyes.options.style).toBe('mark1-ring');
    expect(face.backdrop?.options.style).toBe('mark1-plate');
    expect(face.layout.compact).not.toBe(face.layout.full);
    expect(face.palette.matrix).toBe('#E1F3FF');
  });

  it('fills missing colours from visage', () => {
    const m = { ...base(), palette: { eye: '#FFB547' } };
    const face = resolve(m);
    expect(face.palette.eye).toBe('#FFB547');
    expect(face.palette.accent).toBe('#1E9BFF');
  });

  it('refuses what it cannot paint', () => {
    expect(() => resolve({ ...base(), format: 'ovos-face/2' })).toThrow(PackError);
    expect(() => resolve({ ...base(), name: 'Bad Name' })).toThrow(PackError);
    expect(() => resolve({ ...base(), eyes: 'nope' })).toThrow(/no eye style nope/);
    expect(() => resolve({ ...base(), backdrop: { style: 'nope' } })).toThrow(/no backdrop/);
    expect(() => resolve({ ...base(), layout: { full: { eyes: [], mouth: { x: 1, y: 1, w: 1 } } } })).toThrow(PackError);
    expect(() => resolve({ ...base(), badge: { shape: 'star' as 'circle', radius: 1 } })).toThrow(PackError);
  });

  it('takes code packs only from trusted origins', async () => {
    await expect(loadFace('https://faces.example/evil.js')).rejects.toThrow(/not trusted/);
    await expect(loadFace('ftp://faces.example/x.json')).rejects.toThrow(/http/);
    await expect(loadFace('unknown-face')).rejects.toThrow(PackError);
  });
  it('loads each of visage\'s other faces with its styles', async () => {
    for (const name of ['scanner', 'robot', 'retro', 'hybrid', 'camera', 'pod', 'led', 'orbit', 'buddy']) {
      const face = await loadFace(name);
      expect(face.manifest.name).toBe(name);
      expect(face.eyes.style.paint).toBeTypeOf('function');
      expect(face.mouth.style.paint).toBeTypeOf('function');
    }
  });
});
