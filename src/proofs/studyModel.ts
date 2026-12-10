import { ViewMode } from '../engine/dsl/types';
import { ProofDefinition } from './types';

export type MasteryLevel = 'todo' | 'review' | 'almost' | 'mastered';

export interface TheoremEdge {
  from: string;
  to: string;
  note: string;
}

export interface StudyBackupScene {
  id: string;
  name: string;
  dsl: string;
  view: ViewMode;
}

export interface StudyBackupPayload {
  version: 1;
  exportedAt: string;
  mastery: Record<string, MasteryLevel>;
  notes: Record<string, string>;
  savedScenes: StudyBackupScene[];
}

export const PROOF_DEPENDENCIES: TheoremEdge[] = [
  {
    from: 'proof-06-implicit',
    to: 'proof-07-inverse',
    note: 'Invertibilità locale applicata a F(x, y) = g(x) - y',
  },
  {
    from: 'proof-01-length',
    to: 'proof-03-gauss-green',
    note: 'Curva rettificabile orientata sul bordo di D',
  },
  {
    from: 'proof-02-integrability',
    to: 'proof-03-gauss-green',
    note: 'Esistenza degli integrali doppi su domini normali',
  },
  {
    from: 'proof-03-gauss-green',
    to: 'proof-04-divergence-2d',
    note: 'Applicazione di Gauss-Green a (-F2, F1)',
  },
  {
    from: 'proof-03-gauss-green',
    to: 'proof-05-stokes-2d',
    note: 'Forma vettoriale della circuitazione nel piano',
  },
  {
    from: 'proof-16-sinc',
    to: 'proof-18-fourier',
    note: 'Valore principale e comportamento asintotico del nucleo',
  },
  {
    from: 'proof-17-riemann',
    to: 'proof-18-fourier',
    note: 'Annullamento del termine oscillante con Phi^±(y)',
  },
  {
    from: 'proof-08-complex-numbers',
    to: 'proof-09-polar-form',
    note: 'Modulo e argomento su C*',
  },
  {
    from: 'proof-09-polar-form',
    to: 'proof-10-euler',
    note: 'Rappresentazione trigonometrica ed esponenziale',
  },
  {
    from: 'proof-10-euler',
    to: 'proof-11-cauchy-riemann',
    note: 'Calcolo complesso in u(x,y) + i v(x,y)',
  },
  {
    from: 'proof-11-cauchy-riemann',
    to: 'proof-12-cauchy-theorem',
    note: 'Olomorfia + Gauss-Green sul contorno',
  },
  {
    from: 'proof-03-gauss-green',
    to: 'proof-12-cauchy-theorem',
    note: 'Integrale di contorno nullo su regione senza poli',
  },
  {
    from: 'proof-12-cauchy-theorem',
    to: 'proof-13-cauchy-formula',
    note: 'Deformazione su piccolo cerchio attorno a z_0',
  },
  {
    from: 'proof-12-cauchy-theorem',
    to: 'proof-14-residues',
    note: 'Tagli T_k e isolamento delle singolarità',
  },
  {
    from: 'proof-13-cauchy-formula',
    to: 'proof-14-residues',
    note: 'Residui di ordine 1 e coefficiente c_{-1}',
  },
  {
    from: 'proof-14-residues',
    to: 'proof-15-jordan',
    note: 'Calcolo di integrali impropri su semicirconferenze',
  },
  {
    from: 'proof-15-jordan',
    to: 'proof-16-sinc',
    note: 'Stima sugli archi nella valutazione di int sin(x)/x',
  },
];

export function migrateStudiedToMastery(
  oldStudiedIds: string[],
  existing: Record<string, MasteryLevel>
): Record<string, MasteryLevel> {
  const next: Record<string, MasteryLevel> = { ...existing };
  for (const id of oldStudiedIds) {
    if (!next[id] || next[id] === 'todo') {
      next[id] = 'mastered';
    }
  }
  return next;
}

export function pickOralExamProof(
  candidates: ProofDefinition[],
  mastery: Record<string, MasteryLevel>,
  rng: () => number = Math.random
): ProofDefinition | null {
  if (candidates.length === 0) return null;
  const weak = candidates.filter((p) => {
    const level = mastery[p.id] ?? 'todo';
    return level === 'todo' || level === 'review';
  });
  const pool =
    weak.length > 0
      ? weak
      : candidates.filter((p) => (mastery[p.id] ?? 'todo') !== 'mastered');
  const finalPool = pool.length > 0 ? pool : candidates;
  const idx = Math.max(0, Math.min(finalPool.length - 1, Math.floor(rng() * finalPool.length)));
  return finalPool[idx];
}

export function serializeStudyBackup(payload: StudyBackupPayload): string {
  return JSON.stringify(payload, null, 2);
}

const VALID_MASTERY = new Set<MasteryLevel>(['todo', 'review', 'almost', 'mastered']);
const VALID_VIEWS = new Set<ViewMode>(['3d', '2d', 'complex']);

export function parseStudyBackup(raw: string): StudyBackupPayload | null {
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || parsed.version !== 1) return null;

    const mastery: Record<string, MasteryLevel> = {};
    if (parsed.mastery && typeof parsed.mastery === 'object') {
      for (const [k, v] of Object.entries(parsed.mastery)) {
        if (typeof v === 'string' && VALID_MASTERY.has(v as MasteryLevel)) {
          mastery[k] = v as MasteryLevel;
        }
      }
    }

    const notes: Record<string, string> = {};
    if (parsed.notes && typeof parsed.notes === 'object') {
      for (const [k, v] of Object.entries(parsed.notes)) {
        if (typeof v === 'string') notes[k] = v;
      }
    }

    const savedScenes: StudyBackupScene[] = [];
    if (Array.isArray(parsed.savedScenes)) {
      for (const item of parsed.savedScenes) {
        if (
          item &&
          typeof item === 'object' &&
          typeof item.id === 'string' &&
          typeof item.name === 'string' &&
          typeof item.dsl === 'string' &&
          typeof item.view === 'string' &&
          VALID_VIEWS.has(item.view as ViewMode)
        ) {
          savedScenes.push({
            id: item.id,
            name: item.name,
            dsl: item.dsl,
            view: item.view as ViewMode,
          });
        }
      }
    }

    return {
      version: 1,
      exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : new Date().toISOString(),
      mastery,
      notes,
      savedScenes,
    };
  } catch {
    return null;
  }
}
