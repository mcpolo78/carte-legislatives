import type { Bloc } from './donnees';

/** Ordre des blocs dans l'hémicycle, de gauche à droite. */
export const ORDRE_HEMICYCLE: Bloc[] = ['gauche', 'autres', 'centre', 'droite', 'rn'];

export interface Siege { x: number; y: number; bloc: Bloc }

/**
 * Place les sièges sur `rangs` demi-cercles concentriques, en nombre proportionnel au rayon,
 * puis les attribue aux blocs dans l'ordre, en balayant de gauche à droite.
 * Repère : centre (0, 0), rayon extérieur 1, y vers le haut.
 */
export function hemicycle(sieges: Partial<Record<Bloc, number>>, rangs = 12, rayonInterieur = 0.4): Siege[] {
  const total = ORDRE_HEMICYCLE.reduce((s, b) => s + (sieges[b] ?? 0), 0);
  if (total === 0) return [];
  const rayons = Array.from({ length: rangs }, (_, i) => rayonInterieur + ((1 - rayonInterieur) * i) / Math.max(rangs - 1, 1));
  const somme = rayons.reduce((a, b) => a + b, 0);
  // Répartition au plus fort reste, pour tomber exactement sur le total.
  const brut = rayons.map((r) => (total * r) / somme);
  const parRang = brut.map(Math.floor);
  let reste = total - parRang.reduce((a, b) => a + b, 0);
  for (const i of brut.map((v, i) => [v - Math.floor(v), i]).sort((a, b) => b[0] - a[0]).map(([, i]) => i)) {
    if (reste-- <= 0) break;
    parRang[i]++;
  }
  const points: Array<{ x: number; y: number; angle: number; r: number }> = [];
  rayons.forEach((r, i) => {
    const n = parRang[i];
    for (let k = 0; k < n; k++) {
      const angle = n === 1 ? Math.PI / 2 : Math.PI - (Math.PI * k) / (n - 1);
      points.push({ x: r * Math.cos(angle), y: r * Math.sin(angle), angle, r });
    }
  });
  points.sort((a, b) => b.angle - a.angle || a.r - b.r);
  const blocs = ORDRE_HEMICYCLE.flatMap((b) => Array<Bloc>(sieges[b] ?? 0).fill(b));
  return points.map((p, i) => ({ x: p.x, y: p.y, bloc: blocs[i] }));
}
