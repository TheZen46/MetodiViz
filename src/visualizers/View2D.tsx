import React, { useEffect, useMemo, useRef, useState } from 'react';
import { buildParamScope, compileRealExpr } from '../engine/dsl/runtime';
import {
  CurveObject,
  DomainObject,
  LevelSetObject,
  PlotObject,
  PointObject,
  SceneSpec,
  VectorFieldObject,
} from '../engine/dsl/types';
import { adaptPlotColor, extractLevelSegments2D } from '../engine/math/colorPalettes';
import { getEffectiveComplexBounds } from '../engine/math/domainColoring';
import {
  darboux1D,
  dirichletKernel,
  evaluateFourierPartialSum,
  fourierCoefficients,
  fourierL2Error,
  integrateFieldLineRK4,
  partialDerivatives2D,
  vectorFieldCurlAndDiv,
} from '../engine/math/numerics';
import { exportScene2DToSvg } from '../engine/math/svgExport';

interface View2DProps {
  scene: SceneSpec;
  theme: 'dark' | 'light';
  onUpdatePoint?: (id: string, x: number, y: number) => void;
  onAddPoint?: (x: number, y: number) => void;
}

type Tool2D = 'pan' | 'probe' | 'addPoint' | 'flow';
type FourierSignalKind = 'square' | 'sawtooth' | 'triangle' | 'abs';

interface Camera2D {
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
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

function defaultEqualAspect(scene: SceneSpec): boolean {
  const spanX = scene.range.x[1] - scene.range.x[0];
  const spanY = scene.range.y[1] - scene.range.y[0];
  if (spanX <= 0 || spanY <= 0) return false;
  const ratio = Math.max(spanX / spanY, spanY / spanX);
  if (ratio > 2.6) return false;
  return scene.objects.some(
    (o) =>
      o.visible &&
      (o.kind === 'levelset' || o.kind === 'vectorfield' || o.kind === 'domain' || o.kind === 'curve')
  );
}

function fourierSignalFn(preset: FourierSignalKind): (x: number) => number {
  const wrapPi = (x: number) => {
    let t = (x + Math.PI) % (2 * Math.PI);
    if (t < 0) t += 2 * Math.PI;
    return t - Math.PI;
  };
  if (preset === 'sawtooth') {
    return (x: number) => wrapPi(x) / Math.PI;
  }
  if (preset === 'triangle') {
    return (x: number) => 1 - (2 * Math.abs(wrapPi(x))) / Math.PI;
  }
  if (preset === 'abs') {
    return (x: number) => Math.abs(wrapPi(x)) / Math.PI;
  }
  return (x: number) => {
    const t = wrapPi(x);
    if (Math.abs(t) < 1e-4 || Math.abs(Math.abs(t) - Math.PI) < 1e-4) return 0;
    return t > 0 ? 1 : -1;
  };
}

function drawArrow(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  headLen = 7
) {
  const angle = Math.atan2(y2 - y1, x2 - x1);
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(x2 - headLen * Math.cos(angle - Math.PI / 6), y2 - headLen * Math.sin(angle - Math.PI / 6));
  ctx.lineTo(x2 - headLen * Math.cos(angle + Math.PI / 6), y2 - headLen * Math.sin(angle + Math.PI / 6));
  ctx.closePath();
  ctx.fill();
}

function triggerDownload(filename: string, url: string) {
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
}

export const View2D: React.FC<View2DProps> = ({ scene, theme, onUpdatePoint, onAddPoint }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const hostRef = useRef<HTMLDivElement | null>(null);

  const [tool, setTool] = useState<Tool2D>('pan');
  const [equalAspect, setEqualAspect] = useState<boolean>(() => defaultEqualAspect(scene));
  const [showHeatmap, setShowHeatmap] = useState<boolean>(
    () =>
      Boolean(scene.overlay?.showCurlHeatmap) ||
      scene.objects.some((o) => o.kind === 'vectorfield' && o.visible && o.showCurlHeatmap)
  );
  const [fourierSignal, setFourierSignal] = useState<FourierSignalKind>(
    () => scene.overlay?.fourierPreset ?? 'square'
  );
  const [showSpectrum, setShowSpectrum] = useState(false);
  const [showIntegral, setShowIntegral] = useState(false);
  const [intA, setIntA] = useState(() => Number((scene.range.x[0] * 0.4).toFixed(2)));
  const [intB, setIntB] = useState(() => Number((scene.range.x[1] * 0.4).toFixed(2)));
  const [intN, setIntN] = useState(10);
  const [isPanning, setIsPanning] = useState(false);
  const [cam, setCam] = useState<Camera2D>(() => ({
    xMin: scene.range.x[0],
    xMax: scene.range.x[1],
    yMin: scene.range.y[0],
    yMax: scene.range.y[1],
  }));
  const [flowSeeds, setFlowSeeds] = useState<Array<{ x: number; y: number }>>([]);
  const [probe, setProbe] = useState<{
    x: number;
    y: number;
    values: Array<{ label: string; val: string }>;
  } | null>(null);

  const rangeKey = `${scene.range.x[0]},${scene.range.x[1]},${scene.range.y[0]},${scene.range.y[1]}`;
  const sceneContextKey = `${rangeKey}|${scene.objects.map((o) => `${o.id}:${o.kind}`).join(',')}|${scene.overlay?.fourierPreset ?? ''}`;

  useEffect(() => {
    setCam({
      xMin: scene.range.x[0],
      xMax: scene.range.x[1],
      yMin: scene.range.y[0],
      yMax: scene.range.y[1],
    });
    setFlowSeeds([]);
    setEqualAspect(defaultEqualAspect(scene));
    setShowHeatmap(
      Boolean(scene.overlay?.showCurlHeatmap) ||
        scene.objects.some((o) => o.kind === 'vectorfield' && o.visible && o.showCurlHeatmap)
    );
    if (scene.overlay?.fourierPreset) {
      setFourierSignal(scene.overlay.fourierPreset);
    }
    const span = scene.range.x[1] - scene.range.x[0];
    const mid = 0.5 * (scene.range.x[0] + scene.range.x[1]);
    setIntA(Number((mid - span * 0.25).toFixed(2)));
    setIntB(Number((mid + span * 0.25).toFixed(2)));
  }, [sceneContextKey]);

  const scope = useMemo(() => buildParamScope(scene), [scene]);

  const dragRef = useRef<{
    active: boolean;
    mode: 'pan' | 'point';
    pointId?: string;
    startX: number;
    startY: number;
    startCam: Camera2D;
    moved: boolean;
  }>({
    active: false,
    mode: 'pan',
    startX: 0,
    startY: 0,
    startCam: cam,
    moved: false,
  });

  const fourierData = useMemo(() => {
    if (scene.overlay?.mode !== 'fourier') return null;
    const N = Math.max(1, Math.min(50, Math.round(scope.N ?? 5)));
    const fn = fourierSignalFn(fourierSignal);
    const coeffs = fourierCoefficients(fn, N, 512);
    const l2Error = fourierL2Error(fn, coeffs.a0, coeffs.ak, coeffs.bk, 256);
    const spectrum = coeffs.ak.map((a, idx) => ({
      k: idx + 1,
      mag: Math.hypot(a, coeffs.bk[idx] ?? 0),
    }));
    return { N, preset: fourierSignal, fn, coeffs, l2Error, spectrum };
  }, [scene.overlay, scope.N, fourierSignal]);

  const firstPlotObj = useMemo(
    () => scene.objects.find((o): o is PlotObject => o.kind === 'plot' && o.visible) ?? null,
    [scene.objects]
  );

  const darbouxStats = useMemo(() => {
    if (!showIntegral || !firstPlotObj) return null;
    const fn = compileRealExpr(firstPlotObj.expr, scope);
    if (!fn) return null;
    const lo = Math.min(intA, intB);
    const hi = Math.max(intA, intB);
    return darboux1D((x) => fn({ x }), lo, hi, intN);
  }, [showIntegral, firstPlotObj, scope, intA, intB, intN]);

  // Draw loop
  useEffect(() => {
    const canvas = canvasRef.current;
    const host = hostRef.current;
    if (!canvas || !host) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = host.clientWidth || 640;
    const h = host.clientHeight || 460;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const viewCam = equalAspect ? getEffectiveComplexBounds(cam, w, h) : cam;
    const spanX = viewCam.xMax - viewCam.xMin;
    const spanY = viewCam.yMax - viewCam.yMin;
    const toScreenX = (x: number) => ((x - viewCam.xMin) / spanX) * w;
    const toScreenY = (y: number) => h - ((y - viewCam.yMin) / spanY) * h;

    const haloColor = theme === 'dark' ? 'rgba(18, 20, 23, 0.92)' : 'rgba(245, 242, 235, 0.94)';
    const drawHaloText = (text: string, x: number, y: number, fill: string, lineWidth = 3.2) => {
      ctx.save();
      ctx.lineJoin = 'round';
      ctx.miterLimit = 2;
      ctx.lineWidth = lineWidth;
      ctx.strokeStyle = haloColor;
      ctx.strokeText(text, x, y);
      ctx.fillStyle = fill;
      ctx.fillText(text, x, y);
      ctx.restore();
    };

    ctx.fillStyle = theme === 'dark' ? '#121417' : '#f5f2eb';
    ctx.fillRect(0, 0, w, h);

    const vectorFields = scene.objects.filter(
      (o): o is VectorFieldObject => o.kind === 'vectorfield' && o.visible
    );
    const domains = scene.objects.filter((o): o is DomainObject => o.kind === 'domain' && o.visible);

    // Grid
    const stepX = niceStep(spanX);
    const stepY = niceStep(spanY);
    const pxPerStepX = (stepX / spanX) * w;
    const pxPerStepY = (stepY / spanY) * h;

    ctx.strokeStyle = theme === 'dark' ? 'rgba(148, 163, 184, 0.14)' : 'rgba(100, 116, 139, 0.16)';
    ctx.lineWidth = 1;
    ctx.font = '11px ui-monospace, SFMono-Regular, Menlo, monospace';
    const tickColor = theme === 'dark' ? '#94a3b8' : '#475569';

    const startGx = Math.ceil(viewCam.xMin / stepX) * stepX;
    for (let x = startGx; x <= viewCam.xMax + 1e-9; x += stepX) {
      const sx = toScreenX(x);
      ctx.beginPath();
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, h);
      ctx.stroke();
      if (pxPerStepX >= 32 && Math.abs(x) > stepX * 0.15) {
        drawHaloText(
          Number(x.toFixed(2)).toString(),
          sx + 3,
          Math.min(h - 6, Math.max(14, toScreenY(0) + 12)),
          tickColor,
          2.5
        );
      }
    }
    const startGy = Math.ceil(viewCam.yMin / stepY) * stepY;
    for (let y = startGy; y <= viewCam.yMax + 1e-9; y += stepY) {
      const sy = toScreenY(y);
      ctx.beginPath();
      ctx.moveTo(0, sy);
      ctx.lineTo(w, sy);
      ctx.stroke();
      if (pxPerStepY >= 24 && Math.abs(y) > stepY * 0.15) {
        drawHaloText(
          Number(y.toFixed(2)).toString(),
          Math.max(6, Math.min(w - 34, toScreenX(0) + 5)),
          sy - 3,
          tickColor,
          2.5
        );
      }
    }

    // Axes
    ctx.strokeStyle = theme === 'dark' ? '#64748b' : '#475569';
    ctx.lineWidth = 1.5;
    if (viewCam.yMin <= 0 && viewCam.yMax >= 0) {
      const y0 = toScreenY(0);
      ctx.beginPath();
      ctx.moveTo(0, y0);
      ctx.lineTo(w, y0);
      ctx.stroke();
    }
    if (viewCam.xMin <= 0 && viewCam.xMax >= 0) {
      const x0 = toScreenX(0);
      ctx.beginPath();
      ctx.moveTo(x0, 0);
      ctx.lineTo(x0, h);
      ctx.stroke();
    }

    // Interactive 1D Darboux / Riemann rectangles
    if (darbouxStats && darbouxStats.rects.length > 0) {
      const yZero = toScreenY(0);
      for (const r of darbouxStats.rects) {
        const sx0 = toScreenX(r.x0);
        const sx1 = toScreenX(r.x1);
        const rw = Math.max(1, sx1 - sx0);

        const yLowTop = toScreenY(r.minY);
        const yUpTop = toScreenY(r.maxY);

        ctx.fillStyle =
          theme === 'dark' ? 'rgba(56, 189, 248, 0.20)' : 'rgba(2, 132, 199, 0.18)';
        ctx.fillRect(sx0, Math.min(yLowTop, yZero), rw, Math.abs(yZero - yLowTop));

        ctx.fillStyle =
          theme === 'dark' ? 'rgba(229, 169, 60, 0.24)' : 'rgba(154, 77, 8, 0.20)';
        ctx.fillRect(sx0, Math.min(yUpTop, yLowTop), rw, Math.abs(yUpTop - yLowTop));

        ctx.strokeStyle =
          theme === 'dark' ? 'rgba(229, 169, 60, 0.7)' : 'rgba(154, 77, 8, 0.65)';
        ctx.lineWidth = 1;
        ctx.strokeRect(sx0, Math.min(yUpTop, yZero), rw, Math.abs(yZero - yUpTop));
      }
    }

    // Domains (Gauss-Green)
    for (const dom of domains) {
      const aFn = compileRealExpr(dom.aExpr, scope);
      const bFn = compileRealExpr(dom.bExpr, scope);
      const alphaFn = compileRealExpr(dom.alphaExpr, scope);
      const betaFn = compileRealExpr(dom.betaExpr, scope);
      if (!aFn || !bFn || !alphaFn || !betaFn) continue;
      const a = aFn({});
      const b = bFn({});
      const samples = 80;

      if (showHeatmap && vectorFields[0]) {
        const vf = vectorFields[0];
        const F1 = compileRealExpr(vf.fxExpr, scope);
        const F2 = compileRealExpr(vf.fyExpr, scope);
        if (F1 && F2) {
          const cols = 24;
          const rows = 18;
          for (let ix = 0; ix < cols; ix++) {
            const x = a + ((b - a) * (ix + 0.5)) / cols;
            const yLo = alphaFn({ x });
            const yHi = betaFn({ x });
            const dx = (b - a) / cols;
            const dy = (yHi - yLo) / rows;
            for (let iy = 0; iy < rows; iy++) {
              const y = yLo + ((yHi - yLo) * (iy + 0.5)) / rows;
              const { curl } = vectorFieldCurlAndDiv(
                (px, py) => F1({ x: px, y: py }),
                (px, py) => F2({ x: px, y: py }),
                x,
                y
              );
              const intensity = Math.min(0.42, Math.abs(curl) * 0.14);
              ctx.fillStyle =
                curl >= 0
                  ? `rgba(20, 184, 166, ${intensity})`
                  : `rgba(225, 29, 72, ${intensity})`;
              const sx = toScreenX(x - dx / 2);
              const sy = toScreenY(y + dy / 2);
              const sw = toScreenX(x + dx / 2) - sx + 1;
              const sh = toScreenY(y - dy / 2) - sy + 1;
              ctx.fillRect(sx, sy, sw, sh);
            }
          }
        }
      }

      ctx.beginPath();
      for (let i = 0; i <= samples; i++) {
        const x = a + ((b - a) * i) / samples;
        const y = alphaFn({ x });
        if (i === 0) ctx.moveTo(toScreenX(x), toScreenY(y));
        else ctx.lineTo(toScreenX(x), toScreenY(y));
      }
      for (let i = samples; i >= 0; i--) {
        const x = a + ((b - a) * i) / samples;
        const y = betaFn({ x });
        ctx.lineTo(toScreenX(x), toScreenY(y));
      }
      ctx.closePath();
      ctx.fillStyle = theme === 'dark' ? 'rgba(52, 211, 153, 0.12)' : 'rgba(21, 128, 61, 0.11)';
      ctx.fill();

      const drawCurveSeg = (pts: Array<{ x: number; y: number }>, rawColor: string, label: string) => {
        const color = adaptPlotColor(rawColor, theme);
        ctx.strokeStyle = color;
        ctx.fillStyle = color;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        pts.forEach((p, idx) => {
          if (idx === 0) ctx.moveTo(toScreenX(p.x), toScreenY(p.y));
          else ctx.lineTo(toScreenX(p.x), toScreenY(p.y));
        });
        ctx.stroke();

        const mid = Math.floor(pts.length / 2);
        if (mid > 0 && mid < pts.length) {
          const p0 = pts[mid - 1];
          const p1 = pts[mid];
          drawArrow(ctx, toScreenX(p0.x), toScreenY(p0.y), toScreenX(p1.x), toScreenY(p1.y), 9);
          ctx.font = 'bold 12px system-ui, sans-serif';
          drawHaloText(label, toScreenX(p1.x) + 8, toScreenY(p1.y) - 6, color);
        }
      };

      const g1: Array<{ x: number; y: number }> = [];
      const g3: Array<{ x: number; y: number }> = [];
      for (let i = 0; i <= samples; i++) {
        const x = a + ((b - a) * i) / samples;
        g1.push({ x, y: alphaFn({ x }) });
      }
      for (let i = samples; i >= 0; i--) {
        const x = a + ((b - a) * i) / samples;
        g3.push({ x, y: betaFn({ x }) });
      }
      const g2 = [
        { x: b, y: alphaFn({ x: b }) },
        { x: b, y: (alphaFn({ x: b }) + betaFn({ x: b })) / 2 },
        { x: b, y: betaFn({ x: b }) },
      ];
      const g4 = [
        { x: a, y: betaFn({ x: a }) },
        { x: a, y: (alphaFn({ x: a }) + betaFn({ x: a })) / 2 },
        { x: a, y: alphaFn({ x: a }) },
      ];

      drawCurveSeg(g1, '#facc15', 'γ₁');
      drawCurveSeg(g2, '#38bdf8', 'γ₂');
      drawCurveSeg(g3, '#f472b6', 'γ₃');
      drawCurveSeg(g4, '#a78bfa', 'γ₄');

      if (scene.overlay?.showSlice) {
        const xs = Math.max(a, Math.min(b, scope[dom.sliceXParam ?? 'xSlice'] ?? (a + b) / 2));
        const y0 = alphaFn({ x: xs });
        const y1 = betaFn({ x: xs });
        const sliceCol = adaptPlotColor('#fb923c', theme);
        ctx.strokeStyle = sliceCol;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(toScreenX(xs), toScreenY(y0));
        ctx.lineTo(toScreenX(xs), toScreenY(y1));
        ctx.stroke();
        ctx.font = 'bold 12px system-ui, sans-serif';
        drawHaloText('E(x)', toScreenX(xs) + 6, toScreenY((y0 + y1) / 2), sliceCol);
      }
    }

    // Vector Fields
    for (const vf of vectorFields) {
      const F1 = compileRealExpr(vf.fxExpr, scope);
      const F2 = compileRealExpr(vf.fyExpr, scope);
      if (!F1 || !F2) continue;

      const cols = 16;
      const rows = 12;
      const cellW = spanX / cols;
      const cellH = spanY / rows;
      const maxArrowWorld = Math.min(cellW, cellH) * 0.72;
      const vfColor = adaptPlotColor(vf.color, theme);

      ctx.strokeStyle = vfColor;
      ctx.fillStyle = vfColor;
      ctx.lineWidth = 1.4;
      for (let ix = 0; ix < cols; ix++) {
        for (let iy = 0; iy < rows; iy++) {
          const x = viewCam.xMin + (ix + 0.5) * cellW;
          const y = viewCam.yMin + (iy + 0.5) * cellH;
          const vx = F1({ x, y });
          const vy = F2({ x, y });
          const mag = Math.hypot(vx, vy);
          if (!Number.isFinite(mag) || mag < 1e-6) continue;
          const scale = (maxArrowWorld * Math.min(1, mag / 2.2)) / mag;
          const x2 = x + vx * scale;
          const y2 = y + vy * scale;
          drawArrow(ctx, toScreenX(x), toScreenY(y), toScreenX(x2), toScreenY(y2), 5.5);
        }
      }

      const flowColor = adaptPlotColor('#facc15', theme);
      for (const seed of flowSeeds) {
        const pts = integrateFieldLineRK4(
          (px, py) => F1({ x: px, y: py }),
          (px, py) => F2({ x: px, y: py }),
          seed.x,
          seed.y
        );
        if (pts.length > 1) {
          ctx.strokeStyle = flowColor;
          ctx.lineWidth = 2;
          ctx.beginPath();
          pts.forEach((p, idx) => {
            if (idx === 0) ctx.moveTo(toScreenX(p.x), toScreenY(p.y));
            else ctx.lineTo(toScreenX(p.x), toScreenY(p.y));
          });
          ctx.stroke();
        }
      }
    }

    // Fourier overlays
    if (fourierData) {
      const fMode = scene.overlay?.fourierMode ?? 'signal';
      const samples = 420;
      const x0 = scope.x0 ?? 0;

      if (fMode === 'signal') {
        ctx.strokeStyle = theme === 'dark' ? '#94a3b8' : '#64748b';
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        let prevY: number | null = null;
        for (let i = 0; i <= samples; i++) {
          const x = viewCam.xMin + (spanX * i) / samples;
          const y = fourierData.fn(x);
          if (prevY !== null && Math.abs(y - prevY) > 1.2) {
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(toScreenX(x), toScreenY(y));
          } else if (i === 0) {
            ctx.moveTo(toScreenX(x), toScreenY(y));
          } else {
            ctx.lineTo(toScreenX(x), toScreenY(y));
          }
          prevY = y;
        }
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.strokeStyle = adaptPlotColor('#38bdf8', theme);
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        for (let i = 0; i <= samples; i++) {
          const x = viewCam.xMin + (spanX * i) / samples;
          const y = evaluateFourierPartialSum(
            fourierData.coeffs.a0,
            fourierData.coeffs.ak,
            fourierData.coeffs.bk,
            x
          );
          if (i === 0) ctx.moveTo(toScreenX(x), toScreenY(y));
          else ctx.lineTo(toScreenX(x), toScreenY(y));
        }
        ctx.stroke();

        if (scene.overlay?.showJumpMean) {
          const yLeft = fourierData.fn(x0 - 0.002);
          const yRight = fourierData.fn(x0 + 0.002);
          const yMean = (yLeft + yRight) / 2;
          const drawDot = (wx: number, wy: number, rawCol: string, lbl: string) => {
            const col = adaptPlotColor(rawCol, theme);
            ctx.fillStyle = col;
            ctx.beginPath();
            ctx.arc(toScreenX(wx), toScreenY(wy), 5.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.font = 'bold 12px system-ui, sans-serif';
            drawHaloText(lbl, toScreenX(wx) + 8, toScreenY(wy) - 4, col);
          };
          drawDot(x0, yLeft, '#f472b6', 'f(x⁻)');
          drawDot(x0, yRight, '#34d399', 'f(x⁺)');
          drawDot(x0, yMean, '#facc15', 'Media');
        }
      } else if (fMode === 'kernel') {
        ctx.strokeStyle = adaptPlotColor('#f59e0b', theme);
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        for (let i = 0; i <= samples; i++) {
          const y = viewCam.xMin + (spanX * i) / samples;
          const val = dirichletKernel(fourierData.N, y);
          if (i === 0) ctx.moveTo(toScreenX(y), toScreenY(val));
          else ctx.lineTo(toScreenX(y), toScreenY(val));
        }
        ctx.stroke();
      } else if (fMode === 'phi') {
        const fMinus = fourierData.fn(x0 - 0.002);
        ctx.strokeStyle = adaptPlotColor('#a78bfa', theme);
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        let started = false;
        for (let i = 0; i <= samples; i++) {
          const y = -Math.PI + (Math.PI * i) / samples;
          if (y >= -0.02) continue;
          const val = (fourierData.fn(x0 + y) - fMinus) / (2 * Math.sin(y / 2));
          if (!Number.isFinite(val)) continue;
          if (!started) {
            ctx.moveTo(toScreenX(y), toScreenY(val));
            started = true;
          } else {
            ctx.lineTo(toScreenX(y), toScreenY(val));
          }
        }
        ctx.stroke();

        const derivLeft = (fourierData.fn(x0 - 0.002) - fourierData.fn(x0 - 0.012)) / 0.01;
        const dotCol = adaptPlotColor('#facc15', theme);
        ctx.fillStyle = dotCol;
        ctx.beginPath();
        ctx.arc(toScreenX(0), toScreenY(derivLeft), 5.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.font = 'bold 12px system-ui, sans-serif';
        drawHaloText("f'(x⁻) (limite finito)", toScreenX(0) + 8, toScreenY(derivLeft) - 4, dotCol);
      }
    }

    // Standard Plots
    const plots = scene.objects.filter((o): o is PlotObject => o.kind === 'plot' && o.visible);
    for (const pObj of plots) {
      const fn = compileRealExpr(pObj.expr, scope);
      if (!fn) continue;
      ctx.strokeStyle = adaptPlotColor(pObj.color, theme);
      ctx.lineWidth = 2.4;
      if (pObj.dashed) ctx.setLineDash([6, 4]);
      else ctx.setLineDash([]);

      ctx.beginPath();
      const samples = 420;
      let started = false;
      let prevY: number | null = null;
      for (let i = 0; i <= samples; i++) {
        const x = viewCam.xMin + (spanX * i) / samples;
        const y = fn({ x });
        if (!Number.isFinite(y) || Math.abs(y) > 1e5) {
          started = false;
          prevY = null;
          continue;
        }
        if (prevY !== null && Math.abs(y - prevY) > spanY * 0.65) {
          ctx.stroke();
          ctx.beginPath();
          started = false;
        }
        if (!started) {
          ctx.moveTo(toScreenX(x), toScreenY(y));
          started = true;
        } else {
          ctx.lineTo(toScreenX(x), toScreenY(y));
        }
        prevY = y;
      }
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Level sets
    const levelSets = scene.objects.filter((o): o is LevelSetObject => o.kind === 'levelset' && o.visible);
    for (const ls of levelSets) {
      const fn = compileRealExpr(ls.expr, scope);
      if (!fn) continue;
      const nx = 64;
      const ny = 64;
      const dx = spanX / nx;
      const dy = spanY / ny;
      const grid: number[][] = [];
      for (let iy = 0; iy <= ny; iy++) {
        const row: number[] = [];
        const y = viewCam.yMin + iy * dy;
        for (let ix = 0; ix <= nx; ix++) {
          const x = viewCam.xMin + ix * dx;
          row.push(fn({ x, y }));
        }
        grid.push(row);
      }

      const lsColor = adaptPlotColor(ls.color, theme);
      ls.levels.forEach((cVal, lIdx) => {
        const segs = extractLevelSegments2D(
          grid,
          viewCam.xMin,
          viewCam.xMax,
          viewCam.yMin,
          viewCam.yMax,
          cVal
        );
        if (segs.length === 0) return;

        ctx.strokeStyle = lsColor;
        ctx.lineWidth = lIdx === 0 ? 2.2 : 1.7;
        ctx.beginPath();
        for (const s of segs) {
          ctx.moveTo(toScreenX(s.x1), toScreenY(s.y1));
          ctx.lineTo(toScreenX(s.x2), toScreenY(s.y2));
        }
        ctx.stroke();

        const labelSeg = segs[Math.floor(segs.length * 0.25)] ?? segs[0];
        ctx.font = 'bold 11px system-ui, sans-serif';
        drawHaloText(`c=${cVal}`, toScreenX(labelSeg.x1) + 4, toScreenY(labelSeg.y1) - 4, lsColor);
      });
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
      ctx.strokeStyle = adaptPlotColor(cObj.color, theme);
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      for (let i = 0; i <= 200; i++) {
        const t = tMin + ((tMax - tMin) * i) / 200;
        const x = fx({ t });
        const y = fy({ t });
        if (i === 0) ctx.moveTo(toScreenX(x), toScreenY(y));
        else ctx.lineTo(toScreenX(x), toScreenY(y));
      }
      ctx.stroke();
    }

    // Points
    const points = scene.objects.filter((o): o is PointObject => o.kind === 'point' && o.visible);
    for (const pt of points) {
      const sx = toScreenX(pt.x);
      const sy = toScreenY(pt.y);
      ctx.fillStyle = adaptPlotColor(pt.color, theme);
      ctx.beginPath();
      ctx.arc(sx, sy, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = theme === 'dark' ? '#0f172a' : '#ffffff';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      if (pt.label) {
        ctx.font = 'bold 12px system-ui, sans-serif';
        drawHaloText(pt.label, sx + 9, sy - 6, theme === 'dark' ? '#f8fafc' : '#0f172a');
      }
    }

    // Probe crosshair
    if (probe) {
      const px = toScreenX(probe.x);
      const py = toScreenY(probe.y);
      ctx.strokeStyle = theme === 'dark' ? 'rgba(250, 204, 21, 0.55)' : 'rgba(154, 77, 8, 0.55)';
      ctx.setLineDash([4, 4]);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(px, 0);
      ctx.lineTo(px, h);
      ctx.moveTo(0, py);
      ctx.lineTo(w, py);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }, [scene, scope, cam, theme, flowSeeds, probe, fourierData, equalAspect, showHeatmap, darbouxStats]);

  const [, setTick] = useState(0);
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const obs = new ResizeObserver(() => setTick((t) => t + 1));
    obs.observe(host);
    return () => obs.disconnect();
  }, []);

  const getCurrentViewCam = () => {
    const canvas = canvasRef.current;
    if (!canvas || !equalAspect) return cam;
    const rect = canvas.getBoundingClientRect();
    return getEffectiveComplexBounds(cam, rect.width || 640, rect.height || 460);
  };

  const screenToWorld = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const viewCam = equalAspect
      ? getEffectiveComplexBounds(cam, rect.width || 640, rect.height || 460)
      : cam;
    return {
      x: viewCam.xMin + ((clientX - rect.left) / rect.width) * (viewCam.xMax - viewCam.xMin),
      y: viewCam.yMax - ((clientY - rect.top) / rect.height) * (viewCam.yMax - viewCam.yMin),
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const wPos = screenToWorld(e.clientX, e.clientY);
    const points = scene.objects.filter(
      (o): o is PointObject => o.kind === 'point' && o.visible && o.draggable !== false
    );
    const viewCam = getCurrentViewCam();
    const hitTol = (viewCam.xMax - viewCam.xMin) * 0.03;
    const hitPt = points.find((p) => Math.hypot(p.x - wPos.x, p.y - wPos.y) < hitTol);

    if (hitPt && onUpdatePoint && tool === 'pan') {
      setIsPanning(true);
      dragRef.current = {
        active: true,
        mode: 'point',
        pointId: hitPt.id,
        startX: e.clientX,
        startY: e.clientY,
        startCam: cam,
        moved: false,
      };
      return;
    }

    if (tool === 'pan') setIsPanning(true);
    dragRef.current = {
      active: true,
      mode: 'pan',
      startX: e.clientX,
      startY: e.clientY,
      startCam: cam,
      moved: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();

    if (dragRef.current.active) {
      const dxPx = e.clientX - dragRef.current.startX;
      const dyPx = e.clientY - dragRef.current.startY;
      if (Math.hypot(dxPx, dyPx) > 3) dragRef.current.moved = true;

      if (dragRef.current.mode === 'point' && dragRef.current.pointId && onUpdatePoint) {
        const wPos = screenToWorld(e.clientX, e.clientY);
        onUpdatePoint(dragRef.current.pointId, wPos.x, wPos.y);
        return;
      }

      if (tool === 'pan') {
        const sc = dragRef.current.startCam;
        const scView = equalAspect
          ? getEffectiveComplexBounds(sc, rect.width || 640, rect.height || 460)
          : sc;
        const dxWorld = (dxPx / rect.width) * (scView.xMax - scView.xMin);
        const dyWorld = (dyPx / rect.height) * (scView.yMax - scView.yMin);
        setCam({
          xMin: sc.xMin - dxWorld,
          xMax: sc.xMax - dxWorld,
          yMin: sc.yMin + dyWorld,
          yMax: sc.yMax + dyWorld,
        });
      }
    }

    if (tool === 'probe' || tool === 'flow') {
      const wPos = screenToWorld(e.clientX, e.clientY);
      const values: Array<{ label: string; val: string }> = [];
      for (const obj of scene.objects) {
        if (!obj.visible) continue;
        if (obj.kind === 'plot') {
          const fn = compileRealExpr(obj.expr, scope);
          if (fn) {
            const v = fn({ x: wPos.x });
            if (Number.isFinite(v)) values.push({ label: obj.id, val: v.toFixed(3) });
          }
        } else if (obj.kind === 'levelset') {
          const fn = compileRealExpr(obj.expr, scope);
          if (fn) {
            const val = fn({ x: wPos.x, y: wPos.y });
            const d = partialDerivatives2D((px, py) => fn({ x: px, y: py }), wPos.x, wPos.y);
            if (Number.isFinite(val)) {
              values.push({
                label: `${obj.id}(x,y)`,
                val: `${val.toFixed(3)} | ∇=(${d.fx.toFixed(2)}, ${d.fy.toFixed(2)})`,
              });
            }
          }
        } else if (obj.kind === 'vectorfield') {
          const F1 = compileRealExpr(obj.fxExpr, scope);
          const F2 = compileRealExpr(obj.fyExpr, scope);
          if (F1 && F2) {
            const fx = F1({ x: wPos.x, y: wPos.y });
            const fy = F2({ x: wPos.x, y: wPos.y });
            const { curl, div } = vectorFieldCurlAndDiv(
              (px, py) => F1({ x: px, y: py }),
              (px, py) => F2({ x: px, y: py }),
              wPos.x,
              wPos.y
            );
            values.push({
              label: `${obj.id}(x,y)`,
              val: `(${fx.toFixed(2)}, ${fy.toFixed(2)}) | rot=${curl.toFixed(2)} | div=${div.toFixed(2)}`,
            });
          }
        } else if (obj.kind === 'domain') {
          const aFn = compileRealExpr(obj.aExpr, scope);
          const bFn = compileRealExpr(obj.bExpr, scope);
          const alFn = compileRealExpr(obj.alphaExpr, scope);
          const beFn = compileRealExpr(obj.betaExpr, scope);
          if (aFn && bFn && alFn && beFn) {
            const a = aFn({});
            const b = bFn({});
            const inX = wPos.x >= a && wPos.x <= b;
            const inD = inX && wPos.y >= alFn({ x: wPos.x }) && wPos.y <= beFn({ x: wPos.x });
            values.push({ label: `Dominio ${obj.id}`, val: inD ? 'dentro' : 'fuori' });
          }
        }
      }
      setProbe({ x: wPos.x, y: wPos.y, values });
    } else {
      setProbe(null);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const wasMoved = dragRef.current.moved;
    dragRef.current.active = false;
    setIsPanning(false);
    if (wasMoved) return;

    const wPos = screenToWorld(e.clientX, e.clientY);
    if (tool === 'addPoint' && onAddPoint) {
      onAddPoint(wPos.x, wPos.y);
    } else if (tool === 'flow') {
      setFlowSeeds((prev) => [...prev.slice(-14), { x: wPos.x, y: wPos.y }]);
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const factor = e.deltaY > 0 ? 1.12 : 0.89;
    const wPos = screenToWorld(e.clientX, e.clientY);
    setCam((prev) => {
      const prevView = equalAspect
        ? getEffectiveComplexBounds(prev, rect.width || 640, rect.height || 460)
        : prev;
      return {
        xMin: wPos.x - (wPos.x - prevView.xMin) * factor,
        xMax: wPos.x + (prevView.xMax - wPos.x) * factor,
        yMin: wPos.y - (wPos.y - prevView.yMin) * factor,
        yMax: wPos.y + (prevView.yMax - wPos.y) * factor,
      };
    });
  };

  const handleSavePng = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    triggerDownload('metodiviz-2d.png', canvas.toDataURL('image/png'));
  };

  const handleSaveSvg = () => {
    const svg = exportScene2DToSvg(scene, theme, 900, 560, equalAspect);
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    triggerDownload('metodiviz-2d.svg', url);
    URL.revokeObjectURL(url);
  };

  const hasVectorField = scene.objects.some((o) => o.kind === 'vectorfield' && o.visible);
  const hasDomainAndField =
    hasVectorField && scene.objects.some((o) => o.kind === 'domain' && o.visible);
  const maxSpectrumMag = fourierData
    ? Math.max(1e-6, ...fourierData.spectrum.map((s) => s.mag))
    : 1;

  return (
    <div className="viz-wrapper">
      <div className="viz-toolbar">
        <div className="viz-tool-group" role="group" aria-label="Strumenti 2D">
          <button
            type="button"
            className="viz-btn"
            aria-pressed={tool === 'pan'}
            onClick={() => setTool('pan')}
          >
            Naviga / Trascina
          </button>
          <button
            type="button"
            className="viz-btn"
            aria-pressed={tool === 'probe'}
            onClick={() => setTool('probe')}
          >
            Sonda
          </button>
          {onAddPoint && (
            <button
              type="button"
              className="viz-btn"
              aria-pressed={tool === 'addPoint'}
              onClick={() => setTool('addPoint')}
            >
              + Punto
            </button>
          )}
          {hasVectorField && (
            <button
              type="button"
              className="viz-btn"
              aria-pressed={tool === 'flow'}
              onClick={() => setTool('flow')}
            >
              Linea di Flusso
            </button>
          )}
        </div>

        <div className="viz-tool-group" role="group" aria-label="Opzioni vista 2D">
          <button
            type="button"
            className="viz-btn"
            aria-pressed={equalAspect}
            onClick={() => setEqualAspect((v) => !v)}
            title="Mantieni proporzioni 1:1 tra asse X e asse Y"
          >
            Scala 1:1
          </button>
          {hasDomainAndField && (
            <button
              type="button"
              className="viz-btn"
              aria-pressed={showHeatmap}
              onClick={() => setShowHeatmap((v) => !v)}
              title="Mostra o nascondi la mappa di densità del rotore nel dominio"
            >
              Mappa rotore
            </button>
          )}
          {firstPlotObj && (
            <button
              type="button"
              className="viz-btn"
              aria-pressed={showIntegral}
              onClick={() => setShowIntegral((v) => !v)}
              title="Visualizza somme di Darboux e integrale su [a, b]"
            >
              Integrale [a,b]
            </button>
          )}
          {fourierData && (
            <button
              type="button"
              className="viz-btn"
              aria-pressed={showSpectrum}
              onClick={() => setShowSpectrum((v) => !v)}
              title="Mostra lo spettro delle ampiezze armoniche c_k"
            >
              Spettro
            </button>
          )}
          {flowSeeds.length > 0 && (
            <button type="button" className="viz-btn" onClick={() => setFlowSeeds([])}>
              Pulisci Tracce
            </button>
          )}
          <button
            type="button"
            className="viz-btn"
            onClick={() =>
              setCam({
                xMin: scene.range.x[0],
                xMax: scene.range.x[1],
                yMin: scene.range.y[0],
                yMax: scene.range.y[1],
              })
            }
          >
            Reset Vista
          </button>
          <button type="button" className="viz-btn" onClick={handleSavePng}>
            Salva PNG
          </button>
          <button type="button" className="viz-btn" onClick={handleSaveSvg}>
            Salva SVG
          </button>
        </div>
      </div>

      {fourierData && (
        <div className="viz-subbar">
          <div className="inline-row" style={{ flexWrap: 'wrap', justifyContent: 'space-between' }}>
            <label htmlFor="fourier-signal-select" style={{ gap: 8 }}>
              Segnale test:
              <select
                id="fourier-signal-select"
                className="select-input"
                style={{ width: 'auto' }}
                value={fourierSignal}
                onChange={(e) => setFourierSignal(e.target.value as FourierSignalKind)}
              >
                <option value="square">Onda quadra</option>
                <option value="sawtooth">Dente di sega</option>
                <option value="triangle">Onda triangolare</option>
                <option value="abs">Modulo |x|/π</option>
              </select>
            </label>
            <span className="slider-value">
              Errore L² (N={fourierData.N}): {fourierData.l2Error.toFixed(4)}
            </span>
          </div>
        </div>
      )}

      {showIntegral && firstPlotObj && (
        <div className="viz-subbar">
          <div className="inline-row" style={{ flexWrap: 'wrap', gap: 12 }}>
            <label htmlFor="darboux-a" style={{ gap: 6 }}>
              a =
              <input
                id="darboux-a"
                type="number"
                step={0.2}
                className="text-input"
                style={{ width: 84 }}
                value={intA}
                onChange={(e) => {
                  const n = Number(e.target.value);
                  if (Number.isFinite(n)) setIntA(n);
                }}
              />
            </label>
            <label htmlFor="darboux-b" style={{ gap: 6 }}>
              b =
              <input
                id="darboux-b"
                type="number"
                step={0.2}
                className="text-input"
                style={{ width: 84 }}
                value={intB}
                onChange={(e) => {
                  const n = Number(e.target.value);
                  if (Number.isFinite(n)) setIntB(n);
                }}
              />
            </label>
            <label htmlFor="darboux-n" style={{ gap: 6 }}>
              Partizioni n = {intN}
              <input
                id="darboux-n"
                type="range"
                min={2}
                max={40}
                step={1}
                value={intN}
                onChange={(e) => setIntN(Number(e.target.value))}
              />
            </label>
            {darbouxStats && (
              <span className="slider-value">
                S_inf: {darbouxStats.lower.toFixed(3)} | ∫ f ≈ {darbouxStats.midpoint.toFixed(3)} |
                S_sup: {darbouxStats.upper.toFixed(3)}
              </span>
            )}
          </div>
        </div>
      )}

      <div className="viz-canvas-host" ref={hostRef}>
        <canvas
          ref={canvasRef}
          style={{
            cursor: tool === 'pan' ? (isPanning ? 'grabbing' : 'grab') : 'crosshair',
          }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerLeave={() => {
            dragRef.current.active = false;
            setIsPanning(false);
            setProbe(null);
          }}
          onWheel={handleWheel}
        />
      </div>

      {showSpectrum && fourierData && (
        <div className="fourier-spectrum-panel" aria-label="Spettro ampiezze armoniche di Fourier">
          <div className="spectrum-header">
            <span>Spettro armonico |c_k| = √(a_k² + b_k²) (prime {Math.min(fourierData.spectrum.length, 24)} armoniche)</span>
            <span>a₀/2 = {(fourierData.coeffs.a0 / 2).toFixed(3)}</span>
          </div>
          <div className="spectrum-bars">
            {fourierData.spectrum.slice(0, 24).map((bar) => {
              const pct = Math.max(3, Math.round((bar.mag / maxSpectrumMag) * 100));
              return (
                <div className="spectrum-col" key={bar.k} title={`k=${bar.k}: |c_k|=${bar.mag.toFixed(3)}`}>
                  <div className="spectrum-bar" style={{ height: `${pct}%` }} />
                  <span className="spectrum-k">{bar.k}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="viz-hud">
        {probe ? (
          <div>
            <strong>(x, y) = ({probe.x.toFixed(2)}, {probe.y.toFixed(2)})</strong>
            {probe.values.map((v) => (
              <span key={v.label}>
                {' '}
                • {v.label} = {v.val}
              </span>
            ))}
          </div>
        ) : (
          <div className="viz-hud-muted">
            Trascina per spostarti • Rotella per zoom • Trascina i punti gialli o usa gli strumenti sopra
          </div>
        )}
      </div>
    </div>
  );
};
