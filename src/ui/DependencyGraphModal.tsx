import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { ALL_PROOFS } from '../proofs/catalog';
import { MasteryLevel, PROOF_DEPENDENCIES } from '../proofs/studyModel';

interface DependencyGraphModalProps {
  open: boolean;
  onClose: () => void;
  mastery: Record<string, MasteryLevel>;
  currentProofId: string;
  onSelectProof: (proofId: string) => void;
}

const NODE_W = 186;
const NODE_H = 44;
const COL_X = [20, 240, 460, 680];

export const DependencyGraphModal: React.FC<DependencyGraphModalProps> = ({
  open,
  onClose,
  mastery,
  currentProofId,
  onSelectProof,
}) => {
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    previousFocusRef.current = document.activeElement as HTMLElement | null;
    closeBtnRef.current?.focus();

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      previousFocusRef.current?.focus();
    };
  }, [open, onClose]);

  const layout = useMemo(() => {
    const positions = new Map<string, { x: number; y: number }>();
    const byBlock: Record<1 | 2 | 3 | 4, typeof ALL_PROOFS> = { 1: [], 2: [], 3: [], 4: [] };
    for (const p of ALL_PROOFS) {
      byBlock[p.block].push(p);
    }

    ([1, 2, 3, 4] as const).forEach((blk) => {
      const list = byBlock[blk];
      const gapY = 58;
      list.forEach((p, idx) => {
        positions.set(p.id, { x: COL_X[blk - 1], y: 54 + idx * gapY });
      });
    });

    const maxRows = Math.max(byBlock[1].length, byBlock[2].length, byBlock[3].length, byBlock[4].length);
    return {
      positions,
      width: 886,
      height: Math.max(360, 80 + maxRows * 58),
    };
  }, []);

  if (!open) return null;

  const activeId = hoveredId ?? currentProofId;
  const activeEdges = PROOF_DEPENDENCIES.filter((e) => e.from === activeId || e.to === activeId);
  const activeProof = ALL_PROOFS.find((p) => p.id === activeId);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-card modal-card-wide"
        role="dialog"
        aria-modal="true"
        aria-labelledby="dep-graph-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h2 id="dep-graph-title">Mappa delle dipendenze tra i 18 teoremi</h2>
          <button
            ref={closeBtnRef}
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label="Chiudi mappa teoremi"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <div className="modal-body">
          <p style={{ marginTop: 0 }}>
            Clicca su un teorema per aprirlo subito. Le frecce mostrano quali risultati preparano
            quelli successivi tra i blocchi del corso.
          </p>

          <div className="dep-graph-scroll">
            <svg
              className="dep-graph-svg"
              viewBox={`0 0 ${layout.width} ${layout.height}`}
              role="img"
              aria-label="Grafo delle dipendenze tra le 18 dimostrazioni del corso"
            >
              <defs>
                <marker
                  id="dep-arrow"
                  viewBox="0 0 10 10"
                  refX="8"
                  refY="5"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="currentColor" />
                </marker>
              </defs>

              {[
                'Blocco 1: ℝⁿ',
                'Blocco 2: Integrali',
                'Blocco 3: Fourier',
                'Blocco 4: Complessa',
              ].map((title, i) => (
                <text
                  key={title}
                  x={COL_X[i]}
                  y={28}
                  className="dep-col-heading"
                >
                  {title}
                </text>
              ))}

              {PROOF_DEPENDENCIES.map((edge) => {
                const pFrom = layout.positions.get(edge.from);
                const pTo = layout.positions.get(edge.to);
                if (!pFrom || !pTo) return null;

                const sameCol = Math.abs(pFrom.x - pTo.x) < 10;
                const x1 = sameCol ? pFrom.x + NODE_W * 0.5 : pFrom.x + NODE_W;
                const y1 = sameCol ? pFrom.y + NODE_H : pFrom.y + NODE_H * 0.5;
                const x2 = sameCol ? pTo.x + NODE_W * 0.5 : pTo.x;
                const y2 = sameCol ? pTo.y : pTo.y + NODE_H * 0.5;
                const dx = sameCol ? 28 : Math.max(36, (x2 - x1) * 0.45);
                const d = sameCol
                  ? `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 + dx} ${y2}, ${x2} ${y2}`
                  : `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;

                const highlighted = edge.from === activeId || edge.to === activeId;
                return (
                  <path
                    key={`${edge.from}->${edge.to}`}
                    d={d}
                    fill="none"
                    className={`dep-edge ${highlighted ? 'active' : ''}`}
                    markerEnd="url(#dep-arrow)"
                  />
                );
              })}

              {ALL_PROOFS.map((p) => {
                const pos = layout.positions.get(p.id);
                if (!pos) return null;
                const level = mastery[p.id] ?? 'todo';
                const isSelected = p.id === currentProofId;
                const shortTitle =
                  p.title.length > 22 ? `${p.title.slice(0, 21)}...` : p.title;
                return (
                  <g
                    key={p.id}
                    className={`dep-node mastery-${level} ${isSelected ? 'selected' : ''}`}
                    transform={`translate(${pos.x}, ${pos.y})`}
                    tabIndex={0}
                    role="button"
                    aria-label={`${p.number} ${p.title}`}
                    onMouseEnter={() => setHoveredId(p.id)}
                    onMouseLeave={() => setHoveredId(null)}
                    onFocus={() => setHoveredId(p.id)}
                    onClick={() => {
                      onSelectProof(p.id);
                      onClose();
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onSelectProof(p.id);
                        onClose();
                      }
                    }}
                  >
                    <rect width={NODE_W} height={NODE_H} rx={6} ry={6} />
                    <text x={10} y={18} className="dep-node-num">
                      {p.number} · {p.lecturer}
                    </text>
                    <text x={10} y={34} className="dep-node-title">
                      {shortTitle}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          <div className="dep-detail-box" aria-live="polite">
            <strong>
              {activeProof ? `${activeProof.number}: ${activeProof.title}` : 'Collegamenti'}
            </strong>
            {activeEdges.length === 0 ? (
              <span>Nessun collegamento diretto registrato.</span>
            ) : (
              <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
                {activeEdges.map((edge) => {
                  const otherId = edge.from === activeId ? edge.to : edge.from;
                  const other = ALL_PROOFS.find((p) => p.id === otherId);
                  const dirLabel = edge.from === activeId ? 'Prepara ->' : 'Dipende da <-';
                  return (
                    <li key={`${edge.from}->${edge.to}`}>
                      <strong>
                        {dirLabel} {other ? `${other.number} ${other.title}` : otherId}:
                      </strong>{' '}
                      {edge.note}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
