import React, { useEffect, useMemo, useRef, useState } from 'react';
import { PanelLeftClose, PanelLeftOpen, X } from 'lucide-react';
import { SceneSpec } from '../engine/dsl/types';
import { ALL_PROOFS } from '../proofs/catalog';
import { EXAM_LABS } from '../proofs/labs';
import { ProofDefinition } from '../proofs/types';
import { KatexBlock } from './KatexBlock';
import { SceneViewport } from './SceneViewport';
import { useSplitWidth } from './useSplitWidth';

interface ProofStudioProps {
  theme: 'dark' | 'light';
  onOpenInSandbox: (scene: SceneSpec) => void;
}

const STUDIED_KEY = 'metodiviz.studied.v1';
const LAST_PROOF_KEY = 'metodiviz.lastProof.v1';

const BLOCK_TITLES: Record<1 | 2 | 3 | 4, string> = {
  1: 'Blocco 1: Calcolo Differenziale ℝⁿ',
  2: 'Blocco 2: Curve, Superfici e Integrali',
  3: 'Blocco 3: Serie di Fourier',
  4: 'Blocco 4: Analisi Complessa',
};

function loadStudiedIds(): string[] {
  try {
    const raw = localStorage.getItem(STUDIED_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function loadInitialProof(): ProofDefinition {
  const fallback = ALL_PROOFS.find((p) => p.status === 'ready') ?? ALL_PROOFS[0];
  try {
    const id = localStorage.getItem(LAST_PROOF_KEY);
    if (!id) return fallback;
    const found =
      ALL_PROOFS.find((p) => p.id === id) ?? EXAM_LABS.find((l) => l.id === id);
    return found ?? fallback;
  } catch {
    return fallback;
  }
}

export const ProofStudio: React.FC<ProofStudioProps> = ({ theme, onOpenInSandbox }) => {
  const [selectedProof, setSelectedProof] = useState<ProofDefinition>(loadInitialProof);
  const [stepIdx, setStepIdx] = useState(0);
  const [oralMode, setOralMode] = useState(false);
  const [revealedUpTo, setRevealedUpTo] = useState(0);
  const [liveScene, setLiveScene] = useState<SceneSpec>(() =>
    structuredClone(selectedProof.steps[0].scene)
  );
  const [indexOpen, setIndexOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1160 : true
  );
  const [mobilePane, setMobilePane] = useState<'proof' | 'viz'>('proof');

  const [studiedIds, setStudiedIds] = useState<string[]>(loadStudiedIds);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'Pinamonti' | 'Benini' | 'todo'>('all');

  const indexTriggerRef = useRef<HTMLButtonElement | null>(null);
  const stepRefs = useRef<Array<HTMLElement | null>>([]);
  const didMountStepScroll = useRef(false);
  const { splitWidth, isResizing, onPointerDown, onKeyDown, onDoubleClick } = useSplitWidth();

  useEffect(() => {
    try {
      localStorage.setItem(STUDIED_KEY, JSON.stringify(studiedIds));
    } catch {
      // Ignore storage quota errors
    }
  }, [studiedIds]);

  useEffect(() => {
    try {
      localStorage.setItem(LAST_PROOF_KEY, selectedProof.id);
    } catch {
      // Ignore storage quota errors
    }
  }, [selectedProof.id]);

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1160px)');
    const onChange = (e: MediaQueryListEvent) => {
      if (!e.matches) setIndexOpen(false);
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    const step = selectedProof.steps[stepIdx] ?? selectedProof.steps[0];
    setLiveScene(structuredClone(step.scene));

    if (!didMountStepScroll.current) {
      didMountStepScroll.current = true;
      return;
    }
    const target = stepRefs.current[stepIdx];
    if (target) {
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      target.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'nearest' });
    }
  }, [selectedProof, stepIdx]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && indexOpen && window.innerWidth < 1160) {
        setIndexOpen(false);
        indexTriggerRef.current?.focus();
        return;
      }
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.tagName === 'MATH-FIELD' ||
          target.getAttribute('role') === 'separator')
      ) {
        return;
      }
      if (e.key === 'ArrowRight') {
        setStepIdx((i) => {
          const next = Math.min(selectedProof.steps.length - 1, i + 1);
          setRevealedUpTo((r) => Math.max(r, next));
          return next;
        });
      } else if (e.key === 'ArrowLeft') {
        setStepIdx((i) => Math.max(0, i - 1));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedProof, indexOpen]);

  const handleSelectProof = (proof: ProofDefinition) => {
    setSelectedProof(proof);
    setStepIdx(0);
    setRevealedUpTo(0);
    if (window.innerWidth < 1160) {
      setIndexOpen(false);
    }
  };

  const toggleStudied = (id: string) => {
    setStudiedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const matchesFilter = (p: ProofDefinition) => {
    const q = searchQuery.trim().toLowerCase();
    const matchesText =
      !q ||
      p.title.toLowerCase().includes(q) ||
      p.number.toLowerCase().includes(q) ||
      p.lecturer.toLowerCase().includes(q);
    if (!matchesText) return false;
    if (filterMode === 'Pinamonti') return p.lecturer === 'Pinamonti';
    if (filterMode === 'Benini') return p.lecturer === 'Benini';
    if (filterMode === 'todo') return !studiedIds.includes(p.id);
    return true;
  };

  const filteredProofs = useMemo(() => ALL_PROOFS.filter(matchesFilter), [searchQuery, filterMode, studiedIds]);
  const filteredLabs = useMemo(() => EXAM_LABS.filter(matchesFilter), [searchQuery, filterMode, studiedIds]);
  const studiedCount = ALL_PROOFS.filter((p) => studiedIds.includes(p.id)).length;
  const studiedPct = Math.round((studiedCount / Math.max(1, ALL_PROOFS.length)) * 100);
  const isCurrentStudied = studiedIds.includes(selectedProof.id);

  return (
    <div
      className="workspace-body"
      style={{ '--split-left-width': `${splitWidth}px` } as React.CSSProperties}
    >
      <div className="mobile-pane-switch" role="group" aria-label="Pannello attivo su schermo piccolo">
        <button
          type="button"
          className="mobile-pane-btn"
          aria-pressed={mobilePane === 'proof'}
          onClick={() => setMobilePane('proof')}
        >
          Dimostrazione
        </button>
        <button
          type="button"
          className="mobile-pane-btn"
          aria-pressed={mobilePane === 'viz'}
          onClick={() => setMobilePane('viz')}
        >
          Grafico ({liveScene.view.toUpperCase()})
        </button>
      </div>

      {indexOpen && (
        <div
          className="drawer-backdrop"
          onClick={() => {
            setIndexOpen(false);
            indexTriggerRef.current?.focus();
          }}
        />
      )}

      <aside
        id="proof-catalog-nav"
        aria-label="Indice delle 18 dimostrazioni e dei 5 laboratori"
        className={`sidebar ${indexOpen ? '' : 'collapsed'}`}
      >
        <div className="sidebar-header">
          <div style={{ flex: 1, minWidth: 0 }}>
            <h2 className="sidebar-title">Indice del corso</h2>
            <div className="sidebar-progress">
              Ripassate: {studiedCount} / {ALL_PROOFS.length} ({studiedPct}%)
            </div>
            <div className="progress-track" aria-hidden="true">
              <div className="progress-fill" style={{ width: `${studiedPct}%` }} />
            </div>
          </div>
          <button
            type="button"
            className="icon-btn"
            aria-label="Chiudi indice"
            onClick={() => {
              setIndexOpen(false);
              indexTriggerRef.current?.focus();
            }}
          >
            <X size={15} aria-hidden="true" />
          </button>
        </div>

        <div className="sidebar-filters">
          <label htmlFor="proof-search" className="sr-only">
            Cerca dimostrazione o laboratorio
          </label>
          <input
            id="proof-search"
            type="search"
            className="text-input"
            placeholder="Cerca numero o titolo..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
          <div className="filter-pills" role="group" aria-label="Filtra elenco">
            {(
              [
                ['all', 'Tutte'],
                ['Pinamonti', 'Pinamonti'],
                ['Benini', 'Benini'],
                ['todo', 'Da fare'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                className="viz-btn"
                aria-pressed={filterMode === key}
                onClick={() => setFilterMode(key)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {filteredProofs.length === 0 && filteredLabs.length === 0 ? (
          <div className="sidebar-section">
            <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)', margin: '0 0 8px' }}>
              Nessuna voce corrisponde ai filtri attuali.
            </p>
            <button
              type="button"
              className="ghost-btn"
              onClick={() => {
                setSearchQuery('');
                setFilterMode('all');
              }}
            >
              Azzera filtri
            </button>
          </div>
        ) : (
          <>
            {([1, 2, 3, 4] as const).map((blk) => {
              const items = filteredProofs.filter((p) => p.block === blk);
              if (items.length === 0) return null;
              return (
                <div className="sidebar-section" key={blk}>
                  <div className="sidebar-block-title">{BLOCK_TITLES[blk]}</div>
                  {items.map((proof) => {
                    const done = studiedIds.includes(proof.id);
                    return (
                      <button
                        key={proof.id}
                        type="button"
                        aria-current={selectedProof.id === proof.id ? 'page' : undefined}
                        className="proof-nav-item"
                        onClick={() => handleSelectProof(proof)}
                      >
                        <span>
                          <span className="proof-num">{proof.number}</span>
                          {proof.title}
                        </span>
                        {done && <span className="status-tag-ready">Fatta</span>}
                      </button>
                    );
                  })}
                </div>
              );
            })}

            {filteredLabs.length > 0 && (
              <div className="sidebar-section">
                <div className="sidebar-block-title">Laboratori da lavagna ({filteredLabs.length})</div>
                {filteredLabs.map((lab) => {
                  const done = studiedIds.includes(lab.id);
                  return (
                    <button
                      key={lab.id}
                      type="button"
                      aria-current={selectedProof.id === lab.id ? 'page' : undefined}
                      className="proof-nav-item"
                      onClick={() => handleSelectProof(lab)}
                    >
                      <span>
                        <span className="proof-num">{lab.number}</span>
                        {lab.title}
                      </span>
                      {done && <span className="status-tag-ready">Fatta</span>}
                    </button>
                  );
                })}
              </div>
            )}
          </>
        )}
      </aside>

      <section
        className={`split-left ${mobilePane === 'viz' ? 'mobile-hidden' : ''}`}
        aria-label="Testo della dimostrazione"
      >
        <div className="split-left-toolbar">
          <button
            ref={indexTriggerRef}
            type="button"
            className="ghost-btn"
            aria-expanded={indexOpen}
            aria-controls="proof-catalog-nav"
            onClick={() => setIndexOpen((o) => !o)}
          >
            {indexOpen ? (
              <PanelLeftClose size={15} aria-hidden="true" />
            ) : (
              <PanelLeftOpen size={15} aria-hidden="true" />
            )}
            Indice ({ALL_PROOFS.length + EXAM_LABS.length})
          </button>

          <button
            type="button"
            className="ghost-btn"
            onClick={() => onOpenInSandbox(liveScene)}
          >
            Apri nella Sandbox
          </button>
        </div>

        <div className="split-left-scroll">
          <div className="proof-header-card">
            <h2 className="proof-title">
              {selectedProof.number}: {selectedProof.title}
            </h2>
            <div className="proof-meta">
              <span>Docente: {selectedProof.lecturer}</span>
              <span>|</span>
              <span>Fonte: {selectedProof.sourceFile}</span>
            </div>
            <div className="statement-box">
              <KatexBlock latex={selectedProof.statementLatex} />
            </div>
            <ul className="hypotheses-list">
              {selectedProof.hypotheses.map((h) => (
                <li key={h}>{h}</li>
              ))}
            </ul>
          </div>

          <div className="proof-actions-bar">
            <button
              type="button"
              className={`ghost-btn ${oralMode ? 'active' : ''}`}
              aria-pressed={oralMode}
              onClick={() => {
                setOralMode((v) => !v);
                setRevealedUpTo(stepIdx);
              }}
            >
              {oralMode ? 'Modalità Lavagna attiva' : 'Modalità Lavagna (Orale)'}
            </button>

            <button
              type="button"
              className={`ghost-btn ${isCurrentStudied ? 'active' : ''}`}
              aria-pressed={isCurrentStudied}
              onClick={() => toggleStudied(selectedProof.id)}
            >
              {isCurrentStudied ? 'Studiata' : 'Segna come studiata'}
            </button>
          </div>

          {selectedProof.steps.map((st, idx) => {
            const isHidden = oralMode && idx > revealedUpTo;
            const isActive = idx === stepIdx;
            return (
              <article
                key={st.title}
                ref={(el) => {
                  stepRefs.current[idx] = el;
                }}
                className={`step-card ${isActive ? 'active' : ''}`}
              >
                <button
                  type="button"
                  className="step-card-trigger"
                  aria-current={isActive ? 'step' : undefined}
                  disabled={isHidden}
                  onClick={() => setStepIdx(idx)}
                >
                  <h3 className="step-card-title">{st.title}</h3>
                  {isActive && <span className="step-state-label">Attivo</span>}
                </button>

                <div className="step-card-body">
                  {isHidden ? (
                    <div className="inline-row" style={{ justifyContent: 'space-between' }}>
                      <span style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>
                        Passaggio nascosto: prova a ricostruirlo a voce prima di svelarlo.
                      </span>
                      <button
                        type="button"
                        className="primary-btn"
                        onClick={() => {
                          setRevealedUpTo(idx);
                          setStepIdx(idx);
                        }}
                      >
                        Svela
                      </button>
                    </div>
                  ) : (
                    <>
                      <p className="step-card-text">{st.explanation}</p>
                      {st.formulasLatex.map((f, fIdx) => (
                        <div className="step-formula" key={fIdx}>
                          <KatexBlock latex={f} />
                        </div>
                      ))}
                      {st.callout && (
                        <div className={`callout ${st.callout.kind}`}>
                          <strong>{st.callout.title}:</strong> {st.callout.body}
                        </div>
                      )}
                    </>
                  )}
                </div>
              </article>
            );
          })}
        </div>

        <div className="step-nav-footer">
          <button
            type="button"
            className="ghost-btn"
            disabled={stepIdx === 0}
            onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
          >
            Precedente
          </button>
          <span className="step-counter">
            Passaggio {stepIdx + 1} / {selectedProof.steps.length}
          </span>
          <button
            type="button"
            className="primary-btn"
            disabled={stepIdx >= selectedProof.steps.length - 1}
            onClick={() => {
              const next = Math.min(selectedProof.steps.length - 1, stepIdx + 1);
              setRevealedUpTo((r) => Math.max(r, next));
              setStepIdx(next);
            }}
          >
            Successivo
          </button>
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

      <div className={`split-right ${mobilePane === 'proof' ? 'mobile-hidden' : ''}`}>
        <SceneViewport
          scene={liveScene}
          theme={theme}
          onSceneChange={setLiveScene}
          allowAddObjects={false}
          onResetScene={() =>
            setLiveScene(structuredClone((selectedProof.steps[stepIdx] ?? selectedProof.steps[0]).scene))
          }
        />
      </div>
    </div>
  );
};
