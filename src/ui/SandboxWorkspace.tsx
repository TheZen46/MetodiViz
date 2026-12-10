import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Eye, EyeOff, Redo2, Share2, Trash2, Undo2 } from 'lucide-react';
import { parseDsl } from '../engine/dsl/dslParser';
import { serializeSceneToDsl } from '../engine/dsl/dslSerializer';
import { DSL_PRESETS } from '../engine/dsl/presets';
import { encodeSceneToHash } from '../engine/dsl/shareUrl';
import { DslDiagnostic, MeasureDef, SceneObject, SceneSpec, ViewMode } from '../engine/dsl/types';
import { MathLatexInput } from './MathLatexInput';
import { SceneViewport } from './SceneViewport';
import { useSplitWidth } from './useSplitWidth';

interface SandboxWorkspaceProps {
  theme: 'dark' | 'light';
  scene: SceneSpec;
  onSceneChange: (next: SceneSpec) => void;
  onOpenGuide: () => void;
}

interface SavedSceneItem {
  id: string;
  name: string;
  dsl: string;
  view: ViewMode;
}

type MeasureTemplateKey =
  | 'expr'
  | 'hessianDet'
  | 'hessianClass'
  | 'length'
  | 'integral1D'
  | 'contourIntegral'
  | 'residuesSum';

const SAVED_SCENES_KEY = 'metodiviz.savedScenes.v1';
const MAX_HISTORY = 40;

function loadSavedScenes(): SavedSceneItem[] {
  try {
    const raw = localStorage.getItem(SAVED_SCENES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function nextObjectId(prefix: string, objects: SceneObject[]): string {
  const used = new Set(objects.map((o) => o.id));
  let idx = 1;
  while (used.has(`${prefix}_${idx}`)) idx++;
  return `${prefix}_${idx}`;
}

function nextParamName(params: SceneSpec['params']): string {
  const used = new Set(params.map((p) => p.name));
  const candidates = ['a', 'b', 'c', 'k', 'r', 'R'];
  for (const cand of candidates) {
    if (!used.has(cand)) return cand;
  }
  let idx = 1;
  while (used.has(`p_${idx}`)) idx++;
  return `p_${idx}`;
}

function isOnlySliderValueChange(prev: SceneSpec, next: SceneSpec): boolean {
  if (
    prev.view !== next.view ||
    prev.objects !== next.objects ||
    prev.measures !== next.measures ||
    prev.range !== next.range ||
    prev.params.length !== next.params.length
  ) {
    return false;
  }
  return prev.params.some((p, i) => p.value !== next.params[i].value);
}

function buildMeasureFromTemplate(kind: MeasureTemplateKey, scene: SceneSpec): MeasureDef {
  const surfId = scene.objects.find((o) => o.kind === 'surface')?.id ?? 'S';
  const curveId =
    scene.objects.find((o) => o.kind === 'polygonal' || o.kind === 'curve')?.id ?? 'gamma';
  const plotId = scene.objects.find((o) => o.kind === 'plot')?.id ?? 'f';
  const contourId = scene.objects.find((o) => o.kind === 'contour')?.id ?? 'C';

  switch (kind) {
    case 'hessianDet':
      return { label: `det H_${surfId}(0,0)`, expr: `hessianDet(${surfId}, 0, 0)` };
    case 'hessianClass':
      return { label: `Classificazione ${surfId}`, expr: `hessianClass(${surfId}, 0, 0)` };
    case 'length':
      return { label: `Lunghezza ${curveId}`, expr: `length(${curveId})` };
    case 'integral1D':
      return {
        label: `Integrale ${plotId}`,
        expr: `integral1D(${plotId}, ${scene.range.x[0]}, ${scene.range.x[1]})`,
      };
    case 'contourIntegral':
      return { label: `∮_${contourId} f(z)dz`, expr: `contourIntegral(${contourId})` };
    case 'residuesSum':
      return { label: `2πi ∑ Res`, expr: `residuesSum(${contourId})` };
    default:
      return { label: 'Valore espressione', expr: '2 * \\pi' };
  }
}

interface NumFieldProps {
  id: string;
  label: string;
  value: number;
  step?: number;
  min?: number;
  onCommit: (next: number) => void;
}

const NumField: React.FC<NumFieldProps> = ({
  id,
  label,
  value,
  step = 0.1,
  min,
  onCommit,
}) => {
  const [draft, setDraft] = useState(() => String(Number(value.toFixed(3))));

  useEffect(() => {
    setDraft(String(Number(value.toFixed(3))));
  }, [value]);

  return (
    <div className="range-field">
      <label htmlFor={id} className="field-label">
        {label}
      </label>
      <input
        id={id}
        type="number"
        step={step}
        min={min}
        className="text-input"
        value={draft}
        onChange={(e) => {
          const raw = e.target.value;
          setDraft(raw);
          const n = Number(raw);
          if (raw.trim() !== '' && Number.isFinite(n) && (min === undefined || n >= min)) {
            onCommit(n);
          }
        }}
        onBlur={() => {
          const n = Number(draft);
          if (draft.trim() === '' || !Number.isFinite(n) || (min !== undefined && n < min)) {
            setDraft(String(Number(value.toFixed(3))));
          }
        }}
      />
    </div>
  );
};

export const SandboxWorkspace: React.FC<SandboxWorkspaceProps> = ({
  theme,
  scene,
  onSceneChange,
  onOpenGuide,
}) => {
  const [activeTab, setActiveTab] = useState<'cards' | 'dsl'>('cards');
  const [mobilePane, setMobilePane] = useState<'editor' | 'viz'>('editor');
  const [dslText, setDslText] = useState(() => serializeSceneToDsl(scene));
  const [dslErrors, setDslErrors] = useState<DslDiagnostic[]>([]);
  const [selectedPreset, setSelectedPreset] = useState('');
  const [newObjType, setNewObjType] = useState<
    | 'surface'
    | 'parametric'
    | 'plot'
    | 'levelset'
    | 'curve'
    | 'vectorfield'
    | 'complexFn'
    | 'point'
    | 'pole'
    | 'contour'
  >('surface');
  const [measureTpl, setMeasureTpl] = useState<MeasureTemplateKey>('expr');
  const [savedScenes, setSavedScenes] = useState<SavedSceneItem[]>(loadSavedScenes);
  const [saveName, setSaveName] = useState('');
  const [shareStatus, setShareStatus] = useState('');

  const historyRef = useRef<{ past: SceneSpec[]; future: SceneSpec[] }>({ past: [], future: [] });
  const [historyMeta, setHistoryMeta] = useState({ canUndo: false, canRedo: false });
  const sceneRef = useRef(scene);
  sceneRef.current = scene;

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const shareTimerRef = useRef<number | null>(null);
  const { splitWidth, isResizing, onPointerDown, onKeyDown, onDoubleClick } = useSplitWidth();

  useEffect(() => {
    try {
      localStorage.setItem(SAVED_SCENES_KEY, JSON.stringify(savedScenes));
    } catch {
      // Ignore storage quota errors
    }
  }, [savedScenes]);

  useEffect(() => {
    return () => {
      if (shareTimerRef.current) window.clearTimeout(shareTimerRef.current);
    };
  }, []);

  const syncHistoryMeta = () => {
    setHistoryMeta({
      canUndo: historyRef.current.past.length > 0,
      canRedo: historyRef.current.future.length > 0,
    });
  };

  const applySceneFromUi = (next: SceneSpec, recordHistory = true) => {
    if (recordHistory) {
      const prev = sceneRef.current;
      historyRef.current.past = [...historyRef.current.past.slice(-(MAX_HISTORY - 1)), structuredClone(prev)];
      historyRef.current.future = [];
      syncHistoryMeta();
    }
    onSceneChange(next);
    setDslText(serializeSceneToDsl(next));
    setDslErrors([]);
  };

  const handleViewportSceneChange = (next: SceneSpec) => {
    const sliderOnly = isOnlySliderValueChange(sceneRef.current, next);
    applySceneFromUi(next, !sliderOnly);
  };

  const handleUndo = useCallback(() => {
    const h = historyRef.current;
    if (h.past.length === 0) return;
    const target = h.past[h.past.length - 1];
    h.past = h.past.slice(0, -1);
    h.future = [structuredClone(sceneRef.current), ...h.future.slice(0, MAX_HISTORY - 1)];
    syncHistoryMeta();
    onSceneChange(target);
    setDslText(serializeSceneToDsl(target));
    setDslErrors([]);
  }, [onSceneChange]);

  const handleRedo = useCallback(() => {
    const h = historyRef.current;
    if (h.future.length === 0) return;
    const target = h.future[0];
    h.future = h.future.slice(1);
    h.past = [...h.past.slice(-(MAX_HISTORY - 1)), structuredClone(sceneRef.current)];
    syncHistoryMeta();
    onSceneChange(target);
    setDslText(serializeSceneToDsl(target));
    setDslErrors([]);
  }, [onSceneChange]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.tagName === 'MATH-FIELD')
      ) {
        return;
      }
      const key = e.key.toLowerCase();
      if (key === 'z' && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
      } else if (key === 'y' || (key === 'z' && e.shiftKey)) {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleUndo, handleRedo]);

  const handleDslEdit = (text: string) => {
    setDslText(text);
    const res = parseDsl(text);
    setDslErrors(res.errors);
    if (res.errors.length === 0) {
      historyRef.current.past = [
        ...historyRef.current.past.slice(-(MAX_HISTORY - 1)),
        structuredClone(sceneRef.current),
      ];
      historyRef.current.future = [];
      syncHistoryMeta();
      onSceneChange(res.scene);
    }
  };

  const handleViewSwitch = (view: ViewMode) => {
    applySceneFromUi({ ...scene, view });
  };

  const handleAddObject = (kindOverride?: typeof newObjType) => {
    const kind = kindOverride ?? newObjType;
    let obj: SceneObject;
    if (kind === 'surface') {
      const id = nextObjectId('S', scene.objects);
      obj = { kind: 'surface', id, expr: '\\sin(x) \\cdot \\cos(y)', color: '#e5a93c', visible: true };
    } else if (kind === 'parametric') {
      const id = nextObjectId('T', scene.objects);
      obj = {
        kind: 'parametric',
        id,
        xExpr: '(1.4 + 0.5\\cos(v))\\cos(u)',
        yExpr: '(1.4 + 0.5\\cos(v))\\sin(u)',
        zExpr: '0.5\\sin(v)',
        uMin: '0',
        uMax: '2\\pi',
        vMin: '0',
        vMax: '2\\pi',
        color: '#38bdf8',
        visible: true,
      };
    } else if (kind === 'plot') {
      const id = nextObjectId('f', scene.objects);
      obj = { kind: 'plot', id, expr: '\\sin(x) + 0.5\\cos(2x)', color: '#38bdf8', visible: true };
    } else if (kind === 'levelset') {
      const id = nextObjectId('L', scene.objects);
      obj = {
        kind: 'levelset',
        id,
        expr: 'x^2 - y^2',
        levels: [-1, 0, 1],
        color: '#38bdf8',
        visible: true,
      };
    } else if (kind === 'curve') {
      const id = nextObjectId('g', scene.objects);
      obj = {
        kind: 'curve',
        id,
        xExpr: '\\cos(t)',
        yExpr: '\\sin(t)',
        zExpr: scene.view === '3d' ? '0.2 t' : undefined,
        tMin: '0',
        tMax: '2\\pi',
        color: '#f59e0b',
        visible: true,
      };
    } else if (kind === 'vectorfield') {
      const id = nextObjectId('F', scene.objects);
      obj = { kind: 'vectorfield', id, fxExpr: '-y', fyExpr: 'x', color: '#38bdf8', visible: true };
    } else if (kind === 'point') {
      const id = nextObjectId('P', scene.objects);
      obj = {
        kind: 'point',
        id,
        x: 0,
        y: 0,
        z: scene.view === '3d' ? 0 : undefined,
        label: id,
        color: '#e5a93c',
        visible: true,
        draggable: true,
      };
    } else if (kind === 'pole') {
      const id = nextObjectId('z', scene.objects);
      obj = {
        kind: 'pole',
        id,
        re: 0.6,
        im: 0.6,
        label: id,
        color: '#22c55e',
        visible: true,
      };
    } else if (kind === 'contour') {
      const id = nextObjectId('C', scene.objects);
      obj = {
        kind: 'contour',
        id,
        shape: 'circle',
        cx: 0,
        cy: 0,
        rx: 1.5,
        ry: 1.5,
        color: '#f43f5e',
        visible: true,
      };
    } else {
      const id = nextObjectId('f', scene.objects);
      obj = { kind: 'complexFn', id, expr: '\\frac{1}{z^2 + 1}', visible: true, domainColoring: true };
    }
    applySceneFromUi({ ...scene, objects: [...scene.objects, obj] });
  };

  const handleAddParam = () => {
    const name = nextParamName(scene.params);
    applySceneFromUi({
      ...scene,
      params: [...scene.params, { name, value: 1, min: -5, max: 5, step: 0.1 }],
    });
  };

  const handleAddMeasure = () => {
    const nextMeasure = buildMeasureFromTemplate(measureTpl, scene);
    applySceneFromUi({
      ...scene,
      measures: [...scene.measures, nextMeasure],
    });
  };

  const handleSaveCurrentScene = () => {
    const trimmed = saveName.trim();
    if (!trimmed) return;
    const dsl = serializeSceneToDsl(scene);
    const entry: SavedSceneItem = {
      id: `${Date.now()}`,
      name: trimmed,
      dsl,
      view: scene.view,
    };
    setSavedScenes((prev) => [entry, ...prev]);
    setSaveName('');
  };

  const handleShareUrl = async () => {
    const dsl = serializeSceneToDsl(scene);
    const hash = encodeSceneToHash(dsl);
    try {
      window.history.replaceState(null, '', hash);
      const url = `${window.location.origin}${window.location.pathname}${hash}`;
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
        setShareStatus('Link copiato');
      } else {
        setShareStatus('Link in barra URL');
      }
    } catch {
      setShareStatus('Link aggiornato in URL');
    }
    if (shareTimerRef.current) window.clearTimeout(shareTimerRef.current);
    shareTimerRef.current = window.setTimeout(() => setShareStatus(''), 2500);
  };

  const handleExport = () => {
    const content = serializeSceneToDsl(scene);
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `scena-${scene.view}.mmath`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result ?? '');
      setDslText(text);
      const parsed = parseDsl(text);
      setDslErrors(parsed.errors);
      if (parsed.errors.length === 0) applySceneFromUi(parsed.scene);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const updateRangeBound = (axis: 'x' | 'y' | 'z', boundIdx: 0 | 1, val: number) => {
    const curr = scene.range[axis];
    const nextTuple: [number, number] = boundIdx === 0 ? [val, curr[1]] : [curr[0], val];
    if (nextTuple[1] <= nextTuple[0]) return;
    applySceneFromUi({
      ...scene,
      range: {
        ...scene.range,
        [axis]: nextTuple,
      },
    });
  };

  return (
    <div
      className="workspace-body"
      style={{ '--split-left-width': `${splitWidth}px` } as React.CSSProperties}
    >
      <div className="mobile-pane-switch" role="group" aria-label="Pannello attivo su schermo piccolo">
        <button
          type="button"
          className="mobile-pane-btn"
          aria-pressed={mobilePane === 'editor'}
          onClick={() => setMobilePane('editor')}
        >
          Editor e Formule
        </button>
        <button
          type="button"
          className="mobile-pane-btn"
          aria-pressed={mobilePane === 'viz'}
          onClick={() => setMobilePane('viz')}
        >
          Grafico ({scene.view.toUpperCase()})
        </button>
      </div>

      <section
        className={`split-left ${mobilePane === 'viz' ? 'mobile-hidden' : ''}`}
        aria-label="Configurazione scena matematica"
      >
        <div className="sandbox-tabs" role="tablist" aria-label="Modalità di modifica scena">
          <button
            type="button"
            role="tab"
            id="tab-cards"
            aria-selected={activeTab === 'cards'}
            className="sandbox-tab"
            onClick={() => {
              setDslText(serializeSceneToDsl(scene));
              setActiveTab('cards');
            }}
          >
            Schede Visive (LaTeX)
          </button>
          <button
            type="button"
            role="tab"
            id="tab-dsl"
            aria-selected={activeTab === 'dsl'}
            className="sandbox-tab"
            onClick={() => {
              setDslText(serializeSceneToDsl(scene));
              setActiveTab('dsl');
            }}
          >
            Codice MathScene DSL
          </button>
          <div className="sandbox-history-actions">
            <button
              type="button"
              className="icon-btn"
              disabled={!historyMeta.canUndo}
              onClick={handleUndo}
              aria-label="Annulla ultima modifica"
              title="Annulla (Ctrl+Z)"
            >
              <Undo2 size={15} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="icon-btn"
              disabled={!historyMeta.canRedo}
              onClick={handleRedo}
              aria-label="Ripeti modifica annullata"
              title="Ripeti (Ctrl+Y)"
            >
              <Redo2 size={15} aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="split-left-scroll">
          <div className="object-card">
            <div className="object-card-head">
              <strong>Vista e preset</strong>
              <button type="button" className="ghost-btn" onClick={onOpenGuide}>
                Guida DSL
              </button>
            </div>

            <div className="inline-row" role="group" aria-label="Tipo di visualizzatore" style={{ flexWrap: 'wrap' }}>
              {(['3d', '2d', 'complex'] as const).map((v) => (
                <button
                  key={v}
                  type="button"
                  className="viz-btn"
                  aria-pressed={scene.view === v}
                  onClick={() => handleViewSwitch(v)}
                >
                  {v === '3d' ? 'Vista 3D' : v === '2d' ? 'Vista 2D' : 'Piano Complesso'}
                </button>
              ))}
            </div>

            <div>
              <label htmlFor="preset-select" className="field-label">
                Carica un esempio pronto
              </label>
              <select
                id="preset-select"
                className="select-input"
                value={selectedPreset}
                onChange={(e) => {
                  const val = e.target.value;
                  setSelectedPreset(val);
                  const preset = DSL_PRESETS.find((p) => p.id === val);
                  if (preset) {
                    const res = parseDsl(preset.dsl);
                    applySceneFromUi(res.scene);
                    setDslText(preset.dsl);
                    setDslErrors(res.errors);
                  }
                }}
              >
                <option value="" disabled>
                  Seleziona un preset...
                </option>
                {DSL_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title} ({p.view.toUpperCase()})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {activeTab === 'cards' ? (
            <div role="tabpanel" aria-labelledby="tab-cards">
              <div className="object-card">
                <div className="object-card-head">
                  <strong>Intervallo assi</strong>
                </div>
                <div className="range-grid">
                  <NumField
                    id="range-xmin"
                    label="x min"
                    value={scene.range.x[0]}
                    step={0.5}
                    onCommit={(v) => updateRangeBound('x', 0, v)}
                  />
                  <NumField
                    id="range-xmax"
                    label="x max"
                    value={scene.range.x[1]}
                    step={0.5}
                    onCommit={(v) => updateRangeBound('x', 1, v)}
                  />
                  <NumField
                    id="range-ymin"
                    label="y min"
                    value={scene.range.y[0]}
                    step={0.5}
                    onCommit={(v) => updateRangeBound('y', 0, v)}
                  />
                  <NumField
                    id="range-ymax"
                    label="y max"
                    value={scene.range.y[1]}
                    step={0.5}
                    onCommit={(v) => updateRangeBound('y', 1, v)}
                  />
                  {scene.view === '3d' && (
                    <>
                      <NumField
                        id="range-zmin"
                        label="z min"
                        value={scene.range.z[0]}
                        step={0.5}
                        onCommit={(v) => updateRangeBound('z', 0, v)}
                      />
                      <NumField
                        id="range-zmax"
                        label="z max"
                        value={scene.range.z[1]}
                        step={0.5}
                        onCommit={(v) => updateRangeBound('z', 1, v)}
                      />
                    </>
                  )}
                </div>
              </div>

              <div className="object-card">
                <div className="object-card-head">
                  <strong>Nuovo elemento</strong>
                  <button type="button" className="ghost-btn" onClick={handleAddParam}>
                    + Slider
                  </button>
                </div>

                <label htmlFor="new-obj-select" className="field-label">
                  Tipo di oggetto matematico
                </label>
                <div className="inline-row">
                  <select
                    id="new-obj-select"
                    className="select-input"
                    style={{ flex: 1 }}
                    value={newObjType}
                    onChange={(e) => setNewObjType(e.target.value as typeof newObjType)}
                  >
                    <option value="surface">Superficie 3D z = f(x, y)</option>
                    <option value="parametric">Superficie parametrica 3D (u, v)</option>
                    <option value="plot">Funzione 2D y = f(x)</option>
                    <option value="levelset">Curve di livello 2D f(x, y) = c</option>
                    <option value="curve">Curva parametrica (x(t), y(t), z(t))</option>
                    <option value="vectorfield">Campo vettoriale (F1, F2)</option>
                    <option value="point">Punto marcato (x, y[, z])</option>
                    <option value="complexFn">Funzione complessa f(z)</option>
                    <option value="pole">Polo complesso z_k</option>
                    <option value="contour">Contorno chiuso C</option>
                  </select>
                  <button type="button" className="primary-btn" onClick={() => handleAddObject()}>
                    Aggiungi
                  </button>
                </div>
              </div>

              {scene.params.length > 0 && (
                <div className="object-card">
                  <div className="object-card-head">
                    <strong>Parametri (Slider)</strong>
                  </div>
                  {scene.params.map((prm, pIdx) => (
                    <div className="param-edit-row" key={prm.name}>
                      <div className="object-card-head">
                        <code>{prm.label ?? prm.name}</code>
                        <button
                          type="button"
                          className="icon-btn"
                          aria-label={`Elimina parametro ${prm.name}`}
                          onClick={() =>
                            applySceneFromUi({
                              ...scene,
                              params: scene.params.filter((_, i) => i !== pIdx),
                            })
                          }
                        >
                          <Trash2 size={14} aria-hidden="true" />
                        </button>
                      </div>
                      <div className="range-grid">
                        <NumField
                          id={`param-min-${prm.name}`}
                          label="min"
                          value={prm.min}
                          step={0.1}
                          onCommit={(min) => {
                            if (min >= prm.max) return;
                            applySceneFromUi({
                              ...scene,
                              params: scene.params.map((p, i) =>
                                i === pIdx
                                  ? { ...p, min, value: Math.max(min, p.value) }
                                  : p
                              ),
                            });
                          }}
                        />
                        <NumField
                          id={`param-max-${prm.name}`}
                          label="max"
                          value={prm.max}
                          step={0.1}
                          onCommit={(max) => {
                            if (max <= prm.min) return;
                            applySceneFromUi({
                              ...scene,
                              params: scene.params.map((p, i) =>
                                i === pIdx
                                  ? { ...p, max, value: Math.min(max, p.value) }
                                  : p
                              ),
                            });
                          }}
                        />
                        <NumField
                          id={`param-step-${prm.name}`}
                          label="step"
                          value={prm.step}
                          min={0.01}
                          step={0.05}
                          onCommit={(step) => {
                            if (step <= 0) return;
                            applySceneFromUi({
                              ...scene,
                              params: scene.params.map((p, i) =>
                                i === pIdx ? { ...p, step } : p
                              ),
                            });
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {scene.objects.length === 0 ? (
                <div className="empty-state-box">
                  <h3>Scena vuota</h3>
                  <p>
                    Non ci sono ancora oggetti grafici in questa scena. Aggiungi una formula
                    oppure carica uno dei preset pronti.
                  </p>
                  <div className="inline-row" style={{ flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="primary-btn"
                      onClick={() => handleAddObject('surface')}
                    >
                      Aggiungi superficie 3D
                    </button>
                    <button
                      type="button"
                      className="ghost-btn"
                      onClick={() => {
                        const preset = DSL_PRESETS[0];
                        const res = parseDsl(preset.dsl);
                        applySceneFromUi(res.scene);
                        setDslText(preset.dsl);
                        setDslErrors(res.errors);
                      }}
                    >
                      Carica primo preset
                    </button>
                  </div>
                </div>
              ) : (
                scene.objects.map((obj, idx) => (
                  <div className="object-card" key={`${obj.id}-${idx}`}>
                    <div className="object-card-head">
                      <strong>
                        {obj.kind.toUpperCase()} · {obj.id}
                      </strong>
                      <div className="inline-row">
                        {'color' in obj && (
                          <input
                            type="color"
                            aria-label={`Colore ${obj.id}`}
                            className="color-swatch-input"
                            value={/^#[0-9a-fA-F]{6}$/.test(obj.color) ? obj.color : '#38bdf8'}
                            onChange={(e) => {
                              const nextColor = e.target.value;
                              applySceneFromUi({
                                ...scene,
                                objects: scene.objects.map((o, i) =>
                                  i === idx && 'color' in o ? { ...o, color: nextColor } : o
                                ),
                              });
                            }}
                          />
                        )}
                        <button
                          type="button"
                          className="icon-btn"
                          aria-label={obj.visible ? `Nascondi ${obj.id}` : `Mostra ${obj.id}`}
                          aria-pressed={obj.visible}
                          onClick={() =>
                            applySceneFromUi({
                              ...scene,
                              objects: scene.objects.map((o, i) =>
                                i === idx ? { ...o, visible: !o.visible } : o
                              ),
                            })
                          }
                        >
                          {obj.visible ? (
                            <Eye size={15} aria-hidden="true" />
                          ) : (
                            <EyeOff size={15} aria-hidden="true" />
                          )}
                        </button>
                        <button
                          type="button"
                          className="icon-btn"
                          aria-label={`Elimina ${obj.id}`}
                          onClick={() =>
                            applySceneFromUi({
                              ...scene,
                              objects: scene.objects.filter((_, i) => i !== idx),
                            })
                          }
                        >
                          <Trash2 size={15} aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    {obj.kind === 'surface' && (
                      <MathLatexInput
                        label="z = f(x, y)"
                        value={obj.expr}
                        onChange={(expr) =>
                          applySceneFromUi({
                            ...scene,
                            objects: scene.objects.map((o, i) => (i === idx ? { ...obj, expr } : o)),
                          })
                        }
                      />
                    )}

                    {obj.kind === 'parametric' && (
                      <>
                        <MathLatexInput
                          label="x(u, v)"
                          value={obj.xExpr}
                          onChange={(xExpr) =>
                            applySceneFromUi({
                              ...scene,
                              objects: scene.objects.map((o, i) => (i === idx ? { ...obj, xExpr } : o)),
                            })
                          }
                        />
                        <MathLatexInput
                          label="y(u, v)"
                          value={obj.yExpr}
                          onChange={(yExpr) =>
                            applySceneFromUi({
                              ...scene,
                              objects: scene.objects.map((o, i) => (i === idx ? { ...obj, yExpr } : o)),
                            })
                          }
                        />
                        <MathLatexInput
                          label="z(u, v)"
                          value={obj.zExpr}
                          onChange={(zExpr) =>
                            applySceneFromUi({
                              ...scene,
                              objects: scene.objects.map((o, i) => (i === idx ? { ...obj, zExpr } : o)),
                            })
                          }
                        />
                      </>
                    )}

                    {obj.kind === 'plot' && (
                      <MathLatexInput
                        label="y = f(x)"
                        value={obj.expr}
                        onChange={(expr) =>
                          applySceneFromUi({
                            ...scene,
                            objects: scene.objects.map((o, i) => (i === idx ? { ...obj, expr } : o)),
                          })
                        }
                      />
                    )}

                    {obj.kind === 'levelset' && (
                      <>
                        <MathLatexInput
                          label="f(x, y)"
                          value={obj.expr}
                          onChange={(expr) =>
                            applySceneFromUi({
                              ...scene,
                              objects: scene.objects.map((o, i) => (i === idx ? { ...obj, expr } : o)),
                            })
                          }
                        />
                        <div>
                          <label htmlFor={`levels-${idx}`} className="field-label">
                            Livelli c (separati da virgola)
                          </label>
                          <input
                            key={`${idx}-${obj.levels.join(',')}`}
                            id={`levels-${idx}`}
                            type="text"
                            className="text-input"
                            defaultValue={obj.levels.join(', ')}
                            onBlur={(e) => {
                              const parsed = e.target.value
                                .split(',')
                                .map((s) => Number(s.trim()))
                                .filter((n) => Number.isFinite(n));
                              if (parsed.length > 0) {
                                applySceneFromUi({
                                  ...scene,
                                  objects: scene.objects.map((o, i) =>
                                    i === idx ? { ...obj, levels: parsed } : o
                                  ),
                                });
                              }
                            }}
                          />
                        </div>
                      </>
                    )}

                    {obj.kind === 'curve' && (
                      <>
                        <MathLatexInput
                          label="x(t)"
                          value={obj.xExpr}
                          onChange={(xExpr) =>
                            applySceneFromUi({
                              ...scene,
                              objects: scene.objects.map((o, i) => (i === idx ? { ...obj, xExpr } : o)),
                            })
                          }
                        />
                        <MathLatexInput
                          label="y(t)"
                          value={obj.yExpr}
                          onChange={(yExpr) =>
                            applySceneFromUi({
                              ...scene,
                              objects: scene.objects.map((o, i) => (i === idx ? { ...obj, yExpr } : o)),
                            })
                          }
                        />
                        {obj.zExpr !== undefined && (
                          <MathLatexInput
                            label="z(t)"
                            value={obj.zExpr}
                            onChange={(zExpr) =>
                              applySceneFromUi({
                                ...scene,
                                objects: scene.objects.map((o, i) => (i === idx ? { ...obj, zExpr } : o)),
                              })
                            }
                          />
                        )}
                      </>
                    )}

                    {obj.kind === 'vectorfield' && (
                      <>
                        <MathLatexInput
                          label="F1(x, y)"
                          value={obj.fxExpr}
                          onChange={(fxExpr) =>
                            applySceneFromUi({
                              ...scene,
                              objects: scene.objects.map((o, i) => (i === idx ? { ...obj, fxExpr } : o)),
                            })
                          }
                        />
                        <MathLatexInput
                          label="F2(x, y)"
                          value={obj.fyExpr}
                          onChange={(fyExpr) =>
                            applySceneFromUi({
                              ...scene,
                              objects: scene.objects.map((o, i) => (i === idx ? { ...obj, fyExpr } : o)),
                            })
                          }
                        />
                      </>
                    )}

                    {obj.kind === 'complexFn' && (
                      <MathLatexInput
                        label="f(z)"
                        value={obj.expr}
                        onChange={(expr) =>
                          applySceneFromUi({
                            ...scene,
                            objects: scene.objects.map((o, i) => (i === idx ? { ...obj, expr } : o)),
                          })
                        }
                      />
                    )}

                    {obj.kind === 'point' && (
                      <div className="range-grid">
                        <NumField
                          id={`pt-x-${idx}`}
                          label="x"
                          value={obj.x}
                          onCommit={(x) =>
                            applySceneFromUi({
                              ...scene,
                              objects: scene.objects.map((o, i) => (i === idx ? { ...obj, x } : o)),
                            })
                          }
                        />
                        <NumField
                          id={`pt-y-${idx}`}
                          label="y"
                          value={obj.y}
                          onCommit={(y) =>
                            applySceneFromUi({
                              ...scene,
                              objects: scene.objects.map((o, i) => (i === idx ? { ...obj, y } : o)),
                            })
                          }
                        />
                        {obj.z !== undefined && (
                          <NumField
                            id={`pt-z-${idx}`}
                            label="z"
                            value={obj.z}
                            onCommit={(z) =>
                              applySceneFromUi({
                                ...scene,
                                objects: scene.objects.map((o, i) => (i === idx ? { ...obj, z } : o)),
                              })
                            }
                          />
                        )}
                      </div>
                    )}

                    {obj.kind === 'pole' && (
                      <div className="range-grid">
                        <NumField
                          id={`pole-re-${idx}`}
                          label="Re"
                          value={obj.re}
                          onCommit={(re) =>
                            applySceneFromUi({
                              ...scene,
                              objects: scene.objects.map((o, i) => (i === idx ? { ...obj, re } : o)),
                            })
                          }
                        />
                        <NumField
                          id={`pole-im-${idx}`}
                          label="Im"
                          value={obj.im}
                          onCommit={(im) =>
                            applySceneFromUi({
                              ...scene,
                              objects: scene.objects.map((o, i) => (i === idx ? { ...obj, im } : o)),
                            })
                          }
                        />
                      </div>
                    )}

                    {obj.kind === 'contour' && (
                      <div className="range-grid">
                        <NumField
                          id={`ctr-cx-${idx}`}
                          label="cx"
                          value={obj.cx}
                          onCommit={(cx) =>
                            applySceneFromUi({
                              ...scene,
                              objects: scene.objects.map((o, i) => (i === idx ? { ...obj, cx } : o)),
                            })
                          }
                        />
                        <NumField
                          id={`ctr-cy-${idx}`}
                          label="cy"
                          value={obj.cy}
                          onCommit={(cy) =>
                            applySceneFromUi({
                              ...scene,
                              objects: scene.objects.map((o, i) => (i === idx ? { ...obj, cy } : o)),
                            })
                          }
                        />
                        <NumField
                          id={`ctr-rx-${idx}`}
                          label="rx"
                          value={obj.rx}
                          min={0.05}
                          onCommit={(rx) =>
                            applySceneFromUi({
                              ...scene,
                              objects: scene.objects.map((o, i) => (i === idx ? { ...obj, rx } : o)),
                            })
                          }
                        />
                        <NumField
                          id={`ctr-ry-${idx}`}
                          label="ry"
                          value={obj.ry}
                          min={0.05}
                          onCommit={(ry) =>
                            applySceneFromUi({
                              ...scene,
                              objects: scene.objects.map((o, i) => (i === idx ? { ...obj, ry } : o)),
                            })
                          }
                        />
                      </div>
                    )}
                  </div>
                ))
              )}

              <div className="object-card">
                <div className="object-card-head">
                  <strong>Misure live ({scene.measures.length})</strong>
                </div>
                <label htmlFor="measure-template-select" className="field-label">
                  Aggiungi una misura calcolata in tempo reale
                </label>
                <div className="inline-row">
                  <select
                    id="measure-template-select"
                    className="select-input"
                    style={{ flex: 1 }}
                    value={measureTpl}
                    onChange={(e) => setMeasureTpl(e.target.value as MeasureTemplateKey)}
                  >
                    <option value="expr">Espressione LaTeX libera</option>
                    <option value="hessianDet">Determinante Hessiana in (0,0)</option>
                    <option value="hessianClass">Classificazione Hessiana in (0,0)</option>
                    <option value="length">Lunghezza curva / poligonale</option>
                    <option value="integral1D">Integrale definito 1D</option>
                    <option value="contourIntegral">Integrale di contorno complessa</option>
                    <option value="residuesSum">2πi · Somma dei residui</option>
                  </select>
                  <button type="button" className="ghost-btn" onClick={handleAddMeasure}>
                    + Misura
                  </button>
                </div>

                {scene.measures.map((m, mIdx) => (
                  <div className="param-edit-row" key={`measure-${mIdx}`}>
                    <div className="inline-row">
                      <input
                        type="text"
                        aria-label={`Etichetta misura ${mIdx + 1}`}
                        className="text-input"
                        value={m.label}
                        onChange={(e) => {
                          const label = e.target.value;
                          applySceneFromUi({
                            ...scene,
                            measures: scene.measures.map((item, i) =>
                              i === mIdx ? { ...item, label } : item
                            ),
                          });
                        }}
                      />
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label={`Elimina misura ${m.label}`}
                        onClick={() =>
                          applySceneFromUi({
                            ...scene,
                            measures: scene.measures.filter((_, i) => i !== mIdx),
                          })
                        }
                      >
                        <Trash2 size={14} aria-hidden="true" />
                      </button>
                    </div>
                    <MathLatexInput
                      label={`Espressione (${m.label || 'misura'})`}
                      value={m.expr}
                      onChange={(expr) =>
                        applySceneFromUi({
                          ...scene,
                          measures: scene.measures.map((item, i) =>
                            i === mIdx ? { ...item, expr } : item
                          ),
                        })
                      }
                    />
                  </div>
                ))}
              </div>

              <div className="object-card">
                <div className="object-card-head">
                  <strong>Le mie scene salvate ({savedScenes.length})</strong>
                </div>
                <label htmlFor="save-scene-name" className="field-label">
                  Salva scena nel browser
                </label>
                <div className="inline-row">
                  <input
                    id="save-scene-name"
                    type="text"
                    className="text-input"
                    placeholder="Nome scena (es. Sella Lagrange)..."
                    value={saveName}
                    onChange={(e) => setSaveName(e.target.value)}
                  />
                  <button
                    type="button"
                    className="primary-btn"
                    disabled={!saveName.trim()}
                    onClick={handleSaveCurrentScene}
                  >
                    Salva
                  </button>
                </div>
                {savedScenes.length === 0 ? (
                  <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                    Nessuna scena salvata in locale. Inserisci un nome e premi Salva.
                  </p>
                ) : (
                  <ul className="saved-scenes-list">
                    {savedScenes.map((item) => (
                      <li className="saved-scene-row" key={item.id}>
                        <span className="saved-scene-name">
                          {item.name} ({item.view.toUpperCase()})
                        </span>
                        <div className="inline-row">
                          <button
                            type="button"
                            className="viz-btn"
                            onClick={() => {
                              const parsed = parseDsl(item.dsl);
                              applySceneFromUi(parsed.scene);
                              setDslText(item.dsl);
                              setDslErrors(parsed.errors);
                            }}
                          >
                            Carica
                          </button>
                          <button
                            type="button"
                            className="icon-btn"
                            aria-label={`Elimina scena ${item.name}`}
                            onClick={() =>
                              setSavedScenes((prev) => prev.filter((s) => s.id !== item.id))
                            }
                          >
                            <Trash2 size={14} aria-hidden="true" />
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          ) : (
            <div role="tabpanel" aria-labelledby="tab-dsl">
              <label htmlFor="dsl-editor" className="dsl-label">
                Sorgente MathScene DSL (modifica diretta con aggiornamento live)
              </label>
              <textarea
                id="dsl-editor"
                className="dsl-textarea"
                value={dslText}
                onChange={(e) => handleDslEdit(e.target.value)}
                spellCheck={false}
              />
              {dslErrors.length > 0 && (
                <div className="diag-box" role="alert">
                  <strong>Errori nel codice DSL:</strong>
                  <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
                    {dslErrors.map((err, i) => (
                      <li key={i}>
                        Riga {err.line}: {err.message}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="step-nav-footer" style={{ flexWrap: 'wrap' }}>
          <div className="inline-row" style={{ flexWrap: 'wrap' }}>
            <button type="button" className="ghost-btn" onClick={handleExport}>
              Esporta .mmath
            </button>
            <button
              type="button"
              className="ghost-btn"
              onClick={() => fileInputRef.current?.click()}
            >
              Importa .mmath
            </button>
            <button type="button" className="ghost-btn" onClick={handleShareUrl}>
              <Share2 size={14} aria-hidden="true" />
              Condividi link
            </button>
          </div>
          {shareStatus && (
            <span className="share-feedback" role="status" aria-live="polite">
              {shareStatus}
            </span>
          )}
          <input
            ref={fileInputRef}
            type="file"
            accept=".mmath,.txt"
            hidden
            aria-label="Seleziona file .mmath da importare"
            onChange={handleImport}
          />
        </div>
      </section>

      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Ridimensiona pannelli"
        aria-valuemin={300}
        aria-valuemax={640}
        aria-valuenow={splitWidth}
        tabIndex={0}
        className={`split-resizer ${isResizing ? 'resizing' : ''}`}
        onPointerDown={onPointerDown}
        onKeyDown={onKeyDown}
        onDoubleClick={onDoubleClick}
        title="Trascina per ridimensionare (doppio clic per ripristinare)"
      />

      <div className={`split-right ${mobilePane === 'editor' ? 'mobile-hidden' : ''}`}>
        <SceneViewport
          scene={scene}
          theme={theme}
          onSceneChange={handleViewportSceneChange}
          allowAddObjects
        />
      </div>
    </div>
  );
};
