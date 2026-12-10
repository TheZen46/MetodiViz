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
  {
    id: 'lab-06-taylor2d',
    number: 'L6',
    title: 'Formula di Taylor in due variabili',
    block: 1,
    blockLabel: 'Laboratori da lavagna',
    lecturer: 'Pinamonti',
    sourceFile: 'Formula di Taylor in più variabili.md',
    status: 'ready',
    statementLatex:
      'f(x_0 + h) = f(x_0) + \\nabla f(x_0)\\cdot h + \\frac{1}{2} h^T H_f(x_0) h + o(\\|h\\|^2)',
    hypotheses: [
      'f ∈ C² su un aperto contenente x_0 = (x_0, y_0)',
      'L’ordine 1 coincide con il piano tangente; l’ordine 2 aggiunge la curvatura quadratica data dall’Hessiana H_f',
    ],
    steps: [
      {
        title: '1. Approssimazione lineare (piano tangente) vs quadratica',
        explanation:
          'Attiva Piano Tangente e Taylor 2° ord. nella barra superiore 3D, poi clicca vicino a (0, 0) per confrontare il piano lineare giallo con il paraboloide quadratico di Taylor!',
        formulasLatex: [
          'T_1(h) = f(x_0) + \\nabla f(x_0)\\cdot h, \\qquad T_2(h) = T_1(h) + \\frac{1}{2}(f_{xx}h_1^2 + 2f_{xy}h_1h_2 + f_{yy}h_2^2)',
        ],
        scene: {
          view: '3d',
          range: { x: [-2.2, 2.2], y: [-2.2, 2.2], z: [-0.6, 1.5] },
          params: [
            { name: 'a', value: 1.0, min: 0.4, max: 2.2, step: 0.1, label: 'Frequenza a' },
          ],
          objects: [
            {
              kind: 'surface',
              id: 'f',
              expr: 'e^{-\\frac{x^2 + y^2}{2}} \\cos(a x)',
              color: '#38bdf8',
              visible: true,
            },
            {
              kind: 'point',
              id: 'O',
              x: 0,
              y: 0,
              z: 1,
              label: '(0,0,1)',
              color: '#e5a93c',
              visible: true,
            },
          ],
          measures: [
            { label: 'det H(0,0)', expr: 'hessianDet(f, 0, 0)' },
            { label: 'Classificazione in (0,0)', expr: 'hessianClass(f, 0, 0)' },
          ],
        },
      },
      {
        title: '2. Legame tra resto di Peano e derivata direzionale',
        explanation:
          'Usa Derivata v e Mappa 2D per ruotare il taglio verticale: lungo ogni direzione v la parabola osculatrice T_2 replica sia la pendenza iniziale sia la curvatura secondaria.',
        formulasLatex: [
          'f(x_0 + t v) - T_2(t v) = o(t^2) \\quad (t \\to 0)',
        ],
        scene: {
          view: '3d',
          range: { x: [-2.2, 2.2], y: [-2.2, 2.2], z: [-0.6, 1.5] },
          params: [
            { name: 'a', value: 1.3, min: 0.4, max: 2.2, step: 0.1, label: 'Frequenza a' },
          ],
          objects: [
            {
              kind: 'surface',
              id: 'f',
              expr: 'e^{-\\frac{x^2 + y^2}{2}} \\cos(a x)',
              color: '#38bdf8',
              visible: true,
            },
          ],
          measures: [
            { label: 'f_xx(0,0)', expr: 'hessianFxx(f, 0, 0)' },
            { label: 'det H(0,0)', expr: 'hessianDet(f, 0, 0)' },
          ],
        },
      },
    ],
  },
  {
    id: 'lab-07-schwarz-peano',
    number: 'L7',
    title: 'Teorema di Schwarz e controesempio di Peano',
    block: 1,
    blockLabel: 'Laboratori da lavagna',
    lecturer: 'Pinamonti',
    sourceFile: 'Teorema di Schwarz.md',
    status: 'ready',
    statementLatex:
      'f \\in C^2(\\Omega) \\implies \\partial_{xy} f = \\partial_{yx} f; \\qquad \\text{Peano: } f(x,y)=xy\\frac{x^2-y^2}{x^2+y^2} \\text{ ha } f_{xy}(0,0)=-1 \\neq 1=f_{yx}(0,0)',
    hypotheses: [
      'Se f_xy e f_yx esistono in un intorno e sono continue in x_0, allora coincidono (Schwarz)',
      'Senza la continuità delle derivate miste l’ordine di derivazione può cambiare il risultato',
    ],
    steps: [
      {
        title: '1. Caso regolare C²: le derivate miste commutano',
        explanation:
          'Per f(x, y) = x²y + sin(x)y le derivate seconde miste sono continue ovunque: f_xy(x,y) = 2x + cos(x) = f_yx(x,y).',
        formulasLatex: [
          '\\partial_y(\\partial_x f) = \\partial_y(2xy + y\\cos x) = 2x + \\cos x = \\partial_x(\\partial_y f)',
        ],
        scene: {
          view: '3d',
          range: { x: [-2, 2], y: [-2, 2], z: [-4, 4] },
          params: [],
          objects: [
            {
              kind: 'surface',
              id: 'f',
              expr: 'x^2 y + \\sin(x) y',
              color: '#34d399',
              visible: true,
            },
          ],
          measures: [
            { label: 'det H(0,0)', expr: 'hessianDet(f, 0, 0)' },
          ],
        },
      },
      {
        title: '2. Superficie di Peano: torsione nell’origine',
        explanation:
          'Riduci lo slider ε verso 0.001 e osserva la sella a 4 lobi di Peano: lungo gli assi le derivate prime valgono ±y o ∓x, generando f_xy(0,0) = -1 e f_yx(0,0) = +1.',
        formulasLatex: [
          '\\partial_x f(0, y) = -y \\implies \\partial_{yx} f(0,0) = -1, \\qquad \\partial_y f(x, 0) = x \\implies \\partial_{xy} f(0,0) = +1',
        ],
        scene: {
          view: '3d',
          range: { x: [-1.5, 1.5], y: [-1.5, 1.5], z: [-1, 1] },
          params: [
            { name: 'epsilon', value: 0.02, min: 0.001, max: 0.3, step: 0.005, label: 'Regolarizzatore ε' },
          ],
          objects: [
            {
              kind: 'surface',
              id: 'peano',
              expr: '\\frac{x y (x^2 - y^2)}{x^2 + y^2 + \\varepsilon}',
              color: '#e5a93c',
              visible: true,
            },
          ],
          measures: [
            { label: 'Valore su bisettrice (0.5, 0.25)', expr: 'evalAt(peano, 0.5, 0.25)' },
          ],
        },
      },
    ],
  },
  {
    id: 'lab-08-conformal-holomorphic',
    number: 'L8',
    title: 'Olomorfia, Cauchy-Riemann e griglia conforme',
    block: 4,
    blockLabel: 'Laboratori da lavagna',
    lecturer: 'Benini',
    sourceFile: '11 - Condizioni di Cauchy-Riemann.md',
    status: 'ready',
    statementLatex:
      'f \\text{ olomorfa con } f\'(z_0)\\neq 0 \\text{ è conforme (conserva angoli e orientazione)}; \\quad f(z)=\\bar{z} \\text{ inverte l’orientazione}',
    hypotheses: [
      'Condizioni di Cauchy-Riemann u_x = v_y, u_y = -v_x equivalgono a una matrice Jacobiana di roto-omotetia',
      'Attiva Griglia f(z) nel visualizzatore per vedere l’immagine delle rette x = cost e y = cost',
    ],
    steps: [
      {
        title: '1. Funzione olomorfa f(z) = z²: ortogonalità preservata',
        explanation:
          'Attiva il pulsante Griglia f(z) in alto sul piano complesso: le curve immagine delle rette orizzontali e verticali si intersecano ancora a 90 gradi ovunque tranne in z = 0 dove f\'(0) = 0.',
        formulasLatex: [
          'w = z^2 = (x^2 - y^2) + i(2xy), \\qquad u_x = 2x = v_y,\\; u_y = -2y = -v_x',
        ],
        scene: {
          view: 'complex',
          range: { x: [-2.8, 2.8], y: [-2.2, 2.2], z: [-1, 1] },
          params: [],
          objects: [
            {
              kind: 'complexFn',
              id: 'f',
              expr: 'z^2',
              visible: true,
              domainColoring: true,
            },
            {
              kind: 'pole',
              id: 'z_0',
              re: 0.9,
              im: 0.6,
              label: 'z₀',
              color: '#e5a93c',
              visible: true,
            },
          ],
          measures: [
            { label: 'f(z₀) = z₀²', expr: 'evalComplexAt(f, 0.9, 0.6)' },
          ],
        },
      },
      {
        title: '2. Controesempio non olomorfo f(z) = z̄',
        explanation:
          'Con f(z) = z̄ le equazioni di Cauchy-Riemann falliscono (u_x = 1 ma v_y = -1): lo spettro cromatico si riflette rispetto all’asse reale e la mappa inverte l’orientazione.',
        formulasLatex: [
          '\\bar{z} = x - iy \\implies u_x = 1 \\neq -1 = v_y \\implies \\text{non derivabile in senso complesso}',
        ],
        scene: {
          view: 'complex',
          range: { x: [-2.8, 2.8], y: [-2.2, 2.2], z: [-1, 1] },
          params: [],
          objects: [
            {
              kind: 'complexFn',
              id: 'f',
              expr: '\\bar{z}',
              visible: true,
              domainColoring: true,
            },
            {
              kind: 'pole',
              id: 'z_0',
              re: 0.9,
              im: 0.6,
              label: 'z₀',
              color: '#38bdf8',
              visible: true,
            },
          ],
          measures: [
            { label: 'f(z₀) = z̄₀', expr: 'evalComplexAt(f, 0.9, 0.6)' },
          ],
        },
      },
    ],
  },
  {
    id: 'lab-09-singularities',
    number: 'L9',
    title: 'Classificazione delle singolarità isolate',
    block: 4,
    blockLabel: 'Laboratori da lavagna',
    lecturer: 'Benini',
    sourceFile: '14 - Teorema dei residui.md',
    status: 'ready',
    statementLatex:
      '\\text{Eliminabile: } \\lim_{z\\to z_0} f(z)\\in\\mathbb{C}; \\qquad \\text{Polo: } \\lim_{z\\to z_0} |f(z)|=+\\infty; \\qquad \\text{Essenziale: } \\nexists\\lim_{z\\to z_0} f(z)',
    hypotheses: [
      'La parte principale dello sviluppo di Laurent intorno a z_0 distingue i tre casi (0 termini, finiti termini, infiniti termini)',
    ],
    steps: [
      {
        title: '1. Singolarità eliminabile: sin(z)/z',
        explanation:
          'Attorno a z = 0 il modulo resta limitato vicino a 1 e la fase cambia lentamente con continuità: nessun avvolgimento di colore attorno all’origine, residuo nullo.',
        formulasLatex: [
          '\\frac{\\sin z}{z} = 1 - \\frac{z^2}{3!} + \\frac{z^4}{5!} - \\dots \\implies \\operatorname{Res}(f, 0) = 0',
        ],
        scene: {
          view: 'complex',
          range: { x: [-3.2, 3.2], y: [-2.4, 2.4], z: [-1, 1] },
          params: [{ name: 'r', value: 1.0, min: 0.2, max: 2.5, step: 0.1, label: 'Punto test r' }],
          objects: [
            { kind: 'complexFn', id: 'f', expr: '\\frac{\\sin(z)}{z}', visible: true, domainColoring: true },
            { kind: 'contour', id: 'C', shape: 'circle', cx: 0, cy: 0, rx: 1.2, ry: 1.2, color: '#38bdf8', visible: true },
            { kind: 'pole', id: 'z_0', re: 0, im: 0, label: '0 (elim.)', color: '#22c55e', visible: true },
          ],
          measures: [
            { label: '∮_C f(z)dz', expr: 'contourIntegral(C)' },
            { label: 'f(r)', expr: 'evalComplexAt(f, r, 0)' },
          ],
        },
      },
      {
        title: '2. Polo doppio: 1/z²',
        explanation:
          'Attorno a z = 0 l’arcobaleno dei colori compie due giri completi (ordine m = 2) e la luminosità esplode simmetricamente al centro. Attiva Isolinee per vedere i cerchi di livello.',
        formulasLatex: [
          'f(z) = \\frac{1}{z^2} \\implies \\text{polo di ordine } 2,\\quad \\operatorname{Res}(f, 0) = 0',
        ],
        scene: {
          view: 'complex',
          range: { x: [-2.5, 2.5], y: [-2.0, 2.0], z: [-1, 1] },
          params: [],
          objects: [
            { kind: 'complexFn', id: 'f', expr: '\\frac{1}{z^2}', visible: true, domainColoring: true },
            { kind: 'contour', id: 'C', shape: 'circle', cx: 0, cy: 0, rx: 1.1, ry: 1.1, color: '#f43f5e', visible: true },
            { kind: 'pole', id: 'z_0', re: 0, im: 0, label: '0 (polo 2)', color: '#e5a93c', visible: true },
          ],
          measures: [{ label: '∮_C f(z)dz', expr: 'contourIntegral(C)' }],
        },
      },
      {
        title: '3. Singolarità essenziale: exp(1/z)',
        explanation:
          'Per Casorati-Weierstrass in ogni intorno di z = 0 la funzione assume valori arbitrariamente vicini a qualsiasi complesso: avvicinandosi da destra |e^{1/x}| esplode, da sinistra tende a 0.',
        formulasLatex: [
          'e^{1/z} = \\sum_{n=0}^{\\infty} \\frac{1}{n!\\,z^n} \\implies \\operatorname{Res}(e^{1/z}, 0) = c_{-1} = 1',
        ],
        scene: {
          view: 'complex',
          range: { x: [-2.2, 2.2], y: [-1.8, 1.8], z: [-1, 1] },
          params: [],
          objects: [
            { kind: 'complexFn', id: 'f', expr: 'e^{\\frac{1}{z}}', visible: true, domainColoring: true },
            { kind: 'contour', id: 'C', shape: 'circle', cx: 0, cy: 0, rx: 1.0, ry: 1.0, color: '#e5a93c', visible: true },
            { kind: 'pole', id: 'z_0', re: 0, im: 0, label: '0 (essenz.)', color: '#f43f5e', visible: true },
          ],
          measures: [{ label: '∮_C e^{1/z}dz (≈ 2πi)', expr: 'contourIntegral(C)' }],
        },
      },
    ],
  },
];
