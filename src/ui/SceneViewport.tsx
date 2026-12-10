import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Maximize2, Minimize2, Pause, Play } from 'lucide-react';
import { evaluateSceneMeasures } from '../engine/dsl/runtime';
import { SceneSpec } from '../engine/dsl/types';
import { View2D } from '../visualizers/View2D';
import { View3D } from '../visualizers/View3D';
import { ViewComplex } from '../visualizers/ViewComplex';

interface SceneViewportProps {
  scene: SceneSpec;
  theme: 'dark' | 'light';
  onSceneChange: (next: SceneSpec) => void;
  allowAddObjects?: boolean;
  onResetScene?: () => void;
}

export const SceneViewport: React.FC<SceneViewportProps> = ({
  scene,
  theme,
  onSceneChange,
  allowAddObjects = true,
  onResetScene,
}) => {
  const measures = useMemo(() => evaluateSceneMeasures(scene), [scene]);
  const [playingParam, setPlayingParam] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const dirRef = useRef<Record<string, 1 | -1>>({});
  const sceneRef = useRef(scene);
  sceneRef.current = scene;
  const onSceneChangeRef = useRef(onSceneChange);
  onSceneChangeRef.current = onSceneChange;

  useEffect(() => {
    if (playingParam && !scene.params.some((p) => p.name === playingParam)) {
      setPlayingParam(null);
    }
  }, [scene.params, playingParam]);

  useEffect(() => {
    setPlayingParam(null);
  }, [scene.view]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditable =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.tagName === 'MATH-FIELD' ||
          target.getAttribute('role') === 'separator');

      if (e.key === 'Escape' && isFullscreen) {
        setIsFullscreen(false);
        return;
      }
      if (isEditable) return;

      if ((e.key === 'f' || e.key === 'F') && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        setIsFullscreen((v) => !v);
      } else if (
        e.key === ' ' &&
        !e.repeat &&
        target?.tagName !== 'BUTTON' &&
        target?.tagName !== 'A' &&
        sceneRef.current.params.length > 0
      ) {
        e.preventDefault();
        const firstName = sceneRef.current.params[0].name;
        setPlayingParam((curr) => (curr === firstName ? null : firstName));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isFullscreen]);

  useEffect(() => {
    if (!playingParam) return;
    const id = window.setInterval(() => {
      const curr = sceneRef.current;
      const param = curr.params.find((p) => p.name === playingParam);
      if (!param || param.max <= param.min) {
        setPlayingParam(null);
        return;
      }
      const step = param.step > 0 ? param.step : (param.max - param.min) / 80;
      let dir = dirRef.current[playingParam] ?? 1;
      let nextVal = param.value + dir * step;
      if (nextVal >= param.max) {
        nextVal = param.max;
        dir = -1;
      } else if (nextVal <= param.min) {
        nextVal = param.min;
        dir = 1;
      }
      dirRef.current[playingParam] = dir;
      nextVal = Number(nextVal.toFixed(6));
      onSceneChangeRef.current({
        ...curr,
        params: curr.params.map((p) => (p.name === playingParam ? { ...p, value: nextVal } : p)),
      });
    }, 55);
    return () => window.clearInterval(id);
  }, [playingParam]);

  const handleParamChange = (name: string, val: number) => {
    if (playingParam === name) setPlayingParam(null);
    onSceneChange({
      ...scene,
      params: scene.params.map((p) => (p.name === name ? { ...p, value: val } : p)),
    });
  };

  const handleUpdatePoint = (id: string, x: number, y: number) => {
    onSceneChange({
      ...scene,
      objects: scene.objects.map((o) => (o.kind === 'point' && o.id === id ? { ...o, x, y } : o)),
    });
  };

  const handleAddPoint = (x: number, y: number, z?: number) => {
    const idx = scene.objects.filter((o) => o.kind === 'point').length + 1;
    onSceneChange({
      ...scene,
      objects: [
        ...scene.objects,
        {
          kind: 'point',
          id: `P_${idx}`,
          x: Number(x.toFixed(2)),
          y: Number(y.toFixed(2)),
          z: z !== undefined ? Number(z.toFixed(2)) : undefined,
          label: `P${idx}`,
          color: '#e5a93c',
          visible: true,
          draggable: true,
        },
      ],
    });
  };

  const handleUpdatePole = (id: string, re: number, im: number) => {
    onSceneChange({
      ...scene,
      objects: scene.objects.map((o) => (o.kind === 'pole' && o.id === id ? { ...o, re, im } : o)),
    });
  };

  const handleUpdateContour = (id: string, cx: number, cy: number, rx: number, ry: number) => {
    onSceneChange({
      ...scene,
      objects: scene.objects.map((o) =>
        o.kind === 'contour' && o.id === id ? { ...o, cx, cy, rx, ry } : o
      ),
    });
  };

  const handleAddPole = (re: number, im: number) => {
    const idx = scene.objects.filter((o) => o.kind === 'pole').length + 1;
    const poleId = `z_${idx}`;
    const nextObjects = scene.objects.map((o) => {
      if (o.kind === 'complexFn') {
        return { ...o, expr: `${o.expr} + \\frac{1}{z - ${poleId}}` };
      }
      return o;
    });
    nextObjects.push({
      kind: 'pole',
      id: poleId,
      re: Number(re.toFixed(2)),
      im: Number(im.toFixed(2)),
      label: `z${idx}`,
      color: '#22c55e',
      visible: true,
    });
    onSceneChange({ ...scene, objects: nextObjects });
  };

  return (
    <div className={`viewport-shell ${isFullscreen ? 'is-fullscreen' : ''}`}>
      <div className="viz-stage">
        {scene.view === '3d' && (
          <View3D
            scene={scene}
            theme={theme}
            onAddPoint={allowAddObjects ? (x, y, z) => handleAddPoint(x, y, z) : undefined}
          />
        )}
        {scene.view === '2d' && (
          <View2D
            scene={scene}
            theme={theme}
            onUpdatePoint={handleUpdatePoint}
            onAddPoint={allowAddObjects ? (x, y) => handleAddPoint(x, y) : undefined}
          />
        )}
        {scene.view === 'complex' && (
          <ViewComplex
            scene={scene}
            theme={theme}
            onUpdatePole={handleUpdatePole}
            onUpdateContour={handleUpdateContour}
            onAddPole={allowAddObjects ? handleAddPole : undefined}
          />
        )}
      </div>

      <div className="bottom-controls-dock">
        {scene.params.length > 0 && (
          <div className="sliders-row">
            {scene.params.map((p) => {
              const sliderId = `param-slider-${p.name}`;
              const isPlaying = playingParam === p.name;
              return (
                <div className="slider-chip" key={p.name}>
                  <div className="slider-chip-head">
                    <label htmlFor={sliderId}>{p.label ?? p.name}</label>
                    <div className="inline-row">
                      <span className="slider-value">
                        {Number.isInteger(p.step) ? p.value : p.value.toFixed(2)}
                      </span>
                      <button
                        type="button"
                        className="slider-play-btn"
                        aria-pressed={isPlaying}
                        aria-label={
                          isPlaying
                            ? `Ferma animazione ${p.label ?? p.name}`
                            : `Anima ${p.label ?? p.name}`
                        }
                        title={isPlaying ? 'Pausa animazione' : 'Anima parametro'}
                        onClick={() => setPlayingParam((curr) => (curr === p.name ? null : p.name))}
                      >
                        {isPlaying ? (
                          <Pause size={12} aria-hidden="true" />
                        ) : (
                          <Play size={12} aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  </div>
                  <input
                    id={sliderId}
                    type="range"
                    min={p.min}
                    max={p.max}
                    step={p.step}
                    value={p.value}
                    onChange={(e) => handleParamChange(p.name, Number(e.target.value))}
                  />
                </div>
              );
            })}
          </div>
        )}

        {measures.length > 0 && (
          <div className="measures-row" aria-label="Misure calcolate in tempo reale">
            {measures.map((m) => (
              <div className="measure-pill" key={m.label}>
                <span>{m.label}:</span>
                <strong>{m.value}</strong>
              </div>
            ))}
          </div>
        )}

        <div className="inline-row" style={{ marginLeft: 'auto' }}>
          {onResetScene && (
            <button
              type="button"
              className="viz-btn"
              onClick={() => {
                setPlayingParam(null);
                onResetScene();
              }}
              title="Ripristina i parametri e i punti iniziali del passaggio"
            >
              Ripristina
            </button>
          )}
          <button
            type="button"
            className="viz-btn"
            aria-pressed={isFullscreen}
            onClick={() => setIsFullscreen((f) => !f)}
            title={isFullscreen ? 'Esci da schermo intero (F / Esc)' : 'Schermo intero (F)'}
          >
            {isFullscreen ? (
              <Minimize2 size={14} aria-hidden="true" />
            ) : (
              <Maximize2 size={14} aria-hidden="true" />
            )}
            <span style={{ marginLeft: 5 }}>{isFullscreen ? 'Riduci' : 'Schermo intero'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
