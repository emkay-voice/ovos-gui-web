/**
 * visage's other faces as code packs: its eye styles (block, visor, aperture, mono, oval, pixel, dot) and mouth
 * styles (solid, waveform, bars, grille, orb, none), with the Mark 1's ring and matrix, and the nine presets visage
 * ships (scanner, robot, retro, hybrid, camera, pod, led, orbit, buddy). Ported from ovos-gui-visage
 * (lib/face/styles/*.dart, styles.dart; Apache-2.0).
 *
 * Every eye style here follows where the face looks (a glance, thinking) by moving the slots a little, and an eyelid
 * (sleepy, tired, a yawn) cuts the eyes from the top, as visage's composed theme does for styles without a lid.
 */
import type { CodePack, EyeSlot, EyeStyle, FaceFrame, Manifest, MouthSlot, MouthStyle, PackApi, Palette } from '../../src/face/pack';
import mark1 from '../mark1/index';

const TAU = Math.PI * 2;
const HW = { unlit: '#12171C', housing: '#1B1E24', blade: '#262A31', panel: '#0A0C10' };

/** "#RRGGBB" at alpha a. */
const rgba = (hex: string, a: number) => {
  const n = parseInt(hex.slice(1, 7), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${Math.max(0, Math.min(1, a))})`;
};
const mix = (a: string, b: string, t: number) => {
  const p = parseInt(a.slice(1, 7), 16),
    q = parseInt(b.slice(1, 7), 16);
  const c = (s: number) => Math.round(((p >> s) & 255) * (1 - t) + ((q >> s) & 255) * t);
  return `rgb(${c(16)}, ${c(8)}, ${c(0)})`;
};
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** The viseme shapes (visemes.ts SHAPES), for mouths that read the opening as a signal. */
const SHAPE: Record<number, { w: number; up: number; down: number; smile: number }> = {
  0: { w: 46, up: 5, down: 30, smile: 4 },
  1: { w: 18, up: 20, down: 20, smile: 0 },
  2: { w: 22, up: 17, down: 17, smile: 0 },
  3: { w: 34, up: 4, down: 20, smile: 3 },
  4: { w: 56, up: 0, down: 0, smile: 7 },
  5: { w: 34, up: 11, down: 11, smile: 2 },
  6: { w: 16, up: 14, down: 14, smile: 0 },
};
const shape = (f: FaceFrame) => SHAPE[f.mode === 'speaking' ? f.viseme : 4] ?? SHAPE[4];
const opening = (f: FaceFrame) => (f.mode === 'speaking' ? (shape(f).up + shape(f).down) / 60 : 0);
const widthRatio = (f: FaceFrame) => (f.mode === 'speaking' ? shape(f).w / 56 : 1);
const smileRatio = (f: FaceFrame) => (f.mode === 'speaking' ? shape(f).smile / 7 : 1);
const slotH = (m: MouthSlot) => m.w / 2;

/** An eye style that follows the look and is cut by the lid, around `draw`. */
function eyes(draw: (ctx: CanvasRenderingContext2D, eyes: EyeSlot[], f: FaceFrame) => void, moves?: EyeStyle['moves']): EyeStyle {
  return {
    paint(ctx, slots, f) {
      const [lx, ly] = f.look ?? [0, 0];
      const moved = slots.map((s) => ({ x: s.x + lx * s.r * 0.35, y: s.y + ly * s.r * 0.35, r: s.r }));
      const lid = f.lid ?? 0;
      ctx.save();
      // a lid cuts the eyes from the top; shut (asleep), the style's own closed eye shows instead
      if (lid > 0.01 && lid < 0.95) {
        const top = Math.min(...moved.map((s) => s.y - 2 * s.r));
        const line = Math.min(...moved.map((s) => s.y - s.r + 2 * s.r * lid));
        ctx.beginPath();
        ctx.rect(-1e4, line, 2e4, 2e4);
        ctx.rect(-1e4, -1e4, 2e4, top + 1e4);
        ctx.clip('evenodd');
      }
      draw(ctx, moved, { ...f, eyeOpen: (f.lid ?? 0) >= 0.95 ? Math.min(f.eyeOpen, 0.08) : f.eyeOpen });
      ctx.restore();
    },
    moves,
  };
}

const block = eyes((ctx, slots, f) => {
  const think = f.mode === 'thinking',
    listen = f.mode === 'listening';
  slots.slice(0, 2).forEach((s, i) => {
    const side = i === 0 ? 1 : -1,
      r = s.r;
    const w = r * 1.1;
    const h = r * 1.3 * (listen ? 1.15 : 1) * clamp(f.eyeOpen, 0.06, 1) * (think ? 1.3 : 1);
    const cy = s.y - (think ? r * 0.1 : 0);
    ctx.save();
    if (think) {
      // the inner top corner cut away: the eyes slant in
      const top = cy - h / 2 - 1;
      ctx.beginPath();
      ctx.rect(-1e4, -1e4, 2e4, 2e4);
      ctx.moveTo(s.x + (side * w) / 2, top);
      ctx.lineTo(s.x - (side * w) / 2, top);
      ctx.lineTo(s.x + (side * w) / 2, top + 1 + h * 0.42);
      ctx.closePath();
      ctx.clip('evenodd');
    }
    ctx.fillStyle = listen ? f.palette.mouth : rgba(f.palette.eye, 0.95);
    ctx.beginPath();
    ctx.roundRect(s.x - w / 2, cy - h / 2, w, h, r * 0.22);
    ctx.fill();
    ctx.restore();
  });
});

const oval = eyes((ctx, slots, f) => {
  const think = f.mode === 'thinking',
    listen = f.mode === 'listening';
  slots.slice(0, 2).forEach((s, i) => {
    const side = i === 0 ? 1 : -1,
      r = s.r;
    const rx = r * 0.42;
    const ry = r * 0.72 * (listen ? 1.15 : 1) * clamp(f.eyeOpen, 0.05, 1) * (think ? 1.2 : 1);
    ctx.save();
    ctx.translate(s.x, s.y - (listen ? r * 0.12 : 0));
    ctx.rotate(side * (think ? 0.5 : 0.12));
    ctx.fillStyle = f.palette.accent;
    ctx.shadowColor = f.palette.accent;
    ctx.shadowBlur = r * 0.5;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, TAU);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = mix(f.palette.accent, f.palette.mouth, 0.835);
    ctx.beginPath();
    ctx.ellipse(0, 0, rx * 0.55, ry * 0.7, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
  });
});

const dot = eyes((ctx, slots, f) => {
  const think = f.mode === 'thinking',
    listen = f.mode === 'listening';
  slots.slice(0, 2).forEach((s, i) => {
    const side = i === 0 ? 1 : -1,
      r = s.r;
    const radius = r * 0.24 * (listen ? 1.35 : 1);
    ctx.fillStyle = f.palette.eye;
    ctx.beginPath();
    ctx.ellipse(s.x + (think ? side * r * 0.14 : 0), s.y + (think ? -r * 0.16 : 0), radius, radius * Math.max(f.eyeOpen, 0.12), 0, 0, TAU);
    ctx.fill();
  });
});

const pixel = eyes((ctx, slots, f) => {
  const think = f.mode === 'thinking';
  const open = clamp(f.eyeOpen, 0.02, 1) * (think ? 1.3 : 1);
  const pdx = think ? 1 : 0,
    pdy = think ? -1 : 0;
  const glow = f.mode === 'listening' ? 3.5 : 1.8;
  for (const s of slots) {
    const pitch = (s.r * 2) / 9,
      led = pitch * 0.36;
    ctx.fillStyle = HW.panel;
    ctx.beginPath();
    ctx.roundRect(s.x - pitch * 4.5, s.y - pitch * 4.5, pitch * 9, pitch * 9, pitch);
    ctx.fill();
    for (let row = 0; row < 8; row++)
      for (let col = 0; col < 8; col++) {
        const dx = col - 3.5,
          dy = row - 3.5;
        const disc = dx * dx + dy * dy <= 3.9 * 3.9;
        const pupil = (col === 3 + pdx || col === 4 + pdx) && (row === 3 + pdy || row === 4 + pdy);
        const lit = disc && !pupil && Math.abs(dy) < 4 * open;
        ctx.shadowBlur = lit ? led * glow * 2 : 0;
        ctx.shadowColor = f.palette.matrix;
        ctx.fillStyle = lit ? f.palette.matrix : HW.unlit;
        ctx.beginPath();
        ctx.arc(s.x + dx * pitch, s.y + dy * pitch, led, 0, TAU);
        ctx.fill();
      }
    ctx.shadowBlur = 0;
  }
});

function lens(ctx: CanvasRenderingContext2D, s: EyeSlot, f: FaceFrame, glass: string) {
  const think = f.mode === 'thinking',
    listen = f.mode === 'listening';
  const open = Math.max(0.03, f.eyeOpen) * (listen ? 1.2 : 1) * (think ? 0.55 : 1);
  const r = s.r,
    radius = r * 0.78;
  const iris = radius * 0.92 * Math.min(open, 1);
  const spin = f.elapsed * 0.3 + open * 1.2;
  ctx.save();
  ctx.translate(s.x, s.y);
  ctx.fillStyle = HW.housing;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.92, 0, TAU);
  ctx.fill();
  ctx.fillStyle = glass;
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, TAU);
  ctx.fill();
  // the blades: the glass ring minus the iris polygon
  ctx.fillStyle = HW.blade;
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, TAU);
  for (let k = 0; k < 8; k++) {
    const a = spin + (k * TAU) / 8;
    k ? ctx.lineTo(Math.cos(a) * iris, Math.sin(a) * iris) : ctx.moveTo(Math.cos(a) * iris, Math.sin(a) * iris);
  }
  ctx.closePath();
  ctx.fill('evenodd');
  ctx.strokeStyle = '#0B0C0F';
  ctx.lineWidth = r * 0.035;
  for (let k = 0; k < 8; k++) {
    const a = spin + (k * TAU) / 8;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * iris, Math.sin(a) * iris);
    ctx.lineTo(Math.cos(a + 0.3) * radius, Math.sin(a + 0.3) * radius);
    ctx.stroke();
  }
  const dart = think ? Math.sin(f.elapsed * 3) * iris * 0.25 : 0;
  ctx.fillStyle = '#0B0C0F';
  ctx.beginPath();
  ctx.arc(dart, 0, iris * 0.62, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = rgba(f.palette.mouth, 0.35);
  ctx.lineWidth = r * 0.03;
  ctx.beginPath();
  ctx.arc(dart, 0, iris * 0.5, 0, TAU);
  ctx.stroke();
  ctx.fillStyle = rgba(f.palette.mouth, 0.85);
  ctx.beginPath();
  ctx.arc(-iris * 0.28 + dart, -iris * 0.3, iris * 0.12, 0, TAU);
  ctx.fill();
  ctx.restore();
}
const aperture = eyes((ctx, slots, f) => slots.forEach((s) => lens(ctx, s, f, '#DFE7EF')), () => true);
const mono = eyes((ctx, slots, f) => {
  const [a, b] = slots;
  lens(ctx, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, r: a.r * 1.5 }, f, f.palette.accent);
}, () => true);

const visor = eyes((ctx, slots, f) => {
  const [a, b] = slots,
    r = a.r;
  const think = f.mode === 'thinking';
  const span = (b.x - a.x + r * 1.2) * (think ? 0.42 : 1);
  const cx = (a.x + b.x) / 2,
    cy = a.y;
  const pulse = think ? 0.65 + 0.35 * Math.sin(f.elapsed * 5) : 1;
  const h = r * 0.5 * clamp(f.eyeOpen, 0.06, 1) * (think ? 0.8 : 1);
  const g = ctx.createLinearGradient(cx - span / 2, 0, cx + span / 2, 0);
  g.addColorStop(0, f.palette.eyeDim);
  g.addColorStop(0.5, f.palette.eye);
  g.addColorStop(1, f.palette.eyeDim);
  ctx.globalAlpha = pulse;
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.roundRect(cx - span / 2, cy - h / 2, span, h, h / 2);
  ctx.fill();
  ctx.globalAlpha = 1;
  if (f.mode === 'listening') {
    const x = cx + (span / 2 - h) * Math.sin(f.elapsed * 2.4);
    const rg = ctx.createRadialGradient(x, cy, 0, x, cy, h * 1.4);
    rg.addColorStop(0, f.palette.accent);
    rg.addColorStop(1, rgba(f.palette.accent, 0));
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.arc(x, cy, h * 1.4, 0, TAU);
    ctx.fill();
  }
}, (m) => m === 'listening' || m === 'thinking');

// ------------------------------------------------------------------ mouths

const solid: MouthStyle = {
  paint(ctx, slot, f) {
    const k = slot.w / 200;
    ctx.save();
    ctx.translate(slot.x - 100 * k, slot.y - 50 * k);
    ctx.scale(k, k);
    ctx.fillStyle = ctx.strokeStyle = f.palette.mouth;
    if (f.mode === 'listening') {
      ctx.beginPath();
      ctx.arc(100, 50, 9 + 5 * Math.sin(f.elapsed * 3.2), 0, TAU);
      ctx.fill();
    } else if (f.mode === 'thinking') {
      ctx.translate(100, 50);
      ctx.rotate(-0.12 + 0.04 * Math.sin(f.elapsed * 1.5));
      ctx.beginPath();
      ctx.roundRect(-22, -6, 44, 12, 6);
      ctx.fill();
    } else {
      ctx.lineWidth = 8;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      f.lips.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.closePath();
      ctx.stroke();
      ctx.fill();
    }
    ctx.restore();
  },
  moves: (m) => m === 'listening' || m === 'thinking',
};

const waveform: MouthStyle = {
  paint(ctx, slot, f) {
    const h = slotH(slot);
    if (f.mode === 'thinking') {
      for (let i = -1; i <= 1; i++) {
        ctx.fillStyle = rgba(f.palette.mouth, 0.35 + 0.65 * Math.max(0, Math.sin(f.elapsed * 4 - i * 1.1)));
        ctx.beginPath();
        ctx.arc(slot.x + i * slot.w * 0.13, slot.y, slot.w * 0.035, 0, TAU);
        ctx.fill();
      }
      return;
    }
    const listen = f.mode === 'listening';
    const span = slot.w * 0.6 * (listen ? 1 : widthRatio(f));
    const amp = listen ? h * 0.08 : h * 0.42 * opening(f);
    const cycles = listen ? 3 : 2.5,
      lift = h * 0.16 * (listen ? 1 : smileRatio(f)),
      speed = listen ? 6 : 14;
    ctx.beginPath();
    for (let i = 0; i <= 64; i++) {
      const u = (i / 64) * 2 - 1;
      const y = slot.y - lift * (u * u - 0.5) - amp * (1 - u * u) * Math.sin(u * cycles * Math.PI + f.elapsed * speed);
      const x = slot.x + (u * span) / 2;
      i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    }
    ctx.lineWidth = slot.w * 0.05;
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.strokeStyle = listen ? f.palette.accent : f.palette.mouth;
    ctx.stroke();
  },
  moves: (m) => m !== 'rest',
};

const bars: MouthStyle = {
  paint(ctx, slot, f) {
    const n = 9,
      h = slotH(slot);
    const span = slot.w * 0.58,
      pitch = span / (n - 1),
      bw = pitch * 0.42;
    const listen = f.mode === 'listening',
      think = f.mode === 'thinking';
    const scan = Math.round(f.elapsed * 6) % (2 * (n - 1));
    ctx.fillStyle = listen ? f.palette.accent : f.palette.mouth;
    for (let i = 0; i < n; i++) {
      const u = (i - (n - 1) / 2) / ((n - 1) / 2);
      const stub = h * 0.07;
      let bh = stub;
      if (listen) bh = h * 0.16 * (1 + 0.6 * -Math.cos(((f.elapsed + (i % 3 === 0 ? 0.6 : i % 2 === 0 ? 0.3 : 0)) / 0.9) * TAU));
      else if (think) bh = scan === i || scan === 2 * (n - 1) - i ? h * 0.3 : stub;
      else if (f.mode === 'speaking' && Math.abs(u) <= widthRatio(f) + 0.01)
        bh = stub + h * 0.65 * opening(f) * (1 - u * u) * (0.85 + 0.15 * Math.sin(f.elapsed * 22 + i * 1.7));
      const smile = h * 0.14 * smileRatio(f) * (u * u - 0.5);
      ctx.beginPath();
      ctx.roundRect(slot.x + (u * span) / 2 - bw / 2, slot.y - smile - bh / 2, bw, bh, bw / 2);
      ctx.fill();
    }
  },
  moves: (m) => m !== 'rest',
};

const grille: MouthStyle = {
  paint(ctx, slot, f) {
    const n = 7,
      h = slotH(slot);
    const slat = h * 0.075,
      gap = slat * 0.7;
    const listen = f.mode === 'listening',
      think = f.mode === 'thinking';
    const span = slot.w * 0.5 * (f.mode === 'speaking' ? 0.6 + 0.4 * widthRatio(f) : 1);
    const scan = Math.floor(f.elapsed * 7) % (2 * (n - 1));
    const scanRow = scan < n ? scan : 2 * (n - 1) - scan;
    const colour = listen ? f.palette.accent : f.palette.mouth;
    for (let j = 0; j < n; j++) {
      const d = Math.abs(j - (n - 1) / 2);
      let lit = 0.18;
      if (listen) lit = 0.35 + 0.45 * (0.5 + 0.5 * Math.sin(f.elapsed * 4 - d));
      else if (think) lit = j === scanRow ? 1 : 0.18;
      else if (f.mode === 'speaking') lit = d <= (opening(f) * (n - 1)) / 2 + 0.01 ? 1 : 0.18;
      ctx.fillStyle = rgba(colour, lit);
      ctx.beginPath();
      ctx.roundRect(slot.x - span / 2, slot.y + (j - (n - 1) / 2) * (slat + gap) - slat / 2, span, slat, slat / 2);
      ctx.fill();
    }
  },
  moves: (m) => m === 'listening' || m === 'thinking',
};

const orb: MouthStyle = {
  paint(ctx, slot, f) {
    const r0 = Math.min(slot.w, slotH(slot)) * 0.3;
    const listen = f.mode === 'listening';
    ctx.lineWidth = slot.w * 0.04;
    ctx.lineCap = 'round';
    ctx.strokeStyle = listen ? f.palette.accent : f.palette.mouth;
    if (f.mode === 'thinking') {
      ctx.beginPath();
      ctx.arc(slot.x, slot.y, r0, f.elapsed * 3, f.elapsed * 3 + TAU * 0.7);
      ctx.stroke();
      return;
    }
    const open = opening(f);
    const r = listen ? r0 * (1 + 0.12 * Math.sin(f.elapsed * 3)) : r0 * (1 + 0.35 * open);
    if (f.mode === 'rest') ctx.strokeStyle = rgba(f.palette.mouth, 0.7);
    ctx.beginPath();
    ctx.arc(slot.x, slot.y, r, 0, TAU);
    ctx.stroke();
    if (f.mode !== 'speaking' || open <= 0.1) return;
    for (let k = 0; k < 3; k++) {
      const phase = (f.elapsed * 1.4 + k / 3) % 1;
      ctx.strokeStyle = rgba(f.palette.mouth, (1 - phase) * 0.6 * open);
      ctx.beginPath();
      ctx.arc(slot.x, slot.y, r + phase * r0 * 1.6, 0, TAU);
      ctx.stroke();
    }
  },
  moves: (m) => m !== 'rest',
};

const none: MouthStyle = { paint() {} };

/** The styles, under visage's names. */
export function register(api: PackApi): void {
  mark1.register(api);
  api.eyes('block', block);
  api.eyes('oval', oval);
  api.eyes('dot', dot);
  api.eyes('pixel', pixel);
  api.eyes('aperture', aperture);
  api.eyes('mono', mono);
  api.eyes('visor', visor);
  api.mouth('solid', solid);
  api.mouth('waveform', waveform);
  api.mouth('bars', bars);
  api.mouth('grille', grille);
  api.mouth('orb', orb);
  api.mouth('none', none);
}

/** visage's frame: eyes at ±130 on row 190, the mouth box on row 480 (PlainBackdrop). */
const LAYOUT = {
  full: { eyes: [{ x: 110, y: 190, r: 71 }, { x: 370, y: 190, r: 71 }], mouth: { x: 240, y: 480, w: 318 } },
};

function preset(name: string, title: string, eyes: string, mouth: string, palette?: Partial<Palette>): CodePack {
  const manifest: Manifest = {
    format: 'ovos-face/1',
    name,
    title,
    author: 'Oscillate Labs (ovos-gui-visage)',
    license: 'Apache-2.0',
    eyes,
    mouth,
    layout: LAYOUT,
    box: { x: 0, y: 75, w: 480, h: 470 },
    badge: { shape: 'circle', centre: [240, 310], radius: 363 },
    ...(palette ? { palette } : {}),
  };
  return { manifest, register };
}

/** visage's presets (styles.dart facePresets), but mark1, which has its own pack. */
export const PRESETS: Record<string, CodePack> = {
  scanner: preset('scanner', 'Scanner', 'visor', 'mark1-matrix'),
  robot: preset('robot', 'Robot', 'block', 'solid'),
  retro: preset('retro', 'Retro', 'mark1-ring', 'waveform'),
  hybrid: preset('hybrid', 'Hybrid', 'lens', 'mark1-matrix'),
  camera: preset('camera', 'Camera', 'aperture', 'grille'),
  pod: preset('pod', 'Pod', 'oval', 'none'),
  led: preset('led', 'LED', 'pixel', 'mark1-matrix'),
  orbit: preset('orbit', 'Orbit', 'mono', 'orb'),
  buddy: preset('buddy', 'Buddy', 'dot', 'bars'),
};
