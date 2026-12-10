import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { buildParamScope, compileRealExpr } from '../engine/dsl/runtime';
import {
  CurveObject,
  ParametricSurfaceObject,
  PointObject,
  PolygonalObject,
  SceneSpec,
  SurfaceObject,
} from '../engine/dsl/types';
import {
  SurfaceColorMode,
  adaptPlotColor,
  extractLevelSegments2D,
  sampleHeightColor,
  sampleNeutralColor,
  sampleSolidShadedColor,
} from '../engine/math/colorPalettes';
import { curvePointAndTangent, partialDerivatives2D, polygonalVertices } from '../engine/math/numerics';

interface View3DProps {
  scene: SceneSpec;
  theme: 'dark' | 'light';
  onAddPoint?: (x: number, y: number, z: number) => void;
}

type Tool3D = 'orbit' | 'probe' | 'tangent' | 'addPoint';

interface ProbeInfo3D {
  x: number;
  y: number;
  z: number;
  fx?: number;
  fy?: number;
  sourceLabel: string;
}

interface SampledCartesianGrid {
  grid: number[][];
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
}

const COLOR_MODE_3D_KEY = 'metodiviz.3dColorMode.v1';

function loadSaved3DColorMode(): SurfaceColorMode {
  try {
    const raw = window.localStorage.getItem(COLOR_MODE_3D_KEY);
    if (raw === 'height' || raw === 'solid' || raw === 'neutral') return raw;
  } catch {
    // Ignore storage access errors
  }
  return 'height';
}

function disposeGroupChildren(group: THREE.Group | null) {
  if (!group) return;
  while (group.children.length > 0) {
    const child = group.children[0];
    group.remove(child);
    child.traverse((obj) => {
      const meshLike = obj as THREE.Mesh;
      if (meshLike.geometry) meshLike.geometry.dispose();
      const mat = meshLike.material;
      if (Array.isArray(mat)) {
        mat.forEach((m) => {
          const spriteMat = m as THREE.SpriteMaterial;
          if (spriteMat.map) spriteMat.map.dispose();
          m.dispose();
        });
      } else if (mat) {
        const spriteMat = mat as THREE.SpriteMaterial;
        if (spriteMat.map) spriteMat.map.dispose();
        mat.dispose();
      }
    });
  }
}

function makeTextSprite(text: string, color: string): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.font = 'bold 34px system-ui, sans-serif';
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 64, 32);
  }
  const tex = new THREE.CanvasTexture(canvas);
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(0.55, 0.28, 1);
  return sprite;
}

function pickSurfaceColor(
  mode: SurfaceColorMode,
  hex: string,
  normZ: number,
  theme: 'dark' | 'light'
): [number, number, number] {
  if (mode === 'solid') return sampleSolidShadedColor(hex, normZ, theme);
  if (mode === 'neutral') return sampleNeutralColor(normZ, theme);
  return sampleHeightColor(normZ, theme);
}

function buildIndexedMesh(
  positions: number[],
  colors: number[],
  segsU: number,
  segsV: number,
  isWireframe: boolean
): THREE.Mesh {
  const indices: number[] = [];
  for (let iv = 0; iv < segsV; iv++) {
    for (let iu = 0; iu < segsU; iu++) {
      const a = iv * (segsU + 1) + iu;
      const b = a + 1;
      const c = a + (segsU + 1);
      const d = c + 1;
      indices.push(a, b, d, a, d, c);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const mat = new THREE.MeshPhongMaterial({
    vertexColors: true,
    side: THREE.DoubleSide,
    wireframe: isWireframe,
    shininess: 35,
    transparent: true,
    opacity: 0.92,
  });
  return new THREE.Mesh(geo, mat);
}

export const View3D: React.FC<View3DProps> = ({ scene, theme, onAddPoint }) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const threeSceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const staticGroupRef = useRef<THREE.Group | null>(null);
  const dynamicGroupRef = useRef<THREE.Group | null>(null);
  const tangentGroupRef = useRef<THREE.Group | null>(null);
  const sectionGroupRef = useRef<THREE.Group | null>(null);
  const cartesianGridsRef = useRef<SampledCartesianGrid[]>([]);
  const surfaceMeshesRef = useRef<
    Array<{ mesh: THREE.Mesh; id: string; fn?: (x: number, y: number) => number }>
  >([]);
  const curveLinesRef = useRef<Array<{ line: THREE.Line; id: string }>>([]);

  const [tool, setTool] = useState<Tool3D>('orbit');
  const [wireframe, setWireframe] = useState(false);
  const [colorMode, setColorMode] = useState<SurfaceColorMode>(loadSaved3DColorMode);
  const [showSection, setShowSection] = useState(false);
  const [sectionZ, setSectionZ] = useState(() => 0.5 * (scene.range.z[0] + scene.range.z[1]));
  const [webglError, setWebglError] = useState<string | null>(null);
  const [probe, setProbe] = useState<ProbeInfo3D | null>(null);
  const [tangentInfo, setTangentInfo] = useState<{
    x: number;
    y: number;
    z: number;
    fx: number;
    fy: number;
  } | null>(null);

  const toolRef = useRef(tool);
  toolRef.current = tool;
  const onAddPointRef = useRef(onAddPoint);
  onAddPointRef.current = onAddPoint;

  const scope = useMemo(() => buildParamScope(scene), [scene]);

  useEffect(() => {
    try {
      window.localStorage.setItem(COLOR_MODE_3D_KEY, colorMode);
    } catch {
      // Ignore storage quota errors
    }
  }, [colorMode]);

  const sceneIdentityKey = `${scene.view}|${scene.range.x.join(',')}|${scene.range.y.join(',')}|${scene.range.z.join(',')}|${scene.objects.map((o) => o.id).join(',')}`;
  useEffect(() => {
    setTangentInfo(null);
    setProbe(null);
    setSectionZ((prev) => {
      const [zMin, zMax] = scene.range.z;
      if (prev < zMin || prev > zMax) {
        return Number((0.5 * (zMin + zMax)).toFixed(2));
      }
      return prev;
    });
  }, [sceneIdentityKey, scene.range.z]);

  // Initialize Three.js scene once
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      setWebglError('Impossibile inizializzare WebGL su questo browser. Verifica l’accelerazione hardware oppure usa le viste 2D/Complesso.');
      return;
    }
    setWebglError(null);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(container.clientWidth || 640, container.clientHeight || 480);
    container.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    const threeScene = new THREE.Scene();
    threeSceneRef.current = threeScene;
    const camera = new THREE.PerspectiveCamera(
      45,
      (container.clientWidth || 640) / (container.clientHeight || 480),
      0.1,
      200
    );
    camera.up.set(0, 0, 1);
    camera.position.set(5.2, -5.2, 4.1);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.target.set(0, 0, 0);
    controlsRef.current = controls;

    // Lights
    const amb = new THREE.AmbientLight(0xffffff, 0.72);
    const dir1 = new THREE.DirectionalLight(0xffffff, 0.85);
    dir1.position.set(6, -6, 10);
    const dir2 = new THREE.DirectionalLight(0x93c5fd, 0.42);
    dir2.position.set(-6, 6, -4);
    threeScene.add(amb, dir1, dir2);

    const staticGroup = new THREE.Group();
    const dynamicGroup = new THREE.Group();
    const tangentGroup = new THREE.Group();
    const sectionGroup = new THREE.Group();
    threeScene.add(staticGroup, dynamicGroup, tangentGroup, sectionGroup);
    staticGroupRef.current = staticGroup;
    dynamicGroupRef.current = dynamicGroup;
    tangentGroupRef.current = tangentGroup;
    sectionGroupRef.current = sectionGroup;

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downPos = { x: 0, y: 0 };

    const updatePointer = (ev: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
    };

    const handlePointerDown = (ev: PointerEvent) => {
      downPos = { x: ev.clientX, y: ev.clientY };
    };

    const handlePointerMove = (ev: PointerEvent) => {
      if (toolRef.current !== 'probe' && toolRef.current !== 'tangent') return;
      updatePointer(ev);
      raycaster.setFromCamera(pointer, camera);
      const meshes = surfaceMeshesRef.current.map((s) => s.mesh);
      const hits = raycaster.intersectObjects(meshes, false);
      if (hits.length > 0) {
        const hit = hits[0];
        const entry = surfaceMeshesRef.current.find((s) => s.mesh === hit.object);
        const p = hit.point;
        if (entry?.fn) {
          const d = partialDerivatives2D(entry.fn, p.x, p.y);
          setProbe({ x: p.x, y: p.y, z: p.z, fx: d.fx, fy: d.fy, sourceLabel: entry.id });
        } else {
          setProbe({ x: p.x, y: p.y, z: p.z, sourceLabel: entry?.id ?? 'Superficie' });
        }
        return;
      }
      const lines = curveLinesRef.current.map((c) => c.line);
      raycaster.params.Line = { threshold: 0.18 };
      const lineHits = raycaster.intersectObjects(lines, false);
      if (lineHits.length > 0) {
        const p = lineHits[0].point;
        const entry = curveLinesRef.current.find((c) => c.line === lineHits[0].object);
        setProbe({ x: p.x, y: p.y, z: p.z, sourceLabel: entry?.id ?? 'Curva' });
      } else {
        setProbe(null);
      }
    };

    const handlePointerUp = (ev: PointerEvent) => {
      const dist = Math.hypot(ev.clientX - downPos.x, ev.clientY - downPos.y);
      if (dist > 5) return; // Was a drag/orbit, not a click

      const activeTool = toolRef.current;
      if (activeTool !== 'tangent' && activeTool !== 'addPoint') return;

      updatePointer(ev);
      raycaster.setFromCamera(pointer, camera);
      const meshes = surfaceMeshesRef.current.map((s) => s.mesh);
      const hits = raycaster.intersectObjects(meshes, false);

      if (activeTool === 'tangent' && hits.length > 0) {
        const hit = hits[0];
        const entry = surfaceMeshesRef.current.find((s) => s.mesh === hit.object);
        if (entry?.fn) {
          const d = partialDerivatives2D(entry.fn, hit.point.x, hit.point.y);
          setTangentInfo({
            x: hit.point.x,
            y: hit.point.y,
            z: hit.point.z,
            fx: d.fx,
            fy: d.fy,
          });
        }
      } else if (activeTool === 'addPoint') {
        if (hits.length > 0) {
          const p = hits[0].point;
          onAddPointRef.current?.(p.x, p.y, p.z);
        } else {
          const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
          const target = new THREE.Vector3();
          if (raycaster.ray.intersectPlane(plane, target)) {
            onAddPointRef.current?.(target.x, target.y, target.z);
          }
        }
      }
    };

    renderer.domElement.addEventListener('pointerdown', handlePointerDown);
    renderer.domElement.addEventListener('pointermove', handlePointerMove);
    renderer.domElement.addEventListener('pointerup', handlePointerUp);

    let rafId = 0;
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      controls.update();
      renderer.render(threeScene, camera);
    };
    animate();

    const resizeObs = new ResizeObserver(() => {
      const w = container.clientWidth || 640;
      const h = container.clientHeight || 480;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObs.observe(container);

    return () => {
      cancelAnimationFrame(rafId);
      resizeObs.disconnect();
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
      renderer.domElement.removeEventListener('pointermove', handlePointerMove);
      renderer.domElement.removeEventListener('pointerup', handlePointerUp);
      disposeGroupChildren(staticGroup);
      disposeGroupChildren(dynamicGroup);
      disposeGroupChildren(tangentGroup);
      disposeGroupChildren(sectionGroup);
      controls.dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  // Update background, grid and axes on theme change
  useEffect(() => {
    const renderer = rendererRef.current;
    const staticGroup = staticGroupRef.current;
    if (renderer) {
      renderer.setClearColor(theme === 'dark' ? 0x121417 : 0xf5f2eb, 1);
    }
    if (!staticGroup) return;

    disposeGroupChildren(staticGroup);

    const gridColor1 = theme === 'dark' ? 0x475569 : 0x64748b;
    const gridColor2 = theme === 'dark' ? 0x334155 : 0x94a3b8;
    const grid = new THREE.GridHelper(10, 10, gridColor1, gridColor2);
    grid.rotation.x = Math.PI / 2;
    (grid.material as THREE.Material).transparent = true;
    (grid.material as THREE.Material).opacity = theme === 'dark' ? 0.38 : 0.36;
    staticGroup.add(grid);

    const axisLen = 4.2;
    const makeAxis = (to: THREE.Vector3, hex: number) => {
      const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), to]);
      const mat = new THREE.LineBasicMaterial({ color: hex });
      return new THREE.Line(geo, mat);
    };
    const xHex = theme === 'dark' ? 0xf87171 : 0xb91c1c;
    const yHex = theme === 'dark' ? 0x4ade80 : 0x15803d;
    const zHex = theme === 'dark' ? 0x60a5fa : 0x1d4ed8;
    staticGroup.add(
      makeAxis(new THREE.Vector3(axisLen, 0, 0), xHex),
      makeAxis(new THREE.Vector3(0, axisLen, 0), yHex),
      makeAxis(new THREE.Vector3(0, 0, axisLen), zHex)
    );

    const lblX = makeTextSprite('X', theme === 'dark' ? '#f87171' : '#b91c1c');
    lblX.position.set(axisLen + 0.35, 0, 0);
    const lblY = makeTextSprite('Y', theme === 'dark' ? '#4ade80' : '#15803d');
    lblY.position.set(0, axisLen + 0.35, 0);
    const lblZ = makeTextSprite('Z', theme === 'dark' ? '#60a5fa' : '#1d4ed8');
    lblZ.position.set(0, 0, axisLen + 0.35);
    staticGroup.add(lblX, lblY, lblZ);
  }, [theme]);

  // Rebuild dynamic mathematical objects whenever scene/scope/wireframe/colorMode/theme changes
  useEffect(() => {
    const group = dynamicGroupRef.current;
    if (!group) return;

    disposeGroupChildren(group);
    surfaceMeshesRef.current = [];
    curveLinesRef.current = [];
    cartesianGridsRef.current = [];

    const [xMin, xMax] = scene.range.x;
    const [yMin, yMax] = scene.range.y;
    const [zMin, zMax] = scene.range.z;

    // Surfaces z = f(x, y)
    const surfaces = scene.objects.filter((o): o is SurfaceObject => o.kind === 'surface' && o.visible);
    for (const surf of surfaces) {
      const compiled = compileRealExpr(surf.expr, scope);
      if (!compiled) continue;
      const fn = (x: number, y: number) => compiled({ x, y });

      const segs = 60;
      const positions: number[] = [];
      const colors: number[] = [];
      const grid: number[][] = [];

      for (let iy = 0; iy <= segs; iy++) {
        const y = yMin + ((yMax - yMin) * iy) / segs;
        const row: number[] = [];
        for (let ix = 0; ix <= segs; ix++) {
          const x = xMin + ((xMax - xMin) * ix) / segs;
          let z = fn(x, y);
          if (!Number.isFinite(z)) {
            row.push(Number.NaN);
            z = 0;
          } else {
            z = Math.max(zMin * 2, Math.min(zMax * 2, z));
            row.push(z);
          }
          positions.push(x, y, z);
          const normZ = (z - zMin) / Math.max(1e-6, zMax - zMin);
          const [r, g, b] = pickSurfaceColor(colorMode, surf.color, normZ, theme);
          colors.push(r, g, b);
        }
        grid.push(row);
      }

      cartesianGridsRef.current.push({ grid, xMin, xMax, yMin, yMax });
      const mesh = buildIndexedMesh(positions, colors, segs, segs, Boolean(surf.wireframe || wireframe));
      group.add(mesh);
      surfaceMeshesRef.current.push({ mesh, id: surf.id, fn });
    }

    // Parametric Surfaces Sigma(u, v)
    const paramSurfaces = scene.objects.filter(
      (o): o is ParametricSurfaceObject => o.kind === 'parametric' && o.visible
    );
    for (const pSurf of paramSurfaces) {
      const fxC = compileRealExpr(pSurf.xExpr, scope);
      const fyC = compileRealExpr(pSurf.yExpr, scope);
      const fzC = compileRealExpr(pSurf.zExpr, scope);
      const uMinC = compileRealExpr(pSurf.uMin, scope);
      const uMaxC = compileRealExpr(pSurf.uMax, scope);
      const vMinC = compileRealExpr(pSurf.vMin, scope);
      const vMaxC = compileRealExpr(pSurf.vMax, scope);
      if (!fxC || !fyC || !fzC || !uMinC || !uMaxC || !vMinC || !vMaxC) continue;

      const uMin = uMinC({});
      const uMax = uMaxC({});
      const vMin = vMinC({});
      const vMax = vMaxC({});
      const segsU = 44;
      const segsV = 36;
      const positions: number[] = [];
      const colors: number[] = [];

      for (let iv = 0; iv <= segsV; iv++) {
        const v = vMin + ((vMax - vMin) * iv) / segsV;
        for (let iu = 0; iu <= segsU; iu++) {
          const u = uMin + ((uMax - uMin) * iu) / segsU;
          const x = fxC({ u, v });
          const y = fyC({ u, v });
          const z = fzC({ u, v });
          const px = Number.isFinite(x) ? x : 0;
          const py = Number.isFinite(y) ? y : 0;
          const pz = Number.isFinite(z) ? z : 0;
          positions.push(px, py, pz);
          const normZ = (pz - zMin) / Math.max(1e-6, zMax - zMin);
          const [r, g, b] = pickSurfaceColor(colorMode, pSurf.color, normZ, theme);
          colors.push(r, g, b);
        }
      }

      const mesh = buildIndexedMesh(positions, colors, segsU, segsV, Boolean(pSurf.wireframe || wireframe));
      group.add(mesh);
      surfaceMeshesRef.current.push({ mesh, id: pSurf.id });
    }

    // Curves 3D
    const curves = scene.objects.filter((o): o is CurveObject => o.kind === 'curve' && o.visible);
    const curveMap = new Map<
      string,
      { fx: (t: number) => number; fy: (t: number) => number; fz: (t: number) => number; a: number; b: number }
    >();

    for (const cObj of curves) {
      const fxC = compileRealExpr(cObj.xExpr, scope);
      const fyC = compileRealExpr(cObj.yExpr, scope);
      const fzC = cObj.zExpr ? compileRealExpr(cObj.zExpr, scope) : () => 0;
      const tMinC = compileRealExpr(cObj.tMin, scope);
      const tMaxC = compileRealExpr(cObj.tMax, scope);
      if (!fxC || !fyC || !fzC || !tMinC || !tMaxC) continue;

      const fx = (t: number) => fxC({ t });
      const fy = (t: number) => fyC({ t });
      const fz = (t: number) => fzC({ t });
      const tMin = tMinC({});
      const tMax = tMaxC({});
      curveMap.set(cObj.id, { fx, fy, fz, a: tMin, b: tMax });

      const samples = 220;
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= samples; i++) {
        const t = tMin + ((tMax - tMin) * i) / samples;
        const x = fx(t);
        const y = fy(t);
        const z = fz(t);
        if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) {
          pts.push(new THREE.Vector3(x, y, z));
        }
      }
      if (pts.length >= 2) {
        const geo = new THREE.BufferGeometry().setFromPoints(pts);
        const mat = new THREE.LineBasicMaterial({ color: adaptPlotColor(cObj.color, theme), linewidth: 2 });
        const line = new THREE.Line(geo, mat);
        group.add(line);
        curveLinesRef.current.push({ line, id: cObj.id });

        // Tangent vector at parameter s (if overlay requests it)
        const sVal = scope[cObj.showTangentAtParam ?? 's'];
        if (scene.overlay?.showTangentVector && Number.isFinite(sVal)) {
          const tClamped = Math.max(tMin, Math.min(tMax, sVal));
          const { point, tangent } = curvePointAndTangent(fx, fy, fz, tClamped);
          const origin = new THREE.Vector3(point.x, point.y, point.z);
          const dir = new THREE.Vector3(tangent.x, tangent.y, tangent.z);
          const len = dir.length();
          if (len > 1e-6) {
            const tangentHex = theme === 'dark' ? 0x34d399 : 0x15803d;
            const arrow = new THREE.ArrowHelper(
              dir.clone().normalize(),
              origin,
              Math.min(1.6, len),
              tangentHex,
              0.2,
              0.1
            );
            group.add(arrow);
            const dot = new THREE.Mesh(
              new THREE.SphereGeometry(0.08, 16, 16),
              new THREE.MeshBasicMaterial({ color: tangentHex })
            );
            dot.position.copy(origin);
            group.add(dot);
          }
        }
      }
    }

    // Polygonals
    const polys = scene.objects.filter((o): o is PolygonalObject => o.kind === 'polygonal' && o.visible);
    for (const pObj of polys) {
      const target = curveMap.get(pObj.curveId);
      const segFn = compileRealExpr(pObj.segmentsExpr, scope);
      if (!target || !segFn) continue;
      const N = Math.max(1, Math.min(200, Math.round(segFn({}))));
      const verts = polygonalVertices(target.fx, target.fy, target.fz, target.a, target.b, N);
      const pts = verts.map((v) => new THREE.Vector3(v.x, v.y, v.z));
      const polyColor = adaptPlotColor(pObj.color, theme);
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      const mat = new THREE.LineBasicMaterial({ color: polyColor });
      group.add(new THREE.Line(geo, mat));

      const sphereGeo = new THREE.SphereGeometry(0.055, 12, 12);
      const sphereMat = new THREE.MeshBasicMaterial({ color: polyColor });
      for (const p of pts) {
        const m = new THREE.Mesh(sphereGeo, sphereMat);
        m.position.copy(p);
        group.add(m);
      }
    }

    // Points
    const points = scene.objects.filter((o): o is PointObject => o.kind === 'point' && o.visible);
    for (const pt of points) {
      const ptColor = adaptPlotColor(pt.color, theme);
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(0.09, 16, 16),
        new THREE.MeshBasicMaterial({ color: ptColor })
      );
      mesh.position.set(pt.x, pt.y, pt.z ?? 0);
      group.add(mesh);
      if (pt.label) {
        const lbl = makeTextSprite(pt.label, ptColor);
        lbl.position.set(pt.x, pt.y, (pt.z ?? 0) + 0.25);
        group.add(lbl);
      }
    }
  }, [scene, scope, wireframe, colorMode, theme]);

  // Update section plane z = c and extract 3D intersection curves
  useEffect(() => {
    const secGroup = sectionGroupRef.current;
    if (!secGroup) return;
    disposeGroupChildren(secGroup);
    if (!showSection) return;

    const spanX = scene.range.x[1] - scene.range.x[0];
    const spanY = scene.range.y[1] - scene.range.y[0];
    const planeSize = Math.max(8, spanX, spanY);
    const planeCx = 0.5 * (scene.range.x[0] + scene.range.x[1]);
    const planeCy = 0.5 * (scene.range.y[0] + scene.range.y[1]);

    const secGeo = new THREE.PlaneGeometry(planeSize, planeSize);
    const secMat = new THREE.MeshBasicMaterial({
      color: theme === 'dark' ? 0x38bdf8 : 0x0284c7,
      transparent: true,
      opacity: theme === 'dark' ? 0.2 : 0.16,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const secMesh = new THREE.Mesh(secGeo, secMat);
    secMesh.position.set(planeCx, planeCy, sectionZ);
    secGroup.add(secMesh);

    const curveColor = theme === 'dark' ? 0xe5a93c : 0x9a4d08;
    for (const entry of cartesianGridsRef.current) {
      const segs = extractLevelSegments2D(
        entry.grid,
        entry.xMin,
        entry.xMax,
        entry.yMin,
        entry.yMax,
        sectionZ
      );
      if (segs.length === 0) continue;
      const verts: number[] = [];
      for (const s of segs) {
        verts.push(s.x1, s.y1, sectionZ + 0.002, s.x2, s.y2, sectionZ + 0.002);
      }
      const lineGeo = new THREE.BufferGeometry();
      lineGeo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
      const lineMat = new THREE.LineBasicMaterial({ color: curveColor });
      secGroup.add(new THREE.LineSegments(lineGeo, lineMat));
    }
  }, [showSection, sectionZ, scene, scope, theme, wireframe, colorMode]);

  // Render Tangent Plane overlay when tangentInfo changes
  useEffect(() => {
    const tGroup = tangentGroupRef.current;
    if (!tGroup) return;
    disposeGroupChildren(tGroup);
    if (!tangentInfo) return;

    const { x, y, z, fx, fy } = tangentInfo;
    const size = 1.1;
    const corners = [
      [-size, -size],
      [size, -size],
      [size, size],
      [-size, size],
    ].map(([dx, dy]) => new THREE.Vector3(x + dx, y + dy, z + fx * dx + fy * dy));

    const planeGeo = new THREE.BufferGeometry().setFromPoints([
      corners[0],
      corners[1],
      corners[2],
      corners[0],
      corners[2],
      corners[3],
    ]);
    planeGeo.computeVertexNormals();
    const markerColor = theme === 'dark' ? 0xfacc15 : 0x9a4d08;
    const planeMat = new THREE.MeshBasicMaterial({
      color: markerColor,
      transparent: true,
      opacity: 0.36,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    tGroup.add(new THREE.Mesh(planeGeo, planeMat));

    const dot = new THREE.Mesh(
      new THREE.SphereGeometry(0.08, 16, 16),
      new THREE.MeshBasicMaterial({ color: markerColor })
    );
    dot.position.set(x, y, z);
    tGroup.add(dot);

    const normal = new THREE.Vector3(-fx, -fy, 1).normalize();
    tGroup.add(
      new THREE.ArrowHelper(
        normal,
        new THREE.Vector3(x, y, z),
        1.1,
        theme === 'dark' ? 0xf43f5e : 0xb91c1c,
        0.18,
        0.09
      )
    );

    const grad = new THREE.Vector3(fx, fy, 0);
    if (grad.length() > 1e-4) {
      tGroup.add(
        new THREE.ArrowHelper(
          grad.clone().normalize(),
          new THREE.Vector3(x, y, z),
          Math.min(1.3, grad.length()),
          theme === 'dark' ? 0x22c55e : 0x15803d,
          0.18,
          0.09
        )
      );
    }
  }, [tangentInfo, theme]);

  const setPresetCamera = (preset: '3d' | 'xy' | 'xz' | 'yz') => {
    const cam = cameraRef.current;
    const ctrl = controlsRef.current;
    if (!cam || !ctrl) return;
    ctrl.target.set(0, 0, 0);
    if (preset === '3d') cam.position.set(5.2, -5.2, 4.1);
    else if (preset === 'xy') cam.position.set(0, -0.01, 8.5);
    else if (preset === 'xz') cam.position.set(0, -8.5, 0);
    else if (preset === 'yz') cam.position.set(8.5, 0, 0);
    ctrl.update();
  };

  const handleSavePng = () => {
    const renderer = rendererRef.current;
    const threeScene = threeSceneRef.current;
    const camera = cameraRef.current;
    if (!renderer || !threeScene || !camera) return;
    renderer.render(threeScene, camera);
    const dataUrl = renderer.domElement.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = 'metodiviz-3d.png';
    a.click();
  };

  return (
    <div className="viz-wrapper">
      <div className="viz-toolbar">
        <div className="viz-tool-group" role="group" aria-label="Strumenti 3D">
          <button
            type="button"
            className="viz-btn"
            aria-pressed={tool === 'orbit'}
            onClick={() => setTool('orbit')}
            title="Ruota 360°, zoom e pan"
          >
            Orbita 360°
          </button>
          <button
            type="button"
            className="viz-btn"
            aria-pressed={tool === 'probe'}
            onClick={() => setTool('probe')}
            title="Passa il mouse su superfici o curve per leggere coordinate e gradiente"
          >
            Sonda
          </button>
          <button
            type="button"
            className="viz-btn"
            aria-pressed={tool === 'tangent'}
            onClick={() => setTool('tangent')}
            title="Clicca su una superficie per disegnare piano tangente, normale e gradiente"
          >
            Piano Tangente
          </button>
          {onAddPoint && (
            <button
              type="button"
              className="viz-btn"
              aria-pressed={tool === 'addPoint'}
              onClick={() => setTool('addPoint')}
              title="Clicca sulla scena per posizionare un punto"
            >
              + Punto
            </button>
          )}
        </div>

        <div className="viz-tool-group" role="group" aria-label="Proiezione e opzioni 3D">
          <button type="button" className="viz-btn" onClick={() => setPresetCamera('3d')}>3D</button>
          <button type="button" className="viz-btn" onClick={() => setPresetCamera('xy')}>XY</button>
          <button type="button" className="viz-btn" onClick={() => setPresetCamera('xz')}>XZ</button>
          <button type="button" className="viz-btn" onClick={() => setPresetCamera('yz')}>YZ</button>
          <button
            type="button"
            className="viz-btn"
            aria-pressed={wireframe}
            onClick={() => setWireframe((w) => !w)}
          >
            Wireframe
          </button>
          <button
            type="button"
            className="viz-btn"
            aria-pressed={showSection}
            onClick={() => setShowSection((s) => !s)}
          >
            Sezione z=c
          </button>
          {tangentInfo && (
            <button type="button" className="viz-btn" onClick={() => setTangentInfo(null)}>
              Pulisci Tangente
            </button>
          )}
        </div>

        <div className="viz-tool-group" role="group" aria-label="Colorazione superfici 3D">
          {(
            [
              ['height', 'Altezza'],
              ['solid', 'Unico'],
              ['neutral', 'Neutro'],
            ] as const
          ).map(([modeKey, label]) => (
            <button
              key={modeKey}
              type="button"
              className="viz-btn"
              aria-pressed={colorMode === modeKey}
              onClick={() => setColorMode(modeKey)}
            >
              {label}
            </button>
          ))}
          {!webglError && (
            <button type="button" className="viz-btn" onClick={handleSavePng}>
              Salva PNG
            </button>
          )}
        </div>
      </div>

      {showSection && (
        <div className="viz-subbar">
          <label htmlFor="section-z-slider">
            Piano di sezione z = {sectionZ.toFixed(2)} (con curva di livello estratta)
            <input
              id="section-z-slider"
              type="range"
              min={scene.range.z[0]}
              max={scene.range.z[1]}
              step={0.05}
              value={sectionZ}
              onChange={(e) => setSectionZ(Number(e.target.value))}
            />
          </label>
        </div>
      )}

      {webglError ? (
        <div className="viz-error-box" role="alert">
          <strong>Vista 3D non disponibile:</strong> {webglError}
        </div>
      ) : (
        <div className="viz-canvas-host" ref={containerRef} />
      )}

      <div className="viz-hud">
        {probe ? (
          <div>
            <strong>{probe.sourceLabel}:</strong> ({probe.x.toFixed(2)}, {probe.y.toFixed(2)},{' '}
            {probe.z.toFixed(2)})
            {probe.fx !== undefined && probe.fy !== undefined && (
              <span>
                {' '}
                | ∇f = ({probe.fx.toFixed(2)}, {probe.fy.toFixed(2)})
              </span>
            )}
          </div>
        ) : (
          <div className="viz-hud-muted">
            Trascina per ruotare • Rotella per zoom • Tasto destro per spostare
          </div>
        )}
        {tangentInfo && (
          <div className="viz-hud-accent">
            Piano tangente in ({tangentInfo.x.toFixed(2)}, {tangentInfo.y.toFixed(2)}): z ={' '}
            {tangentInfo.z.toFixed(2)} + ({tangentInfo.fx.toFixed(2)})(x - {tangentInfo.x.toFixed(2)}) + (
            {tangentInfo.fy.toFixed(2)})(y - {tangentInfo.y.toFixed(2)})
          </div>
        )}
      </div>
    </div>
  );
};
