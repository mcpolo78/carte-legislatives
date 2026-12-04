import './carte.scss';
import resultatsUrl from 'url:../../public/data/resultats.json';
import contoursUrl from 'url:../../public/data/contours.geojson';
import departementsUrl from 'url:../../public/data/departements.geojson';
import {
  BLOCS, enListe, formatNombre, formatPct, libelle, normaliser,
  type Bloc, type Circonscription, type Resultats,
} from './donnees';
import { emprise, trouver, type Collection, type Emprise } from './geo';
import type { CarteInteractive } from './carte';

const ZONES: Array<{ id: string; nom: string; prefixes: string[] }> = [
  { id: 'metro', nom: 'France métropolitaine', prefixes: [] },
  { id: 'ZA', nom: 'Guadeloupe', prefixes: ['ZA'] },
  { id: 'ZB', nom: 'Martinique', prefixes: ['ZB'] },
  { id: 'ZC', nom: 'Guyane', prefixes: ['ZC'] },
  { id: 'ZD', nom: 'La Réunion', prefixes: ['ZD'] },
  { id: 'ZM', nom: 'Mayotte', prefixes: ['ZM'] },
  { id: 'ZN', nom: 'Nouvelle-Calédonie', prefixes: ['ZN'] },
  { id: 'ZP', nom: 'Polynésie française', prefixes: ['ZP'] },
  { id: 'autres', nom: 'Autres territoires', prefixes: ['ZS', 'ZW', 'ZX'] },
];
const METROPOLE: Emprise = [-5.3, 41.0, 9.7, 51.15];

const echapper = (s: string): string =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

type Tri = { colonne: 'code' | 'elu' | 'pct' | 'participation'; sens: 1 | -1 };

class CarteLegislatives {
  private racine: HTMLElement;
  private liste: Circonscription[] = [];
  private parCode = new Map<string, Circonscription>();
  private contours?: Collection;
  private carte?: CarteInteractive;
  private selection?: string;
  private tri: Tri = { colonne: 'code', sens: 1 };
  private filtre = '';
  private $ = <T extends HTMLElement>(sel: string): T => this.racine.querySelector<T>(sel)!;

  constructor(racine: HTMLElement) {
    this.racine = racine;
    racine.classList.add('cl');
    racine.innerHTML = `
      <div class="cl-barre">
        <h2 class="cl-titre">Qui a été élu·e dans votre circonscription</h2>
        <div class="cl-bascule" role="group" aria-label="Affichage des résultats">
          <button type="button" data-vue="carte" aria-pressed="true">Carte</button>
          <button type="button" data-vue="tableau" aria-pressed="false">Tableau</button>
        </div>
      </div>
      <form class="cl-recherche" role="search">
        <label for="cl-commune">Votre commune ou code postal</label>
        <div class="cl-champ">
          <input id="cl-commune" name="commune" type="search" autocomplete="off" placeholder="Ex. : Versailles, 13001" required>
          <button type="submit">Chercher</button>
        </div>
        <ul class="cl-propositions" aria-label="Communes trouvées"></ul>
        <p class="cl-message" aria-live="polite"></p>
      </form>
      <div class="cl-vue" data-vue="carte">
        <div class="cl-corps">
          <div class="cl-colonne-carte">
            <div class="cl-carte" role="img" aria-label="Carte de France des circonscriptions colorées selon le bloc de l'élu·e. Les mêmes données sont disponibles dans le tableau.">
              <p class="cl-chargement">Chargement de la carte…</p>
            </div>
            <label class="cl-zone">Territoire
              <select>${ZONES.map((z) => `<option value="${z.id}">${z.nom}</option>`).join('')}</select>
            </label>
          </div>
          <aside class="cl-fiche" aria-live="polite">
            <p class="cl-fiche-vide">Cliquez sur une circonscription ou cherchez votre commune.</p>
          </aside>
        </div>
        <ul class="cl-legende" aria-label="Légende"></ul>
      </div>
      <div class="cl-vue" data-vue="tableau" hidden>
        <label class="cl-filtre">Filtrer le tableau
          <input type="search" placeholder="Département, nom, nuance…">
        </label>
        <div class="cl-defile">
          <table>
            <caption>Résultats des 577 circonscriptions, au tour où l'élu·e a été désigné·e</caption>
            <thead><tr>
              <th scope="col" aria-sort="ascending"><button type="button" data-tri="code">Circonscription</button></th>
              <th scope="col"><button type="button" data-tri="elu">Élu·e</button></th>
              <th scope="col">Nuance</th>
              <th scope="col"><button type="button" data-tri="pct">Score</button></th>
              <th scope="col"><button type="button" data-tri="participation">Participation</button></th>
            </tr></thead>
            <tbody></tbody>
          </table>
        </div>
      </div>
      <p class="cl-source">Source : ministère de l'Intérieur, résultats définitifs des 30 juin et 7 juillet 2024 (data.gouv.fr, Licence Ouverte). Contours : data.gouv.fr.</p>`;
    this.brancher();
    this.charger();
  }

  private async charger(): Promise<void> {
    const [res, geo, departements] = await Promise.all([
      fetch(resultatsUrl).then((r) => r.json() as Promise<Resultats>),
      fetch(contoursUrl).then((r) => r.json() as Promise<Collection>),
      fetch(departementsUrl).then((r) => r.json() as Promise<unknown>),
    ]);
    this.liste = enListe(res);
    this.parCode = new Map(this.liste.map((c) => [c.code, c]));
    for (const f of geo.features) f.properties.bloc = this.parCode.get(f.properties.code)?.elu?.bloc ?? 'autres';
    this.contours = geo;
    this.legende();
    this.tableau();

    const { creerCarte } = await import('./carte');
    const conteneur = this.$('.cl-carte');
    conteneur.textContent = '';
    this.carte = creerCarte({
      conteneur,
      pleinEcran: this.racine,
      contours: geo,
      departements,
      depart: METROPOLE,
      infobulle: (code) => this.infobulle(code),
      auClic: (code) => this.selectionner(code),
    });
  }

  private brancher(): void {
    this.racine.querySelectorAll<HTMLButtonElement>('.cl-bascule button').forEach((b) =>
      b.addEventListener('click', () => this.vue(b.dataset.vue as 'carte' | 'tableau')),
    );
    this.$<HTMLFormElement>('.cl-recherche').addEventListener('submit', (e) => {
      e.preventDefault();
      this.chercher(this.$<HTMLInputElement>('#cl-commune').value);
    });
    this.$<HTMLSelectElement>('.cl-zone select').addEventListener('change', (e) =>
      this.cadrer((e.target as HTMLSelectElement).value),
    );
    this.$<HTMLInputElement>('.cl-filtre input').addEventListener('input', (e) => {
      this.filtre = normaliser((e.target as HTMLInputElement).value);
      this.tableau();
    });
    this.racine.querySelectorAll<HTMLButtonElement>('th button').forEach((b) =>
      b.addEventListener('click', () => {
        const colonne = b.dataset.tri as Tri['colonne'];
        this.tri = { colonne, sens: this.tri.colonne === colonne ? (-this.tri.sens as 1 | -1) : 1 };
        this.tableau();
      }),
    );
    this.$('tbody').addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-code]');
      if (!b) return;
      this.vue('carte');
      this.selectionner(b.dataset.code!, true);
    });
  }

  private vue(nom: 'carte' | 'tableau'): void {
    this.racine.querySelectorAll<HTMLButtonElement>('.cl-bascule button').forEach((b) =>
      b.setAttribute('aria-pressed', String(b.dataset.vue === nom)),
    );
    this.racine.querySelectorAll<HTMLElement>('.cl-vue').forEach((v) => (v.hidden = v.dataset.vue !== nom));
    if (nom === 'carte') this.carte?.redimensionner();
  }

  private cadrer(zone: string): void {
    if (!this.carte || !this.contours) return;
    if (zone === 'metro') return this.carte.cadrer(METROPOLE);
    const prefixes = ZONES.find((z) => z.id === zone)?.prefixes ?? [];
    const entites = this.contours.features.filter((f) => prefixes.some((p) => f.properties.code.startsWith(p)));
    if (entites.length) this.carte.cadrer(emprise(entites));
  }

  /** Contenu de l'infobulle au survol : département, circonscription et élu·e. */
  private infobulle(code: string): string {
    const c = this.parCode.get(code);
    if (!c) return '';
    const elu = c.elu;
    return `<p class="cl-bulle-dep">${echapper(c.dep)}</p>
      <p class="cl-bulle-circo">${echapper(c.circo.toLowerCase().includes('circonscription') ? c.circo : 'Circonscription unique')}</p>
      ${elu ? `<p class="cl-bulle-elu"><span class="cl-pastille" style="background:${BLOCS[elu.bloc].couleur}"></span>${echapper(elu.nom)} <span>${echapper(elu.nuance)} · ${formatPct(elu.pct)}</span></p>` : ''}`;
  }

  private selectionner(code: string, zoomer = false): void {
    const c = this.parCode.get(code);
    if (!c) return;
    this.selection = code;
    this.carte?.surligner(code);
    if (zoomer && this.contours) {
      const f = this.contours.features.find((x) => x.properties.code === code);
      if (f) this.carte?.cadrer(emprise([f]), 9);
    }
    const max = Math.max(...c.candidats.map((x) => x.pct ?? 0), 1);
    this.$('.cl-fiche').innerHTML = `
      <p class="cl-fiche-sur">${c.tour === 1 ? 'Élu·e dès le 1er tour' : 'Résultat du 2nd tour'}</p>
      <h3>${echapper(libelle(c))}</h3>
      <ol class="cl-candidats">
        ${c.candidats.map((x) => `
          <li${x.elu ? ' class="elu"' : ''}>
            <span class="cl-nom">${echapper(x.nom)}${x.elu ? ' <strong>élu·e</strong>' : ''}</span>
            <span class="cl-nuance">${echapper(x.nuance)}</span>
            <span class="cl-pct">${formatPct(x.pct)}</span>
            <span class="cl-barre-pct" aria-hidden="true"><span style="width:${((x.pct ?? 0) / max) * 100}%;background:${BLOCS[x.bloc].couleur}"></span></span>
          </li>`).join('')}
      </ol>
      <p class="cl-participation">Participation : ${formatPct(c.participation)} · ${formatNombre(c.inscrits)} inscrits</p>`;
    this.racine.querySelectorAll('tbody tr').forEach((tr) =>
      tr.classList.toggle('selection', (tr as HTMLElement).dataset.code === code),
    );
  }

  private async chercher(saisie: string): Promise<void> {
    const texte = saisie.trim();
    const propositions = this.$('.cl-propositions');
    const message = this.$('.cl-message');
    propositions.textContent = '';
    if (!texte) return;
    message.textContent = 'Recherche…';
    const parametre = /^\d{5}$/.test(texte) ? `codePostal=${texte}` : `nom=${encodeURIComponent(texte)}`;
    try {
      const reponse = await fetch(`https://geo.api.gouv.fr/communes?${parametre}&fields=nom,code,centre,codeDepartement&boost=population&limit=6`);
      const communes = (await reponse.json()) as Array<{ nom: string; codeDepartement: string; centre?: { coordinates: [number, number] } }>;
      const valides = communes.filter((c) => c.centre);
      if (!valides.length) {
        message.textContent = `Aucune commune trouvée pour « ${texte} ».`;
        return;
      }
      if (valides.length === 1) return this.choisirCommune(valides[0]);
      message.textContent = `${valides.length} communes trouvées, choisissez la vôtre :`;
      for (const c of valides) {
        const li = document.createElement('li');
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = `${c.nom} (${c.codeDepartement})`;
        b.addEventListener('click', () => this.choisirCommune(c));
        li.append(b);
        propositions.append(li);
      }
      propositions.querySelector('button')?.focus();
    } catch {
      message.textContent = 'La recherche de commune est indisponible pour le moment. Utilisez la carte ou le tableau.';
    }
  }

  private choisirCommune(c: { nom: string; centre?: { coordinates: [number, number] } }): void {
    this.$('.cl-propositions').textContent = '';
    const message = this.$('.cl-message');
    const f = this.contours && c.centre ? trouver(this.contours, c.centre.coordinates) : undefined;
    const circo = f && this.parCode.get(f.properties.code);
    if (!circo) {
      message.textContent = `Impossible de situer ${c.nom} sur la carte.`;
      return;
    }
    message.textContent = `Le centre de ${c.nom} se trouve dans : ${libelle(circo)}. Les grandes villes peuvent être partagées entre plusieurs circonscriptions.`;
    this.selectionner(circo.code, true);
  }

  private legende(): void {
    const sieges = new Map<Bloc, number>();
    for (const c of this.liste) if (c.elu) sieges.set(c.elu.bloc, (sieges.get(c.elu.bloc) ?? 0) + 1);
    this.$('.cl-legende').innerHTML = (Object.keys(BLOCS) as Bloc[])
      .map((b) => `<li><span class="cl-pastille" style="background:${BLOCS[b].couleur}"></span>${BLOCS[b].libelle} <strong>${sieges.get(b) ?? 0} sièges</strong></li>`)
      .join('');
  }

  private tableau(): void {
    const { colonne, sens } = this.tri;
    const valeur = (c: Circonscription): string | number =>
      colonne === 'code' ? c.code
        : colonne === 'elu' ? c.elu?.nom ?? ''
          : colonne === 'pct' ? c.elu?.pct ?? 0
            : c.participation ?? 0;
    const lignes = this.liste
      .filter((c) => !this.filtre || normaliser(`${libelle(c)} ${c.elu?.nom ?? ''} ${c.elu?.nuance ?? ''}`).includes(this.filtre))
      .sort((a, b) => {
        const [x, y] = [valeur(a), valeur(b)];
        return (typeof x === 'number' ? x - (y as number) : x.localeCompare(y as string, 'fr')) * sens;
      });
    this.racine.querySelectorAll('th').forEach((th) => {
      const b = th.querySelector('button');
      if (b) th.setAttribute('aria-sort', b.dataset.tri === colonne ? (sens === 1 ? 'ascending' : 'descending') : 'none');
    });
    this.$('tbody').innerHTML = lignes
      .map((c) => `<tr data-code="${c.code}"${c.code === this.selection ? ' class="selection"' : ''}>
        <th scope="row"><button type="button" data-code="${c.code}">${echapper(libelle(c))}</button></th>
        <td>${echapper(c.elu?.nom ?? 'n.c.')}</td>
        <td><span class="cl-pastille" style="background:${BLOCS[c.elu?.bloc ?? 'autres'].couleur}"></span>${echapper(c.elu?.nuance ?? '')}</td>
        <td>${formatPct(c.elu?.pct ?? null)}</td>
        <td>${formatPct(c.participation)}</td>
      </tr>`)
      .join('');
  }
}

/** Monte le widget sur chaque élément [data-carte-legislatives] quand il approche de l'écran. */
function monter(): void {
  const elements = document.querySelectorAll<HTMLElement>('[data-carte-legislatives]');
  const observateur = new IntersectionObserver(
    (entrees) => {
      for (const e of entrees) {
        if (!e.isIntersecting) continue;
        observateur.unobserve(e.target);
        new CarteLegislatives(e.target as HTMLElement);
      }
    },
    { rootMargin: '400px 0px' },
  );
  elements.forEach((el) => observateur.observe(el));
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', monter);
else monter();
