import { describe, expect, it } from 'vitest';
import { cDiv } from '../src/engine/math/complex';
import {
  getEffectiveComplexBounds,
  renderDomainColoringBuffer,
} from '../src/engine/math/domainColoring';

function luminance(rgba: Uint8ClampedArray, idx: number): number {
  return 0.2126 * rgba[idx] + 0.7152 * rgba[idx + 1] + 0.0722 * rgba[idx + 2];
}

describe('Domain coloring engine & conformal projection', () => {
  it('enforces 1:1 aspect ratio and encloses requested camera bounds', () => {
    const cam = { xMin: -3, xMax: 3, yMin: -2, yMax: 2 };
    const wide = getEffectiveComplexBounds(cam, 1200, 400);
    const widePxX = 1200 / (wide.xMax - wide.xMin);
    const widePxY = 400 / (wide.yMax - wide.yMin);
    expect(widePxX).toBeCloseTo(widePxY, 6);
    expect(wide.xMin).toBeLessThanOrEqual(cam.xMin + 1e-9);
    expect(wide.xMax).toBeGreaterThanOrEqual(cam.xMax - 1e-9);
    expect(wide.yMin).toBeLessThanOrEqual(cam.yMin + 1e-9);
    expect(wide.yMax).toBeGreaterThanOrEqual(cam.yMax - 1e-9);

    const tall = getEffectiveComplexBounds(cam, 400, 900);
    const tallPxX = 400 / (tall.xMax - tall.xMin);
    const tallPxY = 900 / (tall.yMax - tall.yMin);
    expect(tallPxX).toBeCloseTo(tallPxY, 6);
    expect(tall.xMin).toBeLessThanOrEqual(cam.xMin + 1e-9);
    expect(tall.xMax).toBeGreaterThanOrEqual(cam.xMax - 1e-9);
    expect(tall.yMin).toBeLessThanOrEqual(cam.yMin + 1e-9);
    expect(tall.yMax).toBeGreaterThanOrEqual(cam.yMax - 1e-9);
  });

  it('returns zeroed alpha buffer in off mode and finite bytes for pole 1/z at origin', () => {
    const off = renderDomainColoringBuffer({
      width: 16,
      height: 16,
      bounds: { xMin: -2, xMax: 2, yMin: -2, yMax: 2 },
      fn: (z) => z,
      theme: 'dark',
      mode: 'off',
    });
    expect(off.length).toBe(16 * 16 * 4);
    expect(off.every((v) => v === 0)).toBe(true);

    // Odd width/height puts center pixel directly on z = 0
    const poleBuf = renderDomainColoringBuffer({
      width: 21,
      height: 21,
      bounds: { xMin: -1, xMax: 1, yMin: -1, yMax: 1 },
      fn: (z) => cDiv({ re: 1, im: 0 }, z),
      theme: 'dark',
      mode: 'contours',
    });
    const centerIdx = (10 * 21 + 10) * 4;
    for (let k = 0; k < 4; k++) {
      expect(Number.isFinite(poleBuf[centerIdx + k])).toBe(true);
    }
    expect(poleBuf[centerIdx + 3]).toBeGreaterThan(0);
  });

  it('produces smooth transitions without hard sawtooth step jumps across |z| = 1 and |z| = 2', () => {
    const width = 200;
    const height = 21;
    const bounds = { xMin: 0.4, xMax: 2.6, yMin: -0.1, yMax: 0.1 };
    const buf = renderDomainColoringBuffer({
      width,
      height,
      bounds,
      fn: (z) => z,
      theme: 'dark',
      mode: 'smooth',
    });
    const row = 10;
    let maxLumJump = 0;
    for (let px = 1; px < width; px++) {
      const i0 = (row * width + (px - 1)) * 4;
      const i1 = (row * width + px) * 4;
      const diff = Math.abs(luminance(buf, i1) - luminance(buf, i0));
      if (diff > maxLumJump) maxLumJump = diff;
    }
    expect(maxLumJump).toBeLessThan(6);
  });

  it('draws higher-alpha isolines along |z| = 1 in contours mode and fades Moire near poles', () => {
    const width = 160;
    const height = 80;
    const bounds = { xMin: 0.2, xMax: 2.2, yMin: -0.5, yMax: 0.5 };
    const buf = renderDomainColoringBuffer({
      width,
      height,
      bounds,
      fn: (z) => z,
      theme: 'dark',
      mode: 'contours',
    });

    const row = 40;
    // Pixel near re = 1.0 (log2(|z|) = 0) vs pixel near re = 1.35 (far from 2^k)
    const pxOnLine = Math.floor(((1.0 - bounds.xMin) / (bounds.xMax - bounds.xMin)) * width);
    const pxOffLine = Math.floor(((1.35 - bounds.xMin) / (bounds.xMax - bounds.xMin)) * width);
    const alphaOn = buf[(row * width + pxOnLine) * 4 + 3];
    const alphaOff = buf[(row * width + pxOffLine) * 4 + 3];
    expect(alphaOn).toBeGreaterThan(alphaOff);
    expect(alphaOff).toBe(118);

    // Near z = 0 pole of f(z) = 1/z^3 at low pixel resolution, dense rings fade out smoothly
    const denseBuf = renderDomainColoringBuffer({
      width: 60,
      height: 60,
      bounds: { xMin: -0.6, xMax: 0.6, yMin: -0.6, yMax: 0.6 },
      fn: (z) => cDiv({ re: 1, im: 0 }, { re: z.re * z.re - z.im * z.im, im: 2 * z.re * z.im }),
      theme: 'dark',
      mode: 'contours',
    });
    const nearPoleIdx = (30 * 60 + 32) * 4;
    expect(denseBuf[nearPoleIdx + 3]).toBe(118);
  });
});
