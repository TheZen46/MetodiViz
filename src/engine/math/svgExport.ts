import { buildParamScope, compileRealExpr } from '../dsl/runtime';
import {
  ContourObject,
  CurveObject,
  DomainObject,
  LevelSetObject,
  PlotObject,
  PointObject,
  PoleObject,
  SceneSpec,
  VectorFieldObject,
} from '../dsl/types';
import { adaptPlotColor, extractLevelSegments2D } from './colorPalettes';
import { getEffectiveComplexBounds } from './domainColoring';
import { isInsideEllipse } from './numerics';

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmt(n: number): string {
  return Number.isFinite(n) ? n.toFixed(2) : '0';
}

function niceStep(span: number): number {
  const safeSpan = Math.max(1e-6, span);
  const raw = safeSpan / 10;
  const pow10 = Math.pow(10, Math.floor(Math.log10(raw)));
  const norm = raw / pow10;
  if (norm > 5) return 5 * pow10;
  if (norm > 2) return 2 * pow10;
  return pow10;
}

export function exportScene2DToSvg(
  scene: SceneSpec,
  theme: 'dark' | 'light',
  width = 900,
  height = 560,
  equalAspect = false
): string {
  const scope = buildParamScope(scene);
  const rawBounds = {
    xMin: scene.range.x[0],
    xMax: scene.range.x[1],
    yMin: scene.range.y[0],
    yMax: scene.range.y[1],
  };
  const cam = equalAspect ? getEffectiveComplexBounds(rawBounds, width, height) : rawBounds;
  const spanX = Math.max(1e-6, cam.xMax - cam.xMin);
  const spanY = Math.max(1e-6, cam.yMax - cam.yMin);
  const sx = (x: number) => ((x - cam.xMin) / spanX) * width;
  const sy = (y: number) => height - ((y - cam.yMin) / spanY) * height;

  const bg = theme === 'dark' ? '#121417' : '#f5f2eb';
  const gridCol = theme === 'dark' ? 'rgba(148,163,184,0.18)' : 'rgba(100,116,139,0.20)';
  const axisCol = theme === 'dark' ? '#64748b' : '#475569';
  const textCol = theme === 'dark' ? '#edeae2' : '#17191e';

  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">`,
    `<rect width="${width}" height="${height}" fill="${bg}" />`,
  ];

  // Grid
  const stepX = niceStep(spanX);
  const stepY = niceStep(spanY);
  for (let gx = Math.ceil(cam.xMin / stepX) * stepX; gx <= cam.xMax + 1e-9; gx += stepX) {
    const px = sx(gx);
    parts.push(`<line x1="${fmt(px)}" y1="0" x2="${fmt(px)}" y2="${height}" stroke="${gridCol}" stroke-width="1" />`);
  }
  for (let gy = Math.ceil(cam.yMin / stepY) * stepY; gy <= cam.yMax + 1e-9; gy += stepY) {
    const py = sy(gy);
    parts.push(`<line x1="0" y1="${fmt(py)}" x2="${width}" y2="${fmt(py)}" stroke="${gridCol}" stroke-width="1" />`);
  }

  // Axes
  if (cam.yMin <= 0 && cam.yMax >= 0) {
    const y0 = sy(0);
    parts.push(`<line x1="0" y1="${fmt(y0)}" x2="${width}" y2="${fmt(y0)}" stroke="${axisCol}" stroke-width="1.5" />`);
  }
  if (cam.xMin <= 0 && cam.xMax >= 0) {
    const x0 = sx(0);
    parts.push(`<line x1="${fmt(x0)}" y1="0" x2="${fmt(x0)}" y2="${height}" stroke="${axisCol}" stroke-width="1.5" />`);
  }

  // Domains
  const domains = scene.objects.filter((o): o is DomainObject => o.kind === 'domain' && o.visible);
  for (const dom of domains) {
    const aFn = compileRealExpr(dom.aExpr, scope);
    const bFn = compileRealExpr(dom.bExpr, scope);
    const alphaFn = compileRealExpr(dom.alphaExpr, scope);
    const betaFn = compileRealExpr(dom.betaExpr, scope);
    if (!aFn || !bFn || !alphaFn || !betaFn) continue;
    const a = aFn({});
    const b = bFn({});
    const samples = 60;
    const polyPts: string[] = [];
    for (let i = 0; i <= samples; i++) {
      const x = a + ((b - a) * i) / samples;
      const y = alphaFn({ x });
      if (Number.isFinite(y)) polyPts.push(`${fmt(sx(x))},${fmt(sy(y))}`);
    }
    for (let i = samples; i >= 0; i--) {
      const x = a + ((b - a) * i) / samples;
      const y = betaFn({ x });
      if (Number.isFinite(y)) polyPts.push(`${fmt(sx(x))},${fmt(sy(y))}`);
    }
    if (polyPts.length >= 3) {
      parts.push(
        `<polygon points="${polyPts.join(' ')}" fill="rgba(52,211,153,0.14)" stroke="${adaptPlotColor(dom.color, theme)}" stroke-width="2" />`
      );
    }
  }

  // Vector Fields
  const vfs = scene.objects.filter((o): o is VectorFieldObject => o.kind === 'vectorfield' && o.visible);
  for (const vf of vfs) {
    const F1 = compileRealExpr(vf.fxExpr, scope);
    const F2 = compileRealExpr(vf.fyExpr, scope);
    if (!F1 || !F2) continue;
    const cols = 14;
    const rows = 10;
    const cw = spanX / cols;
    const ch = spanY / rows;
    const maxLen = Math.min(cw, ch) * 0.7;
    const col = adaptPlotColor(vf.color, theme);
    for (let ix = 0; ix < cols; ix++) {
      for (let iy = 0; iy < rows; iy++) {
        const x = cam.xMin + (ix + 0.5) * cw;
        const y = cam.yMin + (iy + 0.5) * ch;
        const vx = F1({ x, y });
        const vy = F2({ x, y });
        const mag = Math.hypot(vx, vy);
        if (!Number.isFinite(mag) || mag < 1e-6) continue;
        const sc = (maxLen * Math.min(1, mag / 2.2)) / mag;
        const x2 = sx(x + vx * sc);
        const y2 = sy(y + vy * sc);
        parts.push(
          `<line x1="${fmt(sx(x))}" y1="${fmt(sy(y))}" x2="${fmt(x2)}" y2="${fmt(y2)}" stroke="${col}" stroke-width="1.3" />`
        );
      }
    }
  }

  // Level sets
  const levelSets = scene.objects.filter((o): o is LevelSetObject => o.kind === 'levelset' && o.visible);
  for (const ls of levelSets) {
    const fn = compileRealExpr(ls.expr, scope);
    if (!fn) continue;
    const n = 56;
    const dx = spanX / n;
    const dy = spanY / n;
    const grid: number[][] = [];
    for (let iy = 0; iy <= n; iy++) {
      const y = cam.yMin + iy * dy;
      const row: number[] = [];
      for (let ix = 0; ix <= n; ix++) {
        row.push(fn({ x: cam.xMin + ix * dx, y }));
      }
      grid.push(row);
    }
    const col = adaptPlotColor(ls.color, theme);
    for (const cVal of ls.levels) {
      const segs = extractLevelSegments2D(grid, cam.xMin, cam.xMax, cam.yMin, cam.yMax, cVal);
      for (const s of segs) {
        parts.push(
          `<line x1="${fmt(sx(s.x1))}" y1="${fmt(sy(s.y1))}" x2="${fmt(sx(s.x2))}" y2="${fmt(sy(s.y2))}" stroke="${col}" stroke-width="2" />`
        );
      }
    }
  }

  // Plots
  const plots = scene.objects.filter((o): o is PlotObject => o.kind === 'plot' && o.visible);
  for (const pObj of plots) {
    const fn = compileRealExpr(pObj.expr, scope);
    if (!fn) continue;
    const samples = 300;
    const pathD: string[] = [];
    let drawing = false;
    let prevY: number | null = null;
    for (let i = 0; i <= samples; i++) {
      const x = cam.xMin + (spanX * i) / samples;
      const y = fn({ x });
      if (!Number.isFinite(y) || Math.abs(y) > 1e5) {
        drawing = false;
        prevY = null;
        continue;
      }
      if (prevY !== null && Math.abs(y - prevY) > spanY * 0.65) {
        drawing = false;
      }
      pathD.push(`${drawing ? 'L' : 'M'} ${fmt(sx(x))} ${fmt(sy(y))}`);
      drawing = true;
      prevY = y;
    }
    if (pathD.length > 0) {
      parts.push(
        `<path d="${pathD.join(' ')}" fill="none" stroke="${adaptPlotColor(pObj.color, theme)}" stroke-width="2.4"${pObj.dashed ? ' stroke-dasharray="6 4"' : ''} />`
      );
    }
  }

  // 2D Curves
  const curves = scene.objects.filter((o): o is CurveObject => o.kind === 'curve' && o.visible);
  for (const cObj of curves) {
    const fx = compileRealExpr(cObj.xExpr, scope);
    const fy = compileRealExpr(cObj.yExpr, scope);
    const tMinFn = compileRealExpr(cObj.tMin, scope);
    const tMaxFn = compileRealExpr(cObj.tMax, scope);
    if (!fx || !fy || !tMinFn || !tMaxFn) continue;
    const tMin = tMinFn({});
    const tMax = tMaxFn({});
    const pts: string[] = [];
    for (let i = 0; i <= 180; i++) {
      const t = tMin + ((tMax - tMin) * i) / 180;
      const x = fx({ t });
      const y = fy({ t });
      if (Number.isFinite(x) && Number.isFinite(y)) pts.push(`${fmt(sx(x))},${fmt(sy(y))}`);
    }
    if (pts.length >= 2) {
      parts.push(
        `<polyline points="${pts.join(' ')}" fill="none" stroke="${adaptPlotColor(cObj.color, theme)}" stroke-width="2.4" />`
      );
    }
  }

  // Points
  const points = scene.objects.filter((o): o is PointObject => o.kind === 'point' && o.visible);
  for (const pt of points) {
    const px = sx(pt.x);
    const py = sy(pt.y);
    parts.push(
      `<circle cx="${fmt(px)}" cy="${fmt(py)}" r="5.5" fill="${adaptPlotColor(pt.color, theme)}" stroke="${bg}" stroke-width="1.5" />`
    );
    if (pt.label) {
      parts.push(
        `<text x="${fmt(px + 9)}" y="${fmt(py - 5)}" font-family="system-ui, sans-serif" font-size="12" font-weight="700" fill="${textCol}">${escapeXml(pt.label)}</text>`
      );
    }
  }

  parts.push('</svg>');
  return parts.join('\n');
}

export function exportComplexToSvg(
  scene: SceneSpec,
  theme: 'dark' | 'light',
  width = 900,
  height = 560
): string {
  const cam = getEffectiveComplexBounds(
    {
      xMin: scene.range.x[0],
      xMax: scene.range.x[1],
      yMin: scene.range.y[0],
      yMax: scene.range.y[1],
    },
    width,
    height
  );
  const spanX = Math.max(1e-6, cam.xMax - cam.xMin);
  const spanY = Math.max(1e-6, cam.yMax - cam.yMin);
  const sx = (x: number) => ((x - cam.xMin) / spanX) * width;
  const sy = (y: number) => height - ((y - cam.yMin) / spanY) * height;

  const bg = theme === 'dark' ? '#121417' : '#f5f2eb';
  const gridCol = theme === 'dark' ? 'rgba(226,232,240,0.16)' : 'rgba(15,23,42,0.14)';
  const axisCol = theme === 'dark' ? '#cbd5e1' : '#334155';
  const textCol = theme === 'dark' ? '#f8fafc' : '#0f172a';

  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">`,
    `<rect width="${width}" height="${height}" fill="${bg}" />`,
  ];

  const step = niceStep(Math.max(spanX, spanY));
  for (let gx = Math.ceil(cam.xMin / step) * step; gx <= cam.xMax + 1e-9; gx += step) {
    parts.push(`<line x1="${fmt(sx(gx))}" y1="0" x2="${fmt(sx(gx))}" y2="${height}" stroke="${gridCol}" stroke-width="1" />`);
  }
  for (let gy = Math.ceil(cam.yMin / step) * step; gy <= cam.yMax + 1e-9; gy += step) {
    parts.push(`<line x1="0" y1="${fmt(sy(gy))}" x2="${width}" y2="${fmt(sy(gy))}" stroke="${gridCol}" stroke-width="1" />`);
  }

  if (cam.yMin <= 0 && cam.yMax >= 0) {
    parts.push(`<line x1="0" y1="${fmt(sy(0))}" x2="${width}" y2="${fmt(sy(0))}" stroke="${axisCol}" stroke-width="1.5" />`);
  }
  if (cam.xMin <= 0 && cam.xMax >= 0) {
    parts.push(`<line x1="${fmt(sx(0))}" y1="0" x2="${fmt(sx(0))}" y2="${height}" stroke="${axisCol}" stroke-width="1.5" />`);
  }
  parts.push(
    `<text x="${width - 42}" y="${fmt(Math.max(16, Math.min(height - 10, sy(0) - 6)))}" font-family="system-ui, sans-serif" font-size="12" font-weight="700" fill="${textCol}">Re(z)</text>`,
    `<text x="${fmt(Math.max(8, Math.min(width - 40, sx(0) + 8)))}" y="16" font-family="system-ui, sans-serif" font-size="12" font-weight="700" fill="${textCol}">Im(z)</text>`
  );

  const contours = scene.objects.filter((o): o is ContourObject => o.kind === 'contour' && o.visible);
  const poles = scene.objects.filter((o): o is PoleObject => o.kind === 'pole' && o.visible);
  const mainContour = contours[0];

  for (const cObj of contours) {
    const col = adaptPlotColor(cObj.color, theme);
    const rxPx = (cObj.rx / spanX) * width;
    const ryPx = (cObj.ry / spanY) * height;
    parts.push(
      `<ellipse cx="${fmt(sx(cObj.cx))}" cy="${fmt(sy(cObj.cy))}" rx="${fmt(rxPx)}" ry="${fmt(ryPx)}" fill="none" stroke="${col}" stroke-width="2.8" />`,
      `<text x="${fmt(sx(cObj.cx + cObj.rx * 0.72) + 6)}" y="${fmt(sy(cObj.cy + cObj.ry * 0.72) - 6)}" font-family="system-ui, sans-serif" font-size="13" font-weight="700" fill="${col}">${escapeXml(cObj.id)}</text>`
    );
  }

  for (const p of poles) {
    const hasContour = Boolean(mainContour);
    const inside = mainContour
      ? isInsideEllipse({ re: p.re, im: p.im }, mainContour.cx, mainContour.cy, mainContour.rx, mainContour.ry)
      : false;
    const px = sx(p.re);
    const py = sy(p.im);
    const col = hasContour
      ? adaptPlotColor(inside ? '#22c55e' : '#f59e0b', theme)
      : adaptPlotColor(p.color || (theme === 'dark' ? '#e5a93c' : '#9a4d08'), theme);

    if (inside && mainContour) {
      const ckRadius = Math.min(mainContour.rx, mainContour.ry) * 0.16;
      if (scene.overlay?.showCircles) {
        const rxPx = Math.abs(sx(p.re + ckRadius) - px);
        const ryPx = Math.abs(sy(p.im + ckRadius) - py);
        parts.push(
          `<ellipse cx="${fmt(px)}" cy="${fmt(py)}" rx="${fmt(rxPx)}" ry="${fmt(ryPx)}" fill="none" stroke="${adaptPlotColor('#22c55e', theme)}" stroke-width="2" />`
        );
      }
      if (scene.overlay?.showCuts) {
        const ang = Math.atan2(p.im - mainContour.cy, p.re - mainContour.cx);
        const bx = mainContour.cx + mainContour.rx * Math.cos(ang);
        const by = mainContour.cy + mainContour.ry * Math.sin(ang);
        const cxStart = p.re + ckRadius * Math.cos(ang);
        const cyStart = p.im + ckRadius * Math.sin(ang);
        parts.push(
          `<line x1="${fmt(sx(cxStart))}" y1="${fmt(sy(cyStart))}" x2="${fmt(sx(bx))}" y2="${fmt(sy(by))}" stroke="${adaptPlotColor('#facc15', theme)}" stroke-width="2" />`
        );
      }
    }

    parts.push(
      `<line x1="${fmt(px - 6)}" y1="${fmt(py - 6)}" x2="${fmt(px + 6)}" y2="${fmt(py + 6)}" stroke="${col}" stroke-width="2.5" />`,
      `<line x1="${fmt(px + 6)}" y1="${fmt(py - 6)}" x2="${fmt(px - 6)}" y2="${fmt(py + 6)}" stroke="${col}" stroke-width="2.5" />`
    );
    const lbl = hasContour ? `${p.label ?? p.id} ${inside ? '(dentro)' : '(fuori)'}` : (p.label ?? p.id);
    parts.push(
      `<text x="${fmt(px + 10)}" y="${fmt(py - 6)}" font-family="system-ui, sans-serif" font-size="12" font-weight="700" fill="${textCol}">${escapeXml(lbl)}</text>`
    );
  }

  parts.push('</svg>');
  return parts.join('\n');
}
