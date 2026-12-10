import { describe, expect, it } from 'vitest';
import { parseDsl } from '../src/engine/dsl/dslParser';
import { DSL_PRESETS } from '../src/engine/dsl/presets';
import { exportComplexToSvg, exportScene2DToSvg } from '../src/engine/math/svgExport';

describe('svgExport 2D and Complex vector generation', () => {
  it('exports valid SVG strings without NaN attributes for 2D scenes', () => {
    const preset2d = DSL_PRESETS.find((p) => p.view === '2d')!;
    const scene = parseDsl(preset2d.dsl).scene;
    const svgDark = exportScene2DToSvg(scene, 'dark', 900, 560, true);
    const svgLight = exportScene2DToSvg(scene, 'light', 900, 560, true);

    expect(svgDark).toContain('<svg xmlns="http://www.w3.org/2000/svg"');
    expect(svgDark).toContain('</svg>');
    expect(svgDark).not.toContain('NaN');
    expect(svgLight).not.toContain('NaN');
    expect(svgDark).toContain('#121417');
    expect(svgLight).toContain('#f5f2eb');
  });

  it('exports valid SVG strings without NaN attributes for complex scenes', () => {
    const presetComplex = DSL_PRESETS.find((p) => p.view === 'complex')!;
    const scene = parseDsl(presetComplex.dsl).scene;
    const svg = exportComplexToSvg(scene, 'light', 800, 500);

    expect(svg).toContain('<ellipse');
    expect(svg).toContain('Re(z)');
    expect(svg).toContain('Im(z)');
    expect(svg).not.toContain('NaN');
    expect(svg).toContain('</svg>');
  });
});
