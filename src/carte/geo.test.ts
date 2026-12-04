import { describe, expect, it } from 'vitest';
import { contient, emprise, trouver, type Collection, type Entite } from './geo';
import { formatPct, libelle, normaliser } from './donnees';

const carre = (code: string, x: number, trou = false): Entite => ({
  type: 'Feature',
  properties: { code },
  geometry: {
    type: 'Polygon',
    coordinates: [
      [[x, 0], [x + 10, 0], [x + 10, 10], [x, 10], [x, 0]],
      ...(trou ? [[[x + 4, 4], [x + 6, 4], [x + 6, 6], [x + 4, 6], [x + 4, 4]] as [number, number][]] : []),
    ],
  },
});

describe('géométrie', () => {
  it('trouve le polygone qui contient un point', () => {
    const c: Collection = { type: 'FeatureCollection', features: [carre('A', 0), carre('B', 10)] };
    expect(trouver(c, [15, 5])?.properties.code).toBe('B');
    expect(trouver(c, [25, 5])).toBeUndefined();
  });

  it('exclut les trous', () => {
    const f = carre('A', 0, true);
    expect(contient(f.geometry, [5, 5])).toBe(false);
    expect(contient(f.geometry, [2, 2])).toBe(true);
  });

  it('gère les multipolygones et calcule l’emprise', () => {
    const multi: Entite = {
      type: 'Feature',
      properties: { code: 'M' },
      geometry: { type: 'MultiPolygon', coordinates: [carre('', 0).geometry.coordinates, carre('', 20).geometry.coordinates] as never },
    };
    expect(contient(multi.geometry, [25, 5])).toBe(true);
    expect(emprise([multi])).toEqual([0, 0, 30, 10]);
  });
});

describe('formats', () => {
  it('formate les pourcentages à la française', () => {
    expect(formatPct(43.52).replace(/\s/g, ' ')).toBe('43,5 %');
    expect(formatPct(null)).toBe('n.c.');
  });

  it('normalise pour la recherche', () => {
    expect(normaliser('Saint-Étienne')).toBe('saint etienne');
  });

  it('nomme les circonscriptions', () => {
    expect(libelle({ dep: 'Ain', circo: '1ère circonscription' })).toBe('Ain, 1ère circonscription');
    expect(libelle({ dep: 'Saint-Pierre-et-Miquelon', circo: 'Saint-Pierre-et-Miquelon' })).toBe('Saint-Pierre-et-Miquelon');
  });
});
