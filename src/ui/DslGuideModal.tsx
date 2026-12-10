import React, { useEffect, useRef } from 'react';
import { X } from 'lucide-react';

interface DslGuideModalProps {
  open: boolean;
  onClose: () => void;
  onLoadExample: (dsl: string) => void;
}

const SNIPPET_3D = `view: 3d
range: x in [-3, 3], y in [-3, 3], z in [-2, 2]

param k = 1 in [0.2, 3] step 0.1

surface S: z = \\frac{x^2 - y^2}{2} \\cdot k color #e5a93c
curve g: (\\cos(t), \\sin(t), 0.2 t) for t in [0, 2\\pi] color #38bdf8`;

const SNIPPET_2D = `view: 2d
range: x in [-3, 3], y in [-3, 3]

param R = 1.6 in [0.5, 2.5] step 0.1

levelset L: x^2 + 2 y^2 = [1, 2, 4] color #38bdf8
curve vincolo: (R\\cos(t), R\\sin(t)) for t in [0, 2\\pi] color #e5a93c`;

const SNIPPET_COMPLEX = `view: complex
range: x in [-2.8, 2.8], y in [-2.4, 2.4]

complex f: f(z) = \\frac{1}{z - z_1} + \\frac{1}{z - \\bar{z_1}}
contour C: circle(0, 0, 1.8) color #f43f5e
pole z_1: (0.6, 0.8) color #22c55e`;

export const DslGuideModal: React.FC<DslGuideModalProps> = ({
  open,
  onClose,
  onLoadExample,
}) => {
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;
    previousFocusRef.current = document.activeElement as HTMLElement | null;
    closeBtnRef.current?.focus();

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('keydown', handleKey);
      previousFocusRef.current?.focus();
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="dsl-guide-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h2 id="dsl-guide-title">Guida rapida al linguaggio MathScene DSL</h2>
          <button
            ref={closeBtnRef}
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label="Chiudi guida"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <div className="modal-body">
          <p>
            Il linguaggio <strong>MathScene DSL</strong> descrive scene 3D, 2D e complesse usando
            direttamente espressioni <strong>LaTeX</strong> (inclusi coniugato{' '}
            <code>\bar&#123;z&#125;</code> / <code>\overline&#123;z&#125;</code>,{' '}
            <code>\tanh</code>, <code>\operatorname&#123;atan2&#125;(y, x)</code> e{' '}
            <code>\log_&#123;10&#125;</code> / <code>\operatorname&#123;log10&#125;</code>).
          </p>

          <h3>Istruzioni principali</h3>
          <ul className="guide-list">
            <li>
              <code>view: 3d | 2d | complex</code> imposta il tipo di visualizzatore.
            </li>
            <li>
              <code>range: x in [-3, 3], y in [-3, 3], z in [-2, 2]</code> imposta gli assi.
            </li>
            <li>
              <code>param a = 1 in [0.1, 5] step 0.1</code> crea uno slider interattivo animabile.
            </li>
            <li>
              <code>surface S: z = \frac&#123;x^2 - y^2&#125;&#123;2&#125;</code> disegna una superficie 3D.
            </li>
            <li>
              <code>parametric T: (x(u,v), y(u,v), z(u,v)) for u in [0, 2\pi], v in [0, 2\pi]</code>{' '}
              definisce una superficie parametrica 3D.
            </li>
            <li>
              <code>plot f: y = \sin(a x) + \cos(2x)</code> disegna un grafico 2D (supporta anche{' '}
              <code>\sum_&#123;k=1&#125;^&#123;N&#125;</code>).
            </li>
            <li>
              <code>levelset L: x^2 + y^2 = [1, 2, 3]</code> traccia le curve di livello 2D.
            </li>
            <li>
              <code>curve g: (\cos(t), \sin(t), t/4) for t in [0, 4\pi]</code> traccia una curva 2D o 3D.
            </li>
            <li>
              <code>polygonal P: on g with N segments</code> inscrive una poligonale sulla curva.
            </li>
            <li>
              <code>vectorfield F: (-y, x) heatmap</code> disegna un campo vettoriale 2D con mappa rotore.
            </li>
            <li>
              <code>domain D: x in [0, 2], y in [0, x^2]</code> definisce un dominio normale per Gauss-Green.
            </li>
            <li>
              <code>complex f: f(z) = \frac&#123;1&#125;&#123;z - z_1&#125;</code> insieme a{' '}
              <code>contour C: circle(0, 0, 2)</code> e <code>pole z_1: (0.5, 0.5)</code> configura il piano complesso.
            </li>
            <li>
              Misure Hessiana in <code>(x0, y0)</code>: <code>hessianDet(S, 0, 0)</code>,{' '}
              <code>hessianFxx(S, 0, 0)</code>, <code>hessianClass(S, 0, 0)</code>.
            </li>
          </ul>

          <h3>Esempio 3D</h3>
          <pre className="guide-code">{SNIPPET_3D}</pre>

          <div className="modal-actions">
            <button
              type="button"
              className="primary-btn"
              onClick={() => {
                onLoadExample(SNIPPET_3D);
                onClose();
              }}
            >
              Carica esempio 3D
            </button>
            <button
              type="button"
              className="ghost-btn"
              onClick={() => {
                onLoadExample(SNIPPET_2D);
                onClose();
              }}
            >
              Carica esempio 2D
            </button>
            <button
              type="button"
              className="ghost-btn"
              onClick={() => {
                onLoadExample(SNIPPET_COMPLEX);
                onClose();
              }}
            >
              Carica esempio Complesso
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
