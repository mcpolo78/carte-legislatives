import { describe, expect, it } from 'vitest';
import { hemicycle } from './hemicycle';

describe('hemicycle', () => {
  const sieges = { gauche: 193, centre: 165, rn: 143, droite: 66, autres: 10 };

  it('place exactement un point par siège', () => {
    expect(hemicycle(sieges)).toHaveLength(577);
  });

  it('met la gauche à gauche et le RN à droite', () => {
    const s = hemicycle(sieges);
    const moyenne = (b: string) => {
      const xs = s.filter((p) => p.bloc === b).map((p) => p.x);
      return xs.reduce((a, x) => a + x, 0) / xs.length;
    };
    expect(moyenne('gauche')).toBeLessThan(moyenne('centre'));
    expect(moyenne('centre')).toBeLessThan(moyenne('rn'));
  });

  it('reste dans le demi-disque de rayon 1', () => {
    for (const p of hemicycle(sieges)) {
      expect(p.y).toBeGreaterThanOrEqual(-1e-9);
      expect(Math.hypot(p.x, p.y)).toBeLessThanOrEqual(1 + 1e-9);
    }
  });

  it('renvoie une liste vide sans siège', () => {
    expect(hemicycle({})).toEqual([]);
  });
});
