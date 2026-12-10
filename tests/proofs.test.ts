import { describe, expect, it } from 'vitest';
import katex from 'katex';
import { evaluateSceneMeasures } from '../src/engine/dsl/runtime';
import { ALL_PROOFS, PILOT_PROOFS } from '../src/proofs/catalog';
import { EXAM_LABS } from '../src/proofs/labs';

describe('Course Proofs Catalog (All 18 Proofs + 9 Labs)', () => {
  it('lists all 18 proofs and 9 exam labs ready', () => {
    expect(ALL_PROOFS.length).toBe(18);
    expect(PILOT_PROOFS.length).toBe(18);
    expect(EXAM_LABS.length).toBe(9);
  });

  it('renders all KaTeX formulas in all 18 proofs and 5 labs without errors and evaluates live measures', () => {
    for (const proof of [...ALL_PROOFS, ...EXAM_LABS]) {
      expect(proof.steps.length).toBeGreaterThanOrEqual(1);
      expect(() =>
        katex.renderToString(proof.statementLatex, { throwOnError: true, strict: false })
      ).not.toThrow();

      for (const step of proof.steps) {
        for (const f of step.formulasLatex) {
          expect(() =>
            katex.renderToString(f, { throwOnError: true, strict: false })
          ).not.toThrow();
        }
        const measures = evaluateSceneMeasures(step.scene);
        expect(measures.length).toBe(step.scene.measures.length);
        for (const m of measures) {
          expect(m.value, `${proof.id} (${step.title}) measure "${m.label}"`).not.toBe('-');
          expect(m.value, `${proof.id} (${step.title}) measure "${m.label}"`).not.toContain('NaN');
        }
      }
    }
  });

  it('contains zero em-dash characters in UI and proof source files', () => {
    const rawFiles = import.meta.glob('/src/**/*.{ts,tsx}', {
      query: '?raw',
      import: 'default',
      eager: true,
    }) as Record<string, string>;
    const paths = Object.keys(rawFiles);
    expect(paths.length).toBeGreaterThan(20);
    for (const filePath of paths) {
      expect(rawFiles[filePath], `Em dash found in ${filePath}`).not.toContain('\u2014');
    }
  });
});
