/**
 * The face over the bus, as visage's face_remote.dart: a face is a spec – a preset (a bundled face or a pack's
 * address) and, if wanted, other eyes, another mouth, a bigger mouth and other colours – and anyone on the bus can
 * change it (`ovos.face.set`), ask about it (`ovos.face.get`) or open the host's picker (`ovos.face.picker`).
 * `ovos.face.state` answers every change and question: the spec and the names there are for each part. visage's own
 * names (`visage.face.*`) are heard and answered too, so Emkay Blocks' face blocks work on either screen.
 */
import { Face, Manifest, Palette, resolve, styleNames } from './pack';
import { bundledFaces, loadFace } from './packs';
import { FALLBACKS, POSES } from './face';
import { SHEET } from './sheet';

export interface FaceSpec {
  preset: string;
  /** A data pack sent with the message itself (`ovos.face.set` {pack}): no code, so anyone on the bus may. */
  pack?: Manifest;
  eyes?: string;
  mouth?: string;
  mouthSize?: 'regular' | 'large';
  colours?: string | Partial<Palette>;
}

/** visage's colourways (face_palette.dart). */
export const COLOURWAYS: Record<string, Palette> = {
  visage: { eye: '#F5F5F5', eyeDim: '#6D6D6D', mouth: '#FFFFFF', accent: '#1E9BFF', led: '#70656A', matrix: '#E1F3FF', matrixGlow: '#ADDEFB' },
  ember: { eye: '#FFB547', eyeDim: '#5C3A12', mouth: '#FFE2B8', accent: '#FF5E1A', led: '#C9862E', matrix: '#FFD49A', matrixGlow: '#FFB25C' },
  mint: { eye: '#8FF0C8', eyeDim: '#2B5446', mouth: '#DFFFF0', accent: '#B28DFF', led: '#4FA884', matrix: '#C8FFE6', matrixGlow: '#7FE8C0' },
  rose: { eye: '#FFA8C0', eyeDim: '#5E3341', mouth: '#FFE0EA', accent: '#3FD3C6', led: '#B06A80', matrix: '#FFD6E3', matrixGlow: '#F59AB8' },
  ice: { eye: '#CDEEFF', eyeDim: '#3A5563', mouth: '#F0FAFF', accent: '#8C7BFF', led: '#6E95AA', matrix: '#D8F1FF', matrixGlow: '#9CD6F5' },
  mark1: { eye: '#70656A', eyeDim: '#2E292B', mouth: '#E1F3FF', accent: '#ADDEFB', led: '#70656A', matrix: '#E1F3FF', matrixGlow: '#ADDEFB' },
};
const TOKENS = ['eye', 'eyeDim', 'mouth', 'accent', 'led', 'matrix', 'matrixGlow'] as const;
const HEX = /^#[0-9a-fA-F]{6}$/;

/** The parts a spec may name: visage's eye and mouth styles are in its styles pack, loaded when first used. */
const VISAGE_EYES = ['lens', 'block', 'visor', 'aperture', 'mono', 'oval', 'pixel', 'dot', 'mark1-ring'];
const VISAGE_MOUTHS = ['outline', 'solid', 'mark1-matrix', 'waveform', 'bars', 'grille', 'orb', 'none'];

/** Every expression the face can be asked for. */
export const EXPRESSIONS = [...new Set(['rest', 'blink', 'surprised', 'waiting', 'sleepy', 'happy', ...Object.keys(POSES), ...Object.keys(SHEET), ...Object.keys(FALLBACKS)])];

/** What the parts of a spec can be: the state's `available`. */
export function available() {
  const reg = styleNames();
  return {
    preset: bundledFaces,
    eyes: [...new Set([...VISAGE_EYES, ...reg.eyes])],
    mouth: [...new Set([...VISAGE_MOUTHS, ...reg.mouth])],
    mouthSize: ['regular', 'large'],
    colours: Object.keys(COLOURWAYS),
    expression: EXPRESSIONS,
  };
}

/** A spec merged with what `set` asks for; unknown keys and bad values are left out (and named in `faults`). */
export function mergeSpec(spec: FaceSpec, data: Record<string, unknown>, faults: string[] = []): FaceSpec {
  const next: FaceSpec = { ...spec };
  if (data.pack && typeof data.pack === 'object') {
    const pack = data.pack as Manifest;
    if (pack.format === 'ovos-face/1' && typeof pack.name === 'string' && pack.layout) {
      next.pack = structuredClone(pack);
      next.preset = pack.name;
      delete next.eyes;
      delete next.mouth;
      delete next.mouthSize;
      delete next.colours;
    } else faults.push('pack (not an ovos-face/1 data pack)');
  } else if (typeof data.preset === 'string' && data.preset) {
    delete next.pack;
    next.preset = data.preset;
    // a new preset brings its own parts, unless this message names them too
    delete next.eyes;
    delete next.mouth;
    delete next.mouthSize;
    delete next.colours;
  }
  const can = available();
  for (const part of ['eyes', 'mouth'] as const) {
    const v = data[part];
    if (v === undefined) continue;
    if (v === null || v === '') delete next[part];
    else if (typeof v === 'string' && can[part].includes(v)) next[part] = v;
    else faults.push(`${part} ${JSON.stringify(v)}`);
  }
  if (data.mouthSize !== undefined) {
    if (data.mouthSize === 'regular' || data.mouthSize === 'large') next.mouthSize = data.mouthSize;
    else faults.push(`mouthSize ${JSON.stringify(data.mouthSize)}`);
  }
  const c = data.colours;
  if (c === null) delete next.colours;
  else if (typeof c === 'string') {
    if (COLOURWAYS[c.trim().toLowerCase()]) next.colours = c.trim().toLowerCase();
    else faults.push(`colours ${JSON.stringify(c)}`);
  } else if (c && typeof c === 'object') {
    const own: Partial<Palette> = {};
    for (const [k, v] of Object.entries(c)) {
      if ((TOKENS as readonly string[]).includes(k) && typeof v === 'string' && HEX.test(v)) own[k as keyof Palette] = v.toUpperCase();
      else faults.push(`colours.${k} ${JSON.stringify(v)}`);
    }
    next.colours = own;
  }
  return next;
}

/** A data pack sent inline: visage's styles are loaded first when it names one of them. */
async function packFace(pack: Manifest, options: { trustedOrigins?: string[] }): Promise<Face> {
  const name = (p: Manifest['eyes']) => (typeof p === 'string' ? p : p.style);
  const reg = styleNames();
  if (!reg.eyes.includes(name(pack.eyes)) || !reg.mouth.includes(name(pack.mouth))) await loadFace('robot', options);
  return resolve(pack);
}

/** The face a spec draws: its preset, with the parts it changes. */
export async function buildFace(spec: FaceSpec, options: { trustedOrigins?: string[] } = {}): Promise<Face> {
  const base = spec.pack ? await packFace(spec.pack, options) : await loadFace(spec.preset, options);
  if (!spec.eyes && !spec.mouth && !spec.mouthSize && !spec.colours) return base;
  const reg = styleNames();
  if ((spec.eyes && !reg.eyes.includes(spec.eyes)) || (spec.mouth && !reg.mouth.includes(spec.mouth))) {
    // visage's styles: registered by loading one of its faces
    await loadFace('robot', options);
  }
  const m: Manifest = structuredClone(base.manifest);
  m.name = 'custom';
  if (spec.eyes) m.eyes = spec.eyes;
  if (spec.mouth) m.mouth = spec.mouth;
  if (spec.colours) m.palette = { ...base.palette, ...(typeof spec.colours === 'string' ? COLOURWAYS[spec.colours] : spec.colours) };
  if (spec.mouthSize === 'large') {
    for (const l of [m.layout.full, m.layout.compact]) if (l) l.mouth = { ...l.mouth, w: l.mouth.w * 1.4 };
  }
  return resolve(m, base.baseUrl);
}
