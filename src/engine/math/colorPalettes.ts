export type SurfaceColorMode = 'height' | 'solid' | 'neutral';

export interface Segment2D {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function sampleStops(
  stops: ReadonlyArray<[number, number, number]>,
  t: number
): [number, number, number] {
  const clamped = clamp01(t);
  const scaled = clamped * (stops.length - 1);
  const idx = Math.min(stops.length - 2, Math.floor(scaled));
  const local = scaled - idx;
  const c0 = stops[idx];
  const c1 = stops[idx + 1];
  return [
    lerp(c0[0], c1[0], local),
    lerp(c0[1], c1[1], local),
    lerp(c0[2], c1[2], local),
  ];
}

const HEIGHT_STOPS_DARK: ReadonlyArray<[number, number, number]> = [
  [0x2b / 255, 0x4c / 255, 0x7e / 255],
  [0x2a / 255, 0x8c / 255, 0x82 / 255],
  [0xe5 / 255, 0xa9 / 255, 0x3c / 255],
  [0xd9 / 255, 0x6b / 255, 0x43 / 255],
];

const HEIGHT_STOPS_LIGHT: ReadonlyArray<[number, number, number]> = [
  [0x1e / 255, 0x3a / 255, 0x6d / 255],
  [0x14 / 255, 0x6c / 255, 0x65 / 255],
  [0xb8 / 255, 0x6b / 255, 0x11 / 255],
  [0xb3 / 255, 0x3c / 255, 0x2e / 255],
];

const NEUTRAL_STOPS_DARK: ReadonlyArray<[number, number, number]> = [
  [0x3a / 255, 0x42 / 255, 0x50 / 255],
  [0x67 / 255, 0x73 / 255, 0x85 / 255],
  [0xa4 / 255, 0xaf / 255, 0xc0 / 255],
];

const NEUTRAL_STOPS_LIGHT: ReadonlyArray<[number, number, number]> = [
  [0x5c / 255, 0x63 / 255, 0x70 / 255],
  [0x86 / 255, 0x8b / 255, 0x94 / 255],
  [0xb6 / 255, 0xb2 / 255, 0xa8 / 255],
];

export function parseHexRgb(hex: string): [number, number, number] | null {
  const m = hex.trim().match(/^#([0-9a-fA-F]{6})$/);
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHex(r: number, g: number, b: number): string {
  const toByte = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${toByte(r)}${toByte(g)}${toByte(b)}`;
}

function srgbChannelToLinear(c: number): number {
  const norm = c / 255;
  return norm <= 0.03928 ? norm / 12.92 : Math.pow((norm + 0.055) / 1.055, 2.4);
}

export function relativeLuminanceRgb(r: number, g: number, b: number): number {
  return (
    0.2126 * srgbChannelToLinear(r) +
    0.7152 * srgbChannelToLinear(g) +
    0.0722 * srgbChannelToLinear(b)
  );
}

export function sampleHeightColor(t: number, theme: 'dark' | 'light'): [number, number, number] {
  return sampleStops(theme === 'dark' ? HEIGHT_STOPS_DARK : HEIGHT_STOPS_LIGHT, t);
}

export function sampleSolidShadedColor(
  hex: string,
  t: number,
  theme: 'dark' | 'light'
): [number, number, number] {
  const rgb = parseHexRgb(hex) ?? [0x38, 0xbd, 0xf8];
  const factor = theme === 'dark' ? lerp(0.78, 1.14, clamp01(t)) : lerp(0.68, 1.04, clamp01(t));
  return [
    clamp01((rgb[0] / 255) * factor),
    clamp01((rgb[1] / 255) * factor),
    clamp01((rgb[2] / 255) * factor),
  ];
}

export function sampleNeutralColor(t: number, theme: 'dark' | 'light'): [number, number, number] {
  return sampleStops(theme === 'dark' ? NEUTRAL_STOPS_DARK : NEUTRAL_STOPS_LIGHT, t);
}

export function adaptPlotColor(hex: string, theme: 'dark' | 'light'): string {
  if (theme === 'dark') return hex;
  const rgb = parseHexRgb(hex);
  if (!rgb) return hex;
  const lum = relativeLuminanceRgb(rgb[0], rgb[1], rgb[2]);
  if (lum <= 0.36) return hex;

  // Preserve hue while darkening bright neon/pastel inks for crisp readability on #f5f2eb paper
  const targetLum = 0.19;
  const scale = Math.pow(targetLum / lum, 1 / 2.2);
  return rgbToHex(rgb[0] * scale, rgb[1] * scale, rgb[2] * scale);
}

export function extractLevelSegments2D(
  grid: number[][],
  xMin: number,
  xMax: number,
  yMin: number,
  yMax: number,
  level: number
): Segment2D[] {
  const ny = grid.length - 1;
  if (ny <= 0) return [];
  const nx = grid[0].length - 1;
  if (nx <= 0) return [];

  const dx = (xMax - xMin) / nx;
  const dy = (yMax - yMin) / ny;
  const segments: Segment2D[] = [];

  const interp = (
    p1x: number,
    p1y: number,
    v1: number,
    p2x: number,
    p2y: number,
    v2: number
  ) => {
    const denom = v2 - v1;
    const t = Math.abs(denom) < 1e-9 ? 0.5 : (level - v1) / denom;
    return { x: p1x + t * (p2x - p1x), y: p1y + t * (p2y - p1y) };
  };

  for (let iy = 0; iy < ny; iy++) {
    const y0 = yMin + iy * dy;
    const y1 = y0 + dy;
    const row0 = grid[iy];
    const row1 = grid[iy + 1];
    for (let ix = 0; ix < nx; ix++) {
      const v00 = row0[ix];
      const v10 = row0[ix + 1];
      const v11 = row1[ix + 1];
      const v01 = row1[ix];
      if (
        !Number.isFinite(v00) ||
        !Number.isFinite(v10) ||
        !Number.isFinite(v11) ||
        !Number.isFinite(v01)
      ) {
        continue;
      }

      const x0 = xMin + ix * dx;
      const x1 = x0 + dx;
      const pts: Array<{ x: number; y: number }> = [];
      if ((v00 - level) * (v10 - level) <= 0 && v00 !== v10) pts.push(interp(x0, y0, v00, x1, y0, v10));
      if ((v10 - level) * (v11 - level) <= 0 && v10 !== v11) pts.push(interp(x1, y0, v10, x1, y1, v11));
      if ((v11 - level) * (v01 - level) <= 0 && v11 !== v01) pts.push(interp(x1, y1, v11, x0, y1, v01));
      if ((v01 - level) * (v00 - level) <= 0 && v01 !== v00) pts.push(interp(x0, y1, v01, x0, y0, v00));

      if (pts.length >= 2) {
        segments.push({ x1: pts[0].x, y1: pts[0].y, x2: pts[1].x, y2: pts[1].y });
      }
      if (pts.length === 4) {
        segments.push({ x1: pts[2].x, y1: pts[2].y, x2: pts[3].x, y2: pts[3].y });
      }
    }
  }

  return segments;
}
