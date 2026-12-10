import { describe, expect, it } from 'vitest';
import { DSL_PRESETS } from '../src/engine/dsl/presets';
import { decodeSceneFromHash, encodeSceneToHash } from '../src/engine/dsl/shareUrl';

describe('shareUrl hash encoding', () => {
  it('round-trips UTF-8 DSL scenes including Greek symbols and LaTeX', () => {
    const sample = DSL_PRESETS[5].dsl;
    const hash = encodeSceneToHash(sample);
    expect(hash.startsWith('#scene=')).toBe(true);
    expect(decodeSceneFromHash(hash)).toBe(sample);
    expect(decodeSceneFromHash(hash.slice(1))).toBe(sample);
  });

  it('returns null safely on missing or corrupted hash strings', () => {
    expect(decodeSceneFromHash('')).toBeNull();
    expect(decodeSceneFromHash('#other=abc')).toBeNull();
    expect(decodeSceneFromHash('#scene=***invalid***')).toBeNull();
    expect(decodeSceneFromHash('#scene=a')).toBeNull();
  });
});
