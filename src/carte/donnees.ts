export type Bloc = 'gauche' | 'centre' | 'droite' | 'rn' | 'autres';

export interface Candidat {
  nom: string;
  nuance: string;
  bloc: Bloc;
  voix: number;
  pct: number | null;
  elu: boolean;
}

export interface Circonscription {
  code: string;
  dep: string;
  circo: string;
  tour: 1 | 2;
  inscrits: number;
  participation: number | null;
  elu: Candidat | null;
  candidats: Candidat[];
}

export interface Resultats {
  source: string;
  circonscriptions: Record<string, Omit<Circonscription, 'code'>>;
}

export const BLOCS: Record<Bloc, { libelle: string; couleur: string }> = {
  gauche: { libelle: 'Gauche (dont Nouveau Front populaire)', couleur: '#c2185b' },
  centre: { libelle: 'Ensemble et centre', couleur: '#f0a500' },
  droite: { libelle: 'Droite (LR, divers droite)', couleur: '#3d7dd8' },
  rn: { libelle: 'RN et alliés, extrême droite', couleur: '#1b2a4e' },
  autres: { libelle: 'Autres (régionalistes, divers)', couleur: '#9aa0a6' },
};

const nombre = new Intl.NumberFormat('fr-FR');
const decimal = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

export const formatNombre = (n: number): string => nombre.format(n);
export const formatPct = (n: number | null): string => (n === null ? 'n.c.' : `${decimal.format(n)} %`);

/** Nom lisible d'une circonscription : « Ain, 1ère circonscription ». */
export function libelle(c: Pick<Circonscription, 'dep' | 'circo'>): string {
  return c.circo.toLowerCase().includes('circonscription') ? `${c.dep}, ${c.circo}` : c.circo;
}

export function enListe(r: Resultats): Circonscription[] {
  return Object.entries(r.circonscriptions)
    .map(([code, c]) => ({ code, ...c }))
    .sort((a, b) => a.code.localeCompare(b.code));
}

/** Pour la recherche : minuscules, sans accents ni tirets. */
export function normaliser(texte: string): string {
  return texte
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[-'’]/g, ' ')
    .toLowerCase()
    .trim();
}
