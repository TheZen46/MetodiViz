import { describe, expect, it } from 'vitest';
import { ALL_PROOFS } from '../src/proofs/catalog';
import {
  PROOF_DEPENDENCIES,
  migrateStudiedToMastery,
  parseStudyBackup,
  pickOralExamProof,
  serializeStudyBackup,
} from '../src/proofs/studyModel';

describe('studyModel oral preparation, dependency graph & backup', () => {
  it('links valid proof IDs in PROOF_DEPENDENCIES', () => {
    const validIds = new Set(ALL_PROOFS.map((p) => p.id));
    expect(PROOF_DEPENDENCIES.length).toBeGreaterThanOrEqual(14);
    for (const edge of PROOF_DEPENDENCIES) {
      expect(validIds.has(edge.from), `Missing edge.from ${edge.from}`).toBe(true);
      expect(validIds.has(edge.to), `Missing edge.to ${edge.to}`).toBe(true);
      expect(edge.note.trim().length).toBeGreaterThan(5);
    }
  });

  it('migrates legacy studied IDs cleanly and prioritizes weak proofs in oral draw', () => {
    const mastery = migrateStudiedToMastery(['proof-01-length'], {
      'proof-02-integrability': 'review',
    });
    expect(mastery['proof-01-length']).toBe('mastered');
    expect(mastery['proof-02-integrability']).toBe('review');

    const picked = pickOralExamProof(
      [ALL_PROOFS[0], ALL_PROOFS[1], ALL_PROOFS[2]],
      {
        [ALL_PROOFS[0].id]: 'mastered',
        [ALL_PROOFS[1].id]: 'review',
        [ALL_PROOFS[2].id]: 'mastered',
      },
      () => 0
    );
    expect(picked?.id).toBe(ALL_PROOFS[1].id);
  });

  it('serializes and validates JSON study backup safely', () => {
    const raw = serializeStudyBackup({
      version: 1,
      exportedAt: '2026-12-10T12:00:00.000Z',
      mastery: { 'proof-01-length': 'mastered' },
      notes: { 'proof-01-length': 'Attenzione alla disuguaglianza triangolare' },
      savedScenes: [{ id: 's1', name: 'Test', dsl: 'view: 2d', view: '2d' }],
    });
    const parsed = parseStudyBackup(raw);
    expect(parsed).not.toBeNull();
    expect(parsed?.mastery['proof-01-length']).toBe('mastered');
    expect(parsed?.notes['proof-01-length']).toContain('triangolare');
    expect(parsed?.savedScenes.length).toBe(1);

    expect(parseStudyBackup('{"version":2}')).toBeNull();
    expect(parseStudyBackup('not json')).toBeNull();
  });
});
