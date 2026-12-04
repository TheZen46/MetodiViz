import { SceneSpec } from '../engine/dsl/types';
import { ProofDefinition } from './types';

function makeDifferentiabilityLabScene(): SceneSpec {
  return {
    view: '3d',
    range: { x: [-2, 2], y: [-2, 2], z: [-1, 1] },
    params: [{ name: 'm', value: 1, min: -3, max: 3, step: 0.2, label: 'Pendenza retta y = mx' }],
    objects: [
      {
        kind: 'surface',
        id: 'f',
        expr: '\\frac{x y}{x^2 + y^2 + 0.001}',
        color: '#38bdf8',
        visible: true,
      },
      {
        kind: 'curve',
        id: 'retta',
        xExpr: 't',
        yExpr: 'm \\cdot t',
        zExpr: '\\frac{m}{1 + m^2}',
        tMin: '-1.8',
        tMax: '1.8',
        color: '#e5a93c',
        visible: true,
      },
    ],
    measures: [
      { label: 'Limite lungo y = mx', expr: '\\frac{m}{1 + m^2}' },
      { label: 'Valore f(0, 0)', expr: '0' },
    ],
  };
}

function makeHessianLabScene(a: number): SceneSpec {
  return {
    view: '3d',
    range: { x: [-2, 2], y: [-2, 2], z: [-3, 4] },
    params: [
      { name: 'a', value: a, min: -1.5, max: 1.5, step: 0.1, label: 'Curvatura x: a' },
      { name: 'b', value: 1, min: -1.5, max: 1.5, step: 0.1, label: 'Curvatura y: b' },
    ],
    objects: [
      {
        kind: 'surface',
        id: 'f',
        expr: 'a x^2 + b y^2',
        color: '#38bdf8',
        visible: true,
      },
      {
        kind: 'point',
        id: 'O',
        x: 0,
        y: 0,
        z: 0,
        label: 'Critico (0,0)',
        color: '#e5a93c',
        visible: true,
        draggable: false,
      },
    ],
    measures: [
      { label: 'det H(0,0)', expr: 'hessianDet(f, 0, 0)' },
      { label: 'f_xx(0,0)', expr: 'hessianFxx(f, 0, 0)' },
      { label: 'Classificazione', expr: 'hessianClass(f, 0, 0)' },
    ],
  };
}

function makeLagrangeLabScene(R: number): SceneSpec {
  const opt = R / Math.SQRT2;
  return {
    view: '2d',
    range: { x: [-3.2, 3.2], y: [-2.8, 2.8], z: [-1, 1] },
    params: [{ name: 'R', value: R, min: 0.8, max: 2.4, step: 0.1, label: 'Raggio vincolo R' }],
    objects: [
      {
        kind: 'levelset',
        id: 'livelli_f',
        expr: 'x + y',
        levels: [-3, -2, -1, 0, 1, 2, 3],
        color: '#38bdf8',
        visible: true,
      },
      {
        kind: 'curve',
        id: 'vincolo',
        xExpr: 'R \\cos(t)',
        yExpr: 'R \\sin(t)',
        tMin: '0',
        tMax: '2\\pi',
        color: '#e5a93c',
        visible: true,
      },
      {
        kind: 'vectorfield',
        id: 'grad_f',
        fxExpr: '1',
        fyExpr: '1',
        color: '#64748b',
        visible: true,
      },
      {
        kind: 'point',
        id: 'Max',
        x: Number(opt.toFixed(2)),
        y: Number(opt.toFixed(2)),
        label: 'Max vincolato',
        color: '#4ade80',
        visible: true,
        draggable: false,
      },
      {
        kind: 'point',
        id: 'Min',
        x: Number((-opt).toFixed(2)),
        y: Number((-opt).toFixed(2)),
        label: 'Min vincolato',
        color: '#f87171',
        visible: true,
        draggable: false,
      },
    ],
    measures: [
      { label: 'Valore massimo √2·R', expr: '\\sqrt{2} * R' },
      { label: 'Valore minimo -√2·R', expr: '-\\sqrt{2} * R' },
    ],
  };
}

function makeParametricLabScene(R: number): SceneSpec {
  return {
    view: '3d',
    range: { x: [-2.8, 2.8], y: [-2.8, 2.8], z: [-1.5, 2.5] },
    params: [
      { name: 'R', value: R, min: 0.8, max: 2.2, step: 0.1, label: 'Raggio R' },
      { name: 'r', value: 0.55, min: 0.2, max: 1.0, step: 0.05, label: 'Raggio tubo r' },
    ],
    objects: [
      {
        kind: 'parametric',
        id: 'toro',
        xExpr: '(R + r \\cos(v)) \\cos(u)',
        yExpr: '(R + r \\cos(v)) \\sin(u)',
        zExpr: 'r \\sin(v)',
        uMin: '0',
        uMax: '2\\pi',
        vMin: '0',
        vMax: '2\\pi',
        color: '#38bdf8',
        visible: true,
      },
      {
        kind: 'curve',
        id: 'equatore',
        xExpr: '(R + r) \\cos(t)',
        yExpr: '(R + r) \\sin(t)',
        zExpr: '0',
        tMin: '0',
        tMax: '2\\pi',
        color: '#e5a93c',
        visible: true,
      },
    ],
    measures: [
      { label: 'Area toro 4π²Rr', expr: '4 * \\pi^2 * R * r' },
      { label: 'Volume toro 2π²Rr²', expr: '2 * \\pi^2 * R * r^2' },
    ],
  };
}

function makeJacobianPolarScene(R: number): SceneSpec {
  return {
    view: '2d',
    range: { x: [-0.4, 3.0], y: [-0.4, 3.0], z: [-1, 1] },
    params: [{ name: 'R', value: R, min: 0.8, max: 2.5, step: 0.1, label: 'Raggio settore R' }],
    objects: [
      {
        kind: 'domain',
        id: 'settore',
        aExpr: '0',
        bExpr: 'R',
        alphaExpr: '0',
        betaExpr: '\\sqrt{R^2 - x^2}',
        color: '#34d399',
        visible: true,
        showBoundaryArrows: true,
      },
      {
        kind: 'curve',
        id: 'arco',
        xExpr: 'R \\cos(t)',
        yExpr: 'R \\sin(t)',
        tMin: '0',
        tMax: '\\pi / 2',
        color: '#e5a93c',
        visible: true,
      },
    ],
    measures: [
      { label: 'Area quarto di cerchio πR²/4', expr: '\\frac{\\pi R^2}{4}' },
      { label: 'Jacobiano al bordo r = R', expr: 'R' },
    ],
  };
}

export const EXAM_LABS: ProofDefinition[] = [
  {
    id: 'lab-01-differentiability',
    number: 'L1',
    title: 'Controesempio di differenziabilità',
    block: 1,
    blockLabel: 'Laboratori da lavagna',
    lecturer: 'Pinamonti',
    sourceFile: 'Lezione 03 - CLAUDE.md / Differenziabilità - Esercizi.md',
    status: 'ready',
    statementLatex:
      'f(x,y) = \\begin{cases} \\dfrac{xy}{x^2 + y^2}, & (x,y) \\neq (0,0) \\\\ 0, & (x,y) = (0,0) \\end{cases} \\quad \\text{ha derivate parziali in } (0,0) \\text{ ma non è continua né differenziabile}',
    hypotheses: [
      'Lungo gli assi x = 0 oppure y = 0 vale f(x, 0) = f(0, y) = 0, quindi ∂_x f(0,0) = ∂_y f(0,0) = 0',
      'Lungo la retta y = mx la funzione è costante uguale a m / (1 + m²)',
    ],
    steps: [
      {
        title: '1. Esistenza delle derivate parziali sugli assi',
        explanation:
          'Sui due assi coordinati la funzione vale identicamente 0: entrambe le derivate parziali in (0, 0) esistono e valgono 0. Ciò mostra che l’esistenza delle derivate parziali non implica la continuità.',
        formulasLatex: [
          '\\partial_x f(0,0) = \\lim_{h\\to 0}\\frac{f(h,0)-f(0,0)}{h} = 0, \\qquad \\partial_y f(0,0) = 0',
        ],
        scene: makeDifferentiabilityLabScene(),
      },
      {
        title: '2. Restrizione lungo le rette y = mx',
        explanation:
          'Muovi lo slider m per inclinare la linea gialla y = mx sulla superficie 3D: l’altezza cambia con m, quindi il limite in (0, 0) non esiste e f non è continua (né differenziabile).',
        formulasLatex: [
          '\\lim_{x\\to 0} f(x, mx) = \\lim_{x\\to 0}\\frac{m x^2}{(1+m^2)x^2} = \\frac{m}{1+m^2}',
        ],
        scene: makeDifferentiabilityLabScene(),
      },
    ],
  },
  {
    id: 'lab-02-hessian',
    number: 'L2',
    title: 'Massimi, minimi e matrice Hessiana',
    block: 1,
    blockLabel: 'Laboratori da lavagna',
    lecturer: 'Pinamonti',
    sourceFile: 'Massimi e minimi.md / Lezione 05 - CLAUDE.md',
    status: 'ready',
    statementLatex:
      '\\nabla f(\\hat x) = 0, \\quad H_f(\\hat x) = \\begin{pmatrix} f_{xx} & f_{xy} \\\\ f_{xy} & f_{yy} \\end{pmatrix}, \\quad \\det H_f = f_{xx}f_{yy} - f_{xy}^2',
    hypotheses: [
      'Condizione necessaria del I ordine (Fermat): estremo locale interno in C¹ => ∇f(x̂) = 0',
      'Criterio di Sylvester in ℝ²: det H > 0 e f_xx > 0 => minimo; det H > 0 e f_xx < 0 => massimo; det H < 0 => sella',
    ],
    steps: [
      {
        title: '1. Paraboloide ellittico (det H > 0, f_xx > 0)',
        explanation:
          'Con a > 0 e b > 0 la forma quadratica è definita positiva: (0, 0) è minimo locale stretto. Guarda il calcolo live di det H e la classificazione nella barra inferiore.',
        formulasLatex: [
          'f(x,y) = a x^2 + b y^2 \\implies H_f(0,0) = \\begin{pmatrix} 2a & 0 \\\\ 0 & 2b \\end{pmatrix}, \\quad \\det H_f = 4ab',
        ],
        scene: makeHessianLabScene(1.0),
      },
      {
        title: '2. Passaggio al punto di sella (det H < 0)',
        explanation:
          'Con a < 0 e b > 0 il determinante Hessiano diventa negativo: la superficie sale lungo y e scende lungo x, formando una sella in (0, 0). Prova a cliccare con Piano Tangente su altri punti!',
        formulasLatex: [
          'a < 0,\\; b > 0 \\implies \\det H_f = 4ab < 0 \\implies (0,0) \\text{ punto di sella}',
        ],
        scene: makeHessianLabScene(-1.0),
      },
    ],
  },
  {
    id: 'lab-03-lagrange',
    number: 'L3',
    title: 'Moltiplicatori di Lagrange',
    block: 1,
    blockLabel: 'Laboratori da lavagna',
    lecturer: 'Pinamonti',
    sourceFile: 'Massimi e minimi vincolati (moltiplicatori di Lagrange).md',
    status: 'ready',
    statementLatex:
      '\\hat x \\text{ estremo di } f \\text{ su } \\{\\varphi(x,y) = 0\\} \\text{ con } \\nabla\\varphi(\\hat x) \\neq 0 \\implies \\exists \\lambda \\in \\mathbb{R} : \\nabla f(\\hat x) = \\lambda\\nabla\\varphi(\\hat x)',
    hypotheses: [
      'Funzione obiettivo f e vincolo φ di classe C¹',
      'Ipotesi di qualificazione del vincolo: ∇φ(x̂) ≠ 0 nei punti candidati',
    ],
    steps: [
      {
        title: '1. Tangenza tra curve di livello di f e vincolo φ = 0',
        explanation:
          'Le rette azzurre sono le curve di livello f(x,y) = x + y = c; il cerchio ocra è il vincolo x² + y² = R². Il massimo e il minimo vincolato cadono esattamente nei punti di tangenza!',
        formulasLatex: [
          '\\mathcal{L}(x, y, \\lambda) = f(x, y) - \\lambda\\,\\varphi(x, y), \\qquad \\nabla_{x,y}\\mathcal{L} = 0,\\; \\varphi(x,y) = 0',
        ],
        scene: makeLagrangeLabScene(1.8),
      },
      {
        title: '2. Parallelismo dei gradienti ∇f = λ ∇φ',
        explanation:
          'Poiché ∇f = (1, 1) (frecce grigie) è ortogonale alle curve di livello e ∇φ = (2x, 2y) è ortogonale al cerchio, nei punti di tangenza i due gradienti sono paralleli: x = y = ±R/√2.',
        formulasLatex: [
          '(1, 1) = \\lambda(2x, 2y),\\; x^2 + y^2 = R^2 \\implies x = y = \\pm\\frac{R}{\\sqrt{2}}',
        ],
        scene: makeLagrangeLabScene(1.8),
      },
    ],
  },
  {
    id: 'lab-04-parametric-surface',
    number: 'L4',
    title: 'Superfici parametriche 3D e toro',
    block: 2,
    blockLabel: 'Laboratori da lavagna',
    lecturer: 'Pinamonti',
    sourceFile: 'Lezione 13 - CLAUDE.md / Lezione 14 - CLAUDE.md',
    status: 'ready',
    statementLatex:
      '\\Sigma(u,v) = \\big((R + r\\cos v)\\cos u,\\; (R + r\\cos v)\\sin u,\\; r\\sin v\\big), \\qquad \\text{Area}(\\Sigma) = \\iint_K |\\partial_u\\Sigma \\wedge \\partial_v\\Sigma|\\,du\\,dv',
    hypotheses: [
      'Parametrizzazione Σ : K ⊂ ℝ² → ℝ³ di classe C¹ e regolare (∂_u Σ ∧ ∂_v Σ ≠ 0)',
      'Primo teorema di Pappo-Guldino: Area = (lunghezza curva generatrice) · (circonferenza descritta dal baricentro)',
    ],
    steps: [
      {
        title: '1. Superficie parametrica in (u, v) e prima forma fondamentale',
        explanation:
          'Ruota il toro 3D e usa gli slider R e r. Il prodotto vettoriale |∂_u Σ ∧ ∂_v Σ| = r(R + r cos v) fornisce l’elemento d’area dS.',
        formulasLatex: [
          '|\\partial_u \\Sigma \\wedge \\partial_v \\Sigma| = r(R + r\\cos v) \\implies \\text{Area} = \\int_0^{2\\pi}\\int_0^{2\\pi} r(R + r\\cos v)\\,du\\,dv = 4\\pi^2 R r',
        ],
        scene: makeParametricLabScene(1.5),
      },
    ],
  },
  {
    id: 'lab-05-jacobian-polar',
    number: 'L5',
    title: 'Cambio di variabili e Jacobiano polare',
    block: 2,
    blockLabel: 'Laboratori da lavagna',
    lecturer: 'Pinamonti',
    sourceFile: 'Lezione 12 - CLAUDE.md',
    status: 'ready',
    statementLatex:
      '\\Phi(r, \\theta) = (r\\cos\\theta,\\; r\\sin\\theta) \\implies |\\det J_\\Phi(r, \\theta)| = r \\implies dx\\,dy = r\\,dr\\,d\\theta',
    hypotheses: [
      'Diffeomorfismo Φ : U → V (locale quasi ovunque) garantito dal teorema della funzione inversa',
      'Fattore di deformazione dell’area dato dal modulo del determinante jacobiano |det J_Φ|',
    ],
    steps: [
      {
        title: '1. Determinante Jacobiano della trasformazione polare',
        explanation:
          'Sul quarto di cerchio di raggio R nel primo quadrante, lo Jacobiano vale r: vicino all’origine i rettangoli polari si contraggono (r ≈ 0) mentre sul bordo esterno r = R si allargano.',
        formulasLatex: [
          '\\det J_\\Phi(r,\\theta) = \\det\\begin{pmatrix} \\cos\\theta & -r\\sin\\theta \\\\ \\sin\\theta & r\\cos\\theta \\end{pmatrix} = r(\\cos^2\\theta + \\sin^2\\theta) = r',
        ],
        scene: makeJacobianPolarScene(2.0),
      },
    ],
  },
];
