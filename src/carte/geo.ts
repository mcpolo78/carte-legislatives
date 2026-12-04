export type Position = [number, number];
type Anneau = Position[];
type Polygone = Anneau[];

export interface Geometrie {
  type: 'Polygon' | 'MultiPolygon';
  coordinates: Polygone | Polygone[];
}

export interface Entite {
  type: 'Feature';
  properties: { code: string; bloc?: string; marge?: number };
  geometry: Geometrie;
}

export interface Collection {
  type: 'FeatureCollection';
  features: Entite[];
}

export type Emprise = [number, number, number, number];

function polygones(g: Geometrie): Polygone[] {
  return g.type === 'Polygon' ? [g.coordinates as Polygone] : (g.coordinates as Polygone[]);
}

/** Lancer de rayon : le point est-il dans l'anneau ? */
function dansAnneau([x, y]: Position, anneau: Anneau): boolean {
  let dedans = false;
  for (let i = 0, j = anneau.length - 1; i < anneau.length; j = i++) {
    const [xi, yi] = anneau[i];
    const [xj, yj] = anneau[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) dedans = !dedans;
  }
  return dedans;
}

export function contient(g: Geometrie, point: Position): boolean {
  return polygones(g).some(([exterieur, ...trous]) =>
    dansAnneau(point, exterieur) && !trous.some((t) => dansAnneau(point, t)),
  );
}

export function trouver(collection: Collection, point: Position): Entite | undefined {
  return collection.features.find((f) => contient(f.geometry, point));
}

export function emprise(entites: Entite[]): Emprise {
  let [o, s, e, n] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const f of entites) {
    for (const poly of polygones(f.geometry)) {
      for (const [x, y] of poly[0]) {
        o = Math.min(o, x); s = Math.min(s, y);
        e = Math.max(e, x); n = Math.max(n, y);
      }
    }
  }
  return [o, s, e, n];
}
