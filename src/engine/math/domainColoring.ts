import { Complex, cAbs, cArg } from './complex';

export type ComplexColorMode = 'off' | 'smooth' | 'contours';

export interface ComplexBounds {
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
}

export interface DomainColoringOptions {
  width: number;
  height: number;
  bounds: ComplexBounds;
  fn: (z: Complex) => Complex;
  theme: 'dark' | 'light';
  mode: ComplexColorMode;
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const span = edge1 - edge0;
  if (span <= 0) return x >= edge1 ? 1 : 0;
  const t = Math.max(0, Math.min(1, (x - edge0) / span));
  return t * t * (3 - 2 * t);
}

export function getEffectiveComplexBounds(
  cam: ComplexBounds,
  width: number,
  height: number
): ComplexBounds {
  const safeW = Math.max(1, width);
  const safeH = Math.max(1, height);
  const spanX = Math.max(1e-9, cam.xMax - cam.xMin);
  const spanY = Math.max(1e-9, cam.yMax - cam.yMin);
  const scale = Math.min(safeW / spanX, safeH / spanY);
  const halfW = safeW / (2 * scale);
  const halfH = safeH / (2 * scale);
  const cx = 0.5 * (cam.xMin + cam.xMax);
  const cy = 0.5 * (cam.yMin + cam.yMax);
  return {
    xMin: cx - halfW,
    xMax: cx + halfW,
    yMin: cy - halfH,
    yMax: cy + halfH,
  };
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let r = 0;
  let g = 0;
  let b = 0;
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  return [
    Math.round((r + m) * 255),
    Math.round((g + m) * 255),
    Math.round((b + m) * 255),
  ];
}

export function renderDomainColoringBuffer(opts: DomainColoringOptions): Uint8ClampedArray {
  const { width, height, bounds, fn, theme, mode } = opts;
  const total = Math.max(0, width) * Math.max(0, height);
  const out = new Uint8ClampedArray(total * 4);
  if (mode === 'off' || width <= 0 || height <= 0) {
    return out;
  }

  const logRs = mode === 'contours' ? new Float32Array(total) : null;
  const sat = theme === 'dark' ? 0.56 : 0.5;
  const baseA = theme === 'dark' ? 118 : 96;
  const spanX = bounds.xMax - bounds.xMin;
  const spanY = bounds.yMax - bounds.yMin;
  const poleRgb: [number, number, number] = theme === 'dark' ? [242, 245, 250] : [255, 255, 255];
  const poleA = theme === 'dark' ? 145 : 160;

  // Pass 1: smooth continuous hue (argument) and luminance (modulus) without sawtooth jumps
  for (let py = 0; py < height; py++) {
    const im = bounds.yMax - ((py + 0.5) / height) * spanY;
    for (let px = 0; px < width; px++) {
      const re = bounds.xMin + ((px + 0.5) / width) * spanX;
      const val = fn({ re, im });
      const p = py * width + px;
      const idx = p * 4;

      if (!Number.isFinite(val.re) || !Number.isFinite(val.im)) {
        out[idx] = poleRgb[0];
        out[idx + 1] = poleRgb[1];
        out[idx + 2] = poleRgb[2];
        out[idx + 3] = poleA;
        if (logRs) logRs[p] = Number.NaN;
        continue;
      }

      const r = cAbs(val);
      if (!Number.isFinite(r) || r > 1e8) {
        out[idx] = poleRgb[0];
        out[idx + 1] = poleRgb[1];
        out[idx + 2] = poleRgb[2];
        out[idx + 3] = poleA;
        if (logRs) logRs[p] = Number.NaN;
        continue;
      }

      const arg = cArg(val);
      const hue = ((arg * 180) / Math.PI + 360) % 360;
      const t = (2 / Math.PI) * Math.atan(Math.pow(r, 0.55));
      const light = theme === 'dark' ? 0.17 + 0.54 * t : 0.34 + 0.5 * t;
      const [cr, cg, cb] = hslToRgb(hue, sat, light);

      out[idx] = cr;
      out[idx + 1] = cg;
      out[idx + 2] = cb;
      out[idx + 3] = baseA;

      if (logRs) {
        logRs[p] = Math.log2(Math.max(1e-12, r));
      }
    }
  }

  // Pass 2: antialiased screen-space isolines |f(z)| = 2^k with Moire fade near singularities
  if (mode === 'contours' && logRs) {
    const lineR = theme === 'dark' ? 248 : 15;
    const lineG = theme === 'dark' ? 250 : 23;
    const lineB = theme === 'dark' ? 252 : 42;

    for (let py = 0; py < height; py++) {
      for (let px = 0; px < width; px++) {
        const p = py * width + px;
        const c = logRs[p];
        if (!Number.isFinite(c)) continue;

        const rawLx = px > 0 ? logRs[p - 1] : c;
        const rawRx = px + 1 < width ? logRs[p + 1] : c;
        const rawTy = py > 0 ? logRs[p - width] : c;
        const rawBy = py + 1 < height ? logRs[p + width] : c;

        const lx = Number.isFinite(rawLx) ? rawLx : c;
        const rx = Number.isFinite(rawRx) ? rawRx : c;
        const ty = Number.isFinite(rawTy) ? rawTy : c;
        const by = Number.isFinite(rawBy) ? rawBy : c;

        const ddx = px > 0 && px + 1 < width ? 0.5 * (rx - lx) : rx - lx;
        const ddy = py > 0 && py + 1 < height ? 0.5 * (by - ty) : by - ty;
        const grad = Math.hypot(ddx, ddy);

        const distToInt = Math.abs(c - Math.round(c));
        const pxDist = distToInt / Math.max(grad, 1e-4);
        const moireFade = 1 - smoothstep(0.22, 0.52, grad);
        const lineStrength = (1 - smoothstep(0.45, 1.45, pxDist)) * 0.34 * moireFade;

        if (lineStrength > 1e-4) {
          const idx = p * 4;
          out[idx] = Math.round(out[idx] * (1 - lineStrength) + lineR * lineStrength);
          out[idx + 1] = Math.round(out[idx + 1] * (1 - lineStrength) + lineG * lineStrength);
          out[idx + 2] = Math.round(out[idx + 2] * (1 - lineStrength) + lineB * lineStrength);
          out[idx + 3] = Math.min(220, Math.round(baseA + lineStrength * 95));
        }
      }
    }
  }

  return out;
}
