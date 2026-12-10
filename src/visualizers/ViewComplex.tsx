import React, { useEffect, useMemo, useRef, useState } from 'react';
import { buildParamScope, compileComplexSceneFn } from '../engine/dsl/runtime';
import { ContourObject, PoleObject, SceneSpec } from '../engine/dsl/types';
import { Complex, cAbs, cArg, formatComplex } from '../engine/math/complex';
import { adaptPlotColor } from '../engine/math/colorPalettes';
import {
  ComplexBounds,
  ComplexColorMode,
  getEffectiveComplexBounds,
  renderDomainColoringBuffer,
} from '../engine/math/domainColoring';
import { isInsideEllipse } from '../engine/math/numerics';
import { exportComplexToSvg } from '../engine/math/svgExport';

const COMPLEX_COLOR_STORAGE_KEY = 'metodiviz.complexColorMode.v1';

interface ViewComplexProps {
  scene: SceneSpec;
  theme: 'dark' | 'light';
  onUpdatePole?: (id: string, re: number, im: number) => void;
  onUpdateContour?: (id: string, cx: number, cy: number, rx: number, ry: number) => void;
  onAddPole?: (re: number, im: number) => void;
}

type ToolComplex = 'manipulate' | 'probe' | 'addPole';

function loadSavedColorMode(): ComplexColorMode {
  try {
    const saved = window.localStorage.getItem(COMPLEX_COLOR_STORAGE_KEY);
    if (saved === 'off' || saved === 'smooth' || saved === 'contours') {
      return saved;
    }
  } catch {
    // Ignore storage errors (e.g. private browsing)
  }
  return 'smooth';
}

function niceStep(span: number): number {
  const raw = span / 10;
  if (raw <= 1) return 1;
  const pow10 = Math.pow(10, Math.floor(Math.log10(raw)));
  const norm = raw / pow10;
  if (norm <= 2) return 2 * pow10;
  if (norm <= 5) return 5 * pow10;
  return 10 * pow10;
}

export const ViewComplex: React.FC<ViewComplexProps> = ({
  scene,
  theme,
  onUpdatePole,
  onUpdateContour,
  onAddPole,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const offscreenRef = useRef<HTMLCanvasElement | null>(null);

  const [tool, setTool] = useState<ToolComplex>('manipulate');
  const [colorMode, setColorMode] = useState<ComplexColorMode>(loadSavedColorMode);
  const [showConformalGrid, setShowConformalGrid] = useState(false);
  const [cam, setCam] = useState<ComplexBounds>(() => ({
    xMin: scene.range.x[0],
    xMax: scene.range.x[1],
    yMin: scene.range.y[0],
    yMax: scene.range.y[1],
  }));
  const [probe, setProbe] = useState<{ z: Complex; fz: Complex | null } | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  useEffect(() => {
    try {
      window.localStorage.setItem(COMPLEX_COLOR_STORAGE_KEY, colorMode);
    } catch {
      // Ignore storage errors
    }
  }, [colorMode]);

  const rangeKey = `${scene.range.x[0]},${scene.range.x[1]},${scene.range.y[0]},${scene.range.y[1]}`;
  useEffect(() => {
    setCam({
      xMin: scene.range.x[0],
      xMax: scene.range.x[1],
      yMin: scene.range.y[0],
      yMax: scene.range.y[1],
    });
  }, [rangeKey]);

  const scope = useMemo(() => buildParamScope(scene), [scene]);
  const complexFn = useMemo(() => compileComplexSceneFn(scene, scope), [scene, scope]);
  const hasVisibleContour = useMemo(
    () => scene.objects.some((o) => o.kind === 'contour' && o.visible),
    [scene.objects]
  );

  const dragRef = useRef<{
    active: boolean;
    target: 'pan' | 'pole' | 'contourMove' | 'contourResize';
    id?: string;
    startX: number;
    startY: number;
    startCam: ComplexBounds;
    startObj?: { cx: number; cy: number; rx: number; ry: number };
    moved: boolean;
  }>({
    active: false,
    target: 'pan',
    startX: 0,
    startY: 0,
    startCam: cam,
    moved: false,
  });

  // Render Domain Coloring + Grid/Axes + Contour + Poles + Cuts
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

    const viewCam = getEffectiveComplexBounds(cam, w, h);
    const spanX = viewCam.xMax - viewCam.xMin;
    const spanY = viewCam.yMax - viewCam.yMin;
    const toScreenX = (x: number) => ((x - viewCam.xMin) / spanX) * w;
    const toScreenY = (y: number) => h - ((y - viewCam.yMin) / spanY) * h;

    const haloColor = theme === 'dark' ? 'rgba(18, 20, 23, 0.92)' : 'rgba(245, 242, 235, 0.94)';
    const drawHaloText = (text: string, x: number, y: number, fill: string, lineWidth = 3.5) => {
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

    // Domain coloring
    if (colorMode !== 'off' && complexFn) {
      const maxPixels = isDragging ? 55_000 : 400_000;
      const scale = Math.min(dpr, Math.sqrt(maxPixels / Math.max(1, w * h)));
      const resW = Math.max(120, Math.round(w * scale));
      const resH = Math.max(90, Math.round(h * scale));
      if (!offscreenRef.current) offscreenRef.current = document.createElement('canvas');
      const off = offscreenRef.current;
      off.width = resW;
      off.height = resH;
      const octx = off.getContext('2d');
      if (octx) {
        const rgba = renderDomainColoringBuffer({
          width: resW,
          height: resH,
          bounds: viewCam,
          fn: complexFn,
          theme,
          mode: colorMode,
        });
        const img = octx.createImageData(resW, resH);
        img.data.set(rgba);
        octx.putImageData(img, 0, 0);
        ctx.save();
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(off, 0, 0, w, h);
        ctx.restore();
      }
    }

    // Grid & axes (1:1 conformal bounds)
    const step = niceStep(Math.max(spanX, spanY));
    const pxPerStep = (step / spanX) * w;
    ctx.strokeStyle = theme === 'dark' ? 'rgba(226, 232, 240, 0.16)' : 'rgba(15, 23, 42, 0.14)';
    ctx.lineWidth = 1;

    const gxStart = Math.ceil(viewCam.xMin / step) * step;
    for (let gx = gxStart; gx <= viewCam.xMax + 1e-9; gx += step) {
      const sx = toScreenX(gx);
      ctx.beginPath();
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, h);
      ctx.stroke();
    }
    const gyStart = Math.ceil(viewCam.yMin / step) * step;
    for (let gy = gyStart; gy <= viewCam.yMax + 1e-9; gy += step) {
      const sy = toScreenY(gy);
      ctx.beginPath();
      ctx.moveTo(0, sy);
      ctx.lineTo(w, sy);
      ctx.stroke();
    }

    ctx.strokeStyle = theme === 'dark' ? 'rgba(248, 250, 252, 0.58)' : 'rgba(15, 23, 42, 0.62)';
    ctx.lineWidth = 1.5;
    if (viewCam.yMin <= 0 && viewCam.yMax >= 0) {
      ctx.beginPath();
      ctx.moveTo(0, toScreenY(0));
      ctx.lineTo(w, toScreenY(0));
      ctx.stroke();
    }
    if (viewCam.xMin <= 0 && viewCam.xMax >= 0) {
      ctx.beginPath();
      ctx.moveTo(toScreenX(0), 0);
      ctx.lineTo(toScreenX(0), h);
      ctx.stroke();
    }

    // Integer tick labels along axes when comfortably spaced
    if (pxPerStep >= 36) {
      const tickColor = theme === 'dark' ? '#cbd5e1' : '#334155';
      ctx.font = '11px ui-monospace, SFMono-Regular, Menlo, monospace';
      if (viewCam.yMin <= 0 && viewCam.yMax >= 0) {
        const yZero = Math.max(14, Math.min(h - 6, toScreenY(0) + 14));
        for (let gx = gxStart; gx <= viewCam.xMax + 1e-9; gx += step) {
          if (Math.abs(gx) < step * 0.25) continue;
          const sx = toScreenX(gx);
          if (sx < 14 || sx > w - 48) continue;
          drawHaloText(String(Number(gx.toFixed(2))), sx - 5, yZero, tickColor, 3);
        }
      }
      if (viewCam.xMin <= 0 && viewCam.xMax >= 0) {
        const xZero = Math.max(8, Math.min(w - 36, toScreenX(0) + 6));
        for (let gy = gyStart; gy <= viewCam.yMax + 1e-9; gy += step) {
          if (Math.abs(gy) < step * 0.25) continue;
          const sy = toScreenY(gy);
          if (sy < 24 || sy > h - 10) continue;
          const val = Number(gy.toFixed(2));
          const label = val === 1 ? 'i' : val === -1 ? '-i' : `${val}i`;
          drawHaloText(label, xZero, sy + 4, tickColor, 3);
        }
      }
    }

    const axisLabelColor = theme === 'dark' ? '#edeae2' : '#17191e';
    ctx.font = 'bold 12px system-ui, sans-serif';
    drawHaloText('Re(z)', w - 42, Math.max(16, Math.min(h - 10, toScreenY(0) - 6)), axisLabelColor);
    drawHaloText('Im(z)', Math.max(8, Math.min(w - 40, toScreenX(0) + 8)), 16, axisLabelColor);

    // Contours
    const contours = scene.objects.filter((o): o is ContourObject => o.kind === 'contour' && o.visible);
    const poles = scene.objects.filter((o): o is PoleObject => o.kind === 'pole' && o.visible);
    const mainContour = contours[0];

    for (const cObj of contours) {
      const contourColor = adaptPlotColor(cObj.color, theme);
      ctx.strokeStyle = contourColor;
      ctx.lineWidth = 3;
      ctx.beginPath();
      const segs = 120;
      for (let i = 0; i <= segs; i++) {
        const theta = (2 * Math.PI * i) / segs;
        const x = cObj.cx + cObj.rx * Math.cos(theta);
        const y = cObj.cy + cObj.ry * Math.sin(theta);
        if (i === 0) ctx.moveTo(toScreenX(x), toScreenY(y));
        else ctx.lineTo(toScreenX(x), toScreenY(y));
      }
      ctx.closePath();
      ctx.stroke();

      // Orientation arrows (counterclockwise)
      for (const angle of [0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2]) {
        const ax = cObj.cx + cObj.rx * Math.cos(angle);
        const ay = cObj.cy + cObj.ry * Math.sin(angle);
        const tx = -cObj.rx * Math.sin(angle);
        const ty = cObj.ry * Math.cos(angle);
        const sx = toScreenX(ax);
        const sy = toScreenY(ay);
        const ang = Math.atan2(-(ty / spanY), tx / spanX);
        ctx.fillStyle = contourColor;
        ctx.beginPath();
        ctx.moveTo(sx + 8 * Math.cos(ang), sy + 8 * Math.sin(ang));
        ctx.lineTo(sx - 6 * Math.cos(ang - 0.55), sy - 6 * Math.sin(ang - 0.55));
        ctx.lineTo(sx - 6 * Math.cos(ang + 0.55), sy - 6 * Math.sin(ang + 0.55));
        ctx.closePath();
        ctx.fill();
      }

      // Resize handle at rightmost edge (cx + rx, cy)
      const hx = toScreenX(cObj.cx + cObj.rx);
      const hy = toScreenY(cObj.cy);
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = contourColor;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(hx, hy, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.font = 'bold 13px system-ui, sans-serif';
      drawHaloText(
        cObj.id,
        toScreenX(cObj.cx + cObj.rx * 0.72) + 6,
        toScreenY(cObj.cy + cObj.ry * 0.72) - 6,
        contourColor
      );
    }

    // Poles, little circles C_k, and cancellation cuts T_k
    for (const p of poles) {
      const hasContour = Boolean(mainContour);
      const inside = mainContour
        ? isInsideEllipse({ re: p.re, im: p.im }, mainContour.cx, mainContour.cy, mainContour.rx, mainContour.ry)
        : false;
      const sx = toScreenX(p.re);
      const sy = toScreenY(p.im);

      // Small circle C_k and cut T_k if inside contour and overlay enabled
      if (inside && mainContour) {
        const ckRadius = Math.min(mainContour.rx, mainContour.ry) * 0.16;
        if (scene.overlay?.showCircles) {
          ctx.strokeStyle = adaptPlotColor('#22c55e', theme);
          ctx.lineWidth = 2;
          ctx.beginPath();
          const rxPx = Math.abs(toScreenX(p.re + ckRadius) - sx);
          const ryPx = Math.abs(toScreenY(p.im + ckRadius) - sy);
          ctx.ellipse(sx, sy, rxPx, ryPx, 0, 0, Math.PI * 2);
          ctx.stroke();
        }

        if (scene.overlay?.showCuts) {
          const dx = p.re - mainContour.cx;
          const dy = p.im - mainContour.cy;
          const ang = Math.atan2(dy, dx);
          const bx = mainContour.cx + mainContour.rx * Math.cos(ang);
          const by = mainContour.cy + mainContour.ry * Math.sin(ang);
          const cxStart = p.re + ckRadius * Math.cos(ang);
          const cyStart = p.im + ckRadius * Math.sin(ang);

          const x1 = toScreenX(cxStart);
          const y1 = toScreenY(cyStart);
          const x2 = toScreenX(bx);
          const y2 = toScreenY(by);
          const nx = -(y2 - y1);
          const ny = x2 - x1;
          const nLen = Math.hypot(nx, ny) || 1;
          const ox = (nx / nLen) * 3;
          const oy = (ny / nLen) * 3;

          ctx.strokeStyle = adaptPlotColor('#facc15', theme);
          ctx.lineWidth = 1.9;
          ctx.beginPath();
          ctx.moveTo(x1 + ox, y1 + oy);
          ctx.lineTo(x2 + ox, y2 + oy);
          ctx.moveTo(x1 - ox, y1 - oy);
          ctx.lineTo(x2 - ox, y2 - oy);
          ctx.stroke();
        }
      }

      const poleColor = hasContour
        ? adaptPlotColor(inside ? '#22c55e' : '#f59e0b', theme)
        : adaptPlotColor(p.color || (theme === 'dark' ? '#e5a93c' : '#9a4d08'), theme);

      // Pole marker with subtle halo
      ctx.save();
      ctx.lineCap = 'round';
      ctx.strokeStyle = haloColor;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(sx - 6, sy - 6);
      ctx.lineTo(sx + 6, sy + 6);
      ctx.moveTo(sx + 6, sy - 6);
      ctx.lineTo(sx - 6, sy + 6);
      ctx.stroke();

      ctx.strokeStyle = poleColor;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(sx - 6, sy - 6);
      ctx.lineTo(sx + 6, sy + 6);
      ctx.moveTo(sx + 6, sy - 6);
      ctx.lineTo(sx - 6, sy + 6);
      ctx.stroke();
      ctx.restore();

      ctx.font = 'bold 12px system-ui, sans-serif';
      const labelText = hasContour
        ? `${p.label ?? p.id} ${inside ? '(dentro)' : '(fuori)'}`
        : (p.label ?? p.id);
      drawHaloText(labelText, sx + 10, sy - 6, theme === 'dark' ? '#f8fafc' : '#0f172a');
    }

    // Conformal transformed grid w = f(z) overlay
    if (showConformalGrid && complexFn) {
      const gridVals = [-1.5, -1.0, -0.5, 0, 0.5, 1.0, 1.5];
      const steps = 64;
      const minG = -1.5;
      const maxG = 1.5;
      const maxJump = spanX * 0.45;
      const traceLine = (isVert: boolean, fixed: number, color: string) => {
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        let prevW: Complex | null = null;
        for (let i = 0; i <= steps; i++) {
          const t = minG + ((maxG - minG) * i) / steps;
          const zPt: Complex = isVert ? { re: fixed, im: t } : { re: t, im: fixed };
          const wPt = complexFn(zPt);
          if (!Number.isFinite(wPt.re) || !Number.isFinite(wPt.im) || cAbs(wPt) > 40) {
            prevW = null;
            continue;
          }
          if (prevW && Math.hypot(wPt.re - prevW.re, wPt.im - prevW.im) > maxJump) {
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(toScreenX(wPt.re), toScreenY(wPt.im));
          } else if (!prevW) {
            ctx.moveTo(toScreenX(wPt.re), toScreenY(wPt.im));
          } else {
            ctx.lineTo(toScreenX(wPt.re), toScreenY(wPt.im));
          }
          prevW = wPt;
        }
        ctx.stroke();
      };

      const colRe = adaptPlotColor('#38bdf8', theme);
      const colIm = adaptPlotColor('#34d399', theme);
      for (const gv of gridVals) {
        traceLine(true, gv, colRe);
        traceLine(false, gv, colIm);
      }

      if (probe) {
        const halfSq = 0.14;
        const corners: Complex[] = [];
        for (let i = 0; i <= 24; i++) {
          const t = i / 6;
          let zPt: Complex;
          if (t < 1) zPt = { re: probe.z.re - halfSq + 2 * halfSq * t, im: probe.z.im - halfSq };
          else if (t < 2) zPt = { re: probe.z.re + halfSq, im: probe.z.im - halfSq + 2 * halfSq * (t - 1) };
          else if (t < 3) zPt = { re: probe.z.re + halfSq - 2 * halfSq * (t - 2), im: probe.z.im + halfSq };
          else zPt = { re: probe.z.re - halfSq, im: probe.z.im + halfSq - 2 * halfSq * (t - 3) };
          const wPt = complexFn(zPt);
          if (Number.isFinite(wPt.re) && Number.isFinite(wPt.im) && cAbs(wPt) <= 40) {
            corners.push(wPt);
          }
        }
        if (corners.length >= 4) {
          ctx.strokeStyle = adaptPlotColor('#facc15', theme);
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          corners.forEach((pt, idx) => {
            if (idx === 0) ctx.moveTo(toScreenX(pt.re), toScreenY(pt.im));
            else ctx.lineTo(toScreenX(pt.re), toScreenY(pt.im));
          });
          ctx.closePath();
          ctx.stroke();
        }
      }
    }
  }, [scene, cam, theme, colorMode, complexFn, isDragging, showConformalGrid, probe]);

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
    if (!canvas) return cam;
    const rect = canvas.getBoundingClientRect();
    return getEffectiveComplexBounds(cam, rect.width || 640, rect.height || 460);
  };

  const screenToWorld = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const viewCam = getEffectiveComplexBounds(cam, rect.width || 640, rect.height || 460);
    return {
      x: viewCam.xMin + ((clientX - rect.left) / rect.width) * (viewCam.xMax - viewCam.xMin),
      y: viewCam.yMax - ((clientY - rect.top) / rect.height) * (viewCam.yMax - viewCam.yMin),
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const wPos = screenToWorld(e.clientX, e.clientY);
    const viewCam = getCurrentViewCam();
    const tol = (viewCam.xMax - viewCam.xMin) * 0.035;

    if (tool === 'manipulate') {
      // Check resize handle on contour
      const contours = scene.objects.filter((o): o is ContourObject => o.kind === 'contour' && o.visible);
      for (const cObj of contours) {
        if (Math.hypot(wPos.x - (cObj.cx + cObj.rx), wPos.y - cObj.cy) < tol) {
          setIsDragging(true);
          dragRef.current = {
            active: true,
            target: 'contourResize',
            id: cObj.id,
            startX: e.clientX,
            startY: e.clientY,
            startCam: cam,
            startObj: { cx: cObj.cx, cy: cObj.cy, rx: cObj.rx, ry: cObj.ry },
            moved: false,
          };
          return;
        }
      }

      // Check pole hit
      const poles = scene.objects.filter((o): o is PoleObject => o.kind === 'pole' && o.visible);
      const hitPole = poles.find((p) => Math.hypot(p.re - wPos.x, p.im - wPos.y) < tol);
      if (hitPole && onUpdatePole) {
        setIsDragging(true);
        dragRef.current = {
          active: true,
          target: 'pole',
          id: hitPole.id,
          startX: e.clientX,
          startY: e.clientY,
          startCam: cam,
          moved: false,
        };
        return;
      }

      // Check contour rim hit to move contour
      for (const cObj of contours) {
        const normDist = Math.hypot((wPos.x - cObj.cx) / cObj.rx, (wPos.y - cObj.cy) / cObj.ry);
        if (Math.abs(normDist - 1) < 0.08 && onUpdateContour) {
          setIsDragging(true);
          dragRef.current = {
            active: true,
            target: 'contourMove',
            id: cObj.id,
            startX: e.clientX,
            startY: e.clientY,
            startCam: cam,
            startObj: { cx: cObj.cx, cy: cObj.cy, rx: cObj.rx, ry: cObj.ry },
            moved: false,
          };
          return;
        }
      }
    }

    setIsDragging(true);
    dragRef.current = {
      active: true,
      target: 'pan',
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
    const wPos = screenToWorld(e.clientX, e.clientY);

    if (dragRef.current.active) {
      const dxPx = e.clientX - dragRef.current.startX;
      const dyPx = e.clientY - dragRef.current.startY;
      if (Math.hypot(dxPx, dyPx) > 3) dragRef.current.moved = true;

      if (dragRef.current.target === 'pole' && dragRef.current.id && onUpdatePole) {
        onUpdatePole(dragRef.current.id, wPos.x, wPos.y);
        return;
      }
      if (dragRef.current.target === 'contourResize' && dragRef.current.id && dragRef.current.startObj && onUpdateContour) {
        const o = dragRef.current.startObj;
        const newR = Math.max(0.25, Math.hypot(wPos.x - o.cx, wPos.y - o.cy));
        onUpdateContour(dragRef.current.id, o.cx, o.cy, newR, newR);
        return;
      }
      const sc = dragRef.current.startCam;
      const scView = getEffectiveComplexBounds(sc, rect.width || 640, rect.height || 460);
      const dxWorld = (dxPx / rect.width) * (scView.xMax - scView.xMin);
      const dyWorld = (dyPx / rect.height) * (scView.yMax - scView.yMin);

      if (dragRef.current.target === 'contourMove' && dragRef.current.id && dragRef.current.startObj && onUpdateContour) {
        const o = dragRef.current.startObj;
        onUpdateContour(dragRef.current.id, o.cx + dxWorld, o.cy - dyWorld, o.rx, o.ry);
        return;
      }

      setCam({
        xMin: sc.xMin - dxWorld,
        xMax: sc.xMax - dxWorld,
        yMin: sc.yMin + dyWorld,
        yMax: sc.yMax + dyWorld,
      });
    }

    if (tool === 'probe' || tool === 'manipulate') {
      const z: Complex = { re: wPos.x, im: wPos.y };
      setProbe({ z, fz: complexFn ? complexFn(z) : null });
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const moved = dragRef.current.moved;
    dragRef.current.active = false;
    setIsDragging(false);
    if (!moved && tool === 'addPole' && onAddPole) {
      const wPos = screenToWorld(e.clientX, e.clientY);
      onAddPole(wPos.x, wPos.y);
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
      const prevView = getEffectiveComplexBounds(prev, rect.width || 640, rect.height || 460);
      return {
        xMin: wPos.x - (wPos.x - prevView.xMin) * factor,
        xMax: wPos.x + (prevView.xMax - wPos.x) * factor,
        yMin: wPos.y - (wPos.y - prevView.yMin) * factor,
        yMax: wPos.y + (prevView.yMax - wPos.y) * factor,
      };
    });
  };

  return (
    <div className="viz-wrapper">
      <div className="viz-toolbar">
        <div className="viz-tool-group" role="group" aria-label="Strumenti Piano Complesso">
          <button
            type="button"
            className="viz-btn"
            aria-pressed={tool === 'manipulate'}
            onClick={() => setTool('manipulate')}
            title="Trascina poli, sposta o ridimensiona il contorno C"
          >
            Sposta Poli / Contorno
          </button>
          <button
            type="button"
            className="viz-btn"
            aria-pressed={tool === 'probe'}
            onClick={() => setTool('probe')}
          >
            Sonda Complessa
          </button>
          {onAddPole && (
            <button
              type="button"
              className="viz-btn"
              aria-pressed={tool === 'addPole'}
              onClick={() => setTool('addPole')}
            >
              + Polo
            </button>
          )}
        </div>

        <div className="viz-tool-group" role="group" aria-label="Colorazione dominio">
          <button
            type="button"
            className="viz-btn"
            aria-pressed={colorMode === 'off'}
            onClick={() => setColorMode('off')}
            title="Nascondi la colorazione di dominio e mostra solo assi, contorni e punti"
          >
            Senza colori
          </button>
          <button
            type="button"
            className="viz-btn"
            aria-pressed={colorMode === 'smooth'}
            onClick={() => setColorMode('smooth')}
            title="Colorazione continua per fase e modulo senza bande nette"
          >
            Sfumato
          </button>
          <button
            type="button"
            className="viz-btn"
            aria-pressed={colorMode === 'contours'}
            onClick={() => setColorMode('contours')}
            title="Sfumato con linee di livello morbide su |f(z)| = 2^k"
          >
            Isolinee
          </button>
          <button
            type="button"
            className="viz-btn"
            aria-pressed={showConformalGrid}
            onClick={() => setShowConformalGrid((v) => !v)}
            title="Disegna l'immagine trasformata w = f(z) della griglia cartesiana [-1.5, 1.5]²"
          >
            Griglia f(z)
          </button>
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
          <button
            type="button"
            className="viz-btn"
            onClick={() => {
              const canvas = canvasRef.current;
              if (!canvas) return;
              const a = document.createElement('a');
              a.href = canvas.toDataURL('image/png');
              a.download = 'metodiviz-complex.png';
              a.click();
            }}
          >
            Salva PNG
          </button>
          <button
            type="button"
            className="viz-btn"
            onClick={() => {
              const svg = exportComplexToSvg(scene, theme, 900, 560);
              const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
              const url = URL.createObjectURL(blob);
              const a = document.createElement('a');
              a.href = url;
              a.download = 'metodiviz-complex.svg';
              a.click();
              URL.revokeObjectURL(url);
            }}
          >
            Salva SVG
          </button>
        </div>
      </div>

      <div className="viz-canvas-host" ref={hostRef}>
        <canvas
          ref={canvasRef}
          style={{
            cursor: tool === 'manipulate' ? (isDragging ? 'grabbing' : 'grab') : 'crosshair',
          }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerLeave={() => {
            dragRef.current.active = false;
            setIsDragging(false);
            setProbe(null);
          }}
          onWheel={handleWheel}
        />
      </div>

      <div className="viz-hud">
        {probe ? (
          <div>
            <strong>z = {formatComplex(probe.z, 2)}</strong> (|z|={cAbs(probe.z).toFixed(2)}, arg=
            {((cArg(probe.z) * 180) / Math.PI).toFixed(0)}°)
            {probe.fz && (
              <span>
                {' '}
                • f(z) = {formatComplex(probe.fz, 2)} (|f|={cAbs(probe.fz).toFixed(2)})
              </span>
            )}
          </div>
        ) : (
          <div className="viz-hud-muted">
            {hasVisibleContour
              ? 'Trascina i poli (✕) dentro o fuori dal contorno C, oppure usa la maniglia bianca su C per ridimensionarlo'
              : 'Muovi il cursore sul piano complesso per ispezionare z e f(z), trascina per spostarti o usa la rotella per lo zoom'}
          </div>
        )}
        {colorMode !== 'off' && (
          <div className="complex-legend">
            Fase arg(f): 0° rosso · 90° verde · 180° ciano · 270° viola | Modulo |f|: scuro = 0, chiaro = infinito
          </div>
        )}
      </div>
    </div>
  );
};
