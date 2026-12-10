import { describe, expect, it } from 'vitest';
import {
  adaptPlotColor,
  extractLevelSegments2D,
  parseHexRgb,
  relativeLuminanceRgb,
  sampleHeightColor,
  sampleNeutralColor,
  sampleSolidShadedColor,
} from '../src/engine/math/colorPalettes';

describe('colorPalettes & Marching Squares helpers', () => {
  it('darkens bright plot colors in light mode for high WCAG contrast on paper background', () => {
    const brightHex = '#facc15';
    expect(adaptPlotColor(brightHex, 'dark')).toBe(brightHex);

    const adapted = adaptPlotColor(brightHex, 'light');
    expect(adapted).not.toBe(brightHex);
    const rgb = parseHexRgb(adapted);
    expect(rgb).not.toBeNull();
    if (rgb) {
      const lum = relativeLuminanceRgb(rgb[0], rgb[1], rgb[2]);
      expect(lum).toBeLessThan(0.28);
    }

    const adaptedGreen = adaptPlotColor('#4ade80', 'light');
    const rgbG = parseHexRgb(adaptedGreen)!;
    expect(relativeLuminanceRgb(rgbG[0], rgbG[1], rgbG[2])).toBeLessThan(0.28);
  });

  it('produces valid [0,1] RGB triples across height, solid and neutral 3D surface modes', () => {
    for (const theme of ['dark', 'light'] as const) {
      for (const t of [0, 0.25, 0.5, 0.75, 1]) {
        for (const rgb of [
          sampleHeightColor(t, theme),
          sampleSolidShadedColor('#38bdf8', t, theme),
          sampleNeutralColor(t, theme),
        ]) {
          for (const ch of rgb) {
            expect(ch).toBeGreaterThanOrEqual(0);
            expect(ch).toBeLessThanOrEqual(1);
          }
        }
      }
    }
  });

  it('extracts closed circle intersection segments from a sampled 2D paraboloid grid', () => {
    const n = 20;
    const grid: number[][] = [];
    for (let iy = 0; iy <= n; iy++) {
      const y = -2 + (4 * iy) / n;
      const row: number[] = [];
      for (let ix = 0; ix <= n; ix++) {
        const x = -2 + (4 * ix) / n;
        row.push(x * x + y * y);
      }
      grid.push(row);
    }

    const segs = extractLevelSegments2D(grid, -2, 2, -2, 2, 1);
    expect(segs.length).toBeGreaterThan(16);
    for (const s of segs) {
      expect(Math.hypot(s.x1, s.y1)).toBeCloseTo(1, 1);
      expect(Math.hypot(s.x2, s.y2)).toBeCloseTo(1, 1);
    }
  });
});
