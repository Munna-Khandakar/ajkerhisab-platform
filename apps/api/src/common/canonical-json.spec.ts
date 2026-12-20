import { canonicalJson } from './canonical-json.js';

describe('canonicalJson', () => {
  it('ignores key order and undefined values at every level', () => {
    expect(canonicalJson({ b: 1, a: { d: [1, { z: 1, y: 2 }], c: undefined } })).toBe(
      canonicalJson({ a: { d: [1, { y: 2, z: 1 }] }, b: 1 }),
    );
  });

  it('keeps array order and serializes bigint exactly', () => {
    expect(canonicalJson([2n ** 64n, 1])).toBe('["18446744073709551616",1]');
    expect(canonicalJson([1, 2])).not.toBe(canonicalJson([2, 1]));
  });
});
