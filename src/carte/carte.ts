import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'url:maplibre-gl/dist/maplibre-gl-worker.mjs';
import type { Bloc } from './donnees';
import type { Collection, Emprise } from './geo';

// Parcel publie le worker de MapLibre comme un fichier à part : on lui donne son adresse.
maplibregl.setWorkerUrl(workerUrl);

/** Couleurs lues dans les variables CSS du widget, pour suivre le thème clair ou sombre. */
export interface Theme {
  fond: string;
  trait: string;
  selection: string;
  blocs: Record<Bloc, string>;
}

export interface CarteInteractive {
  surligner(code: string): void;
  cadrer(e: Emprise, zoomMax?: number): void;
  redimensionner(): void;
  /** Met un bloc en valeur ('' pour tout afficher). */
  focaliser(bloc: Bloc | ''): void;
  appliquerTheme(t: Theme): void;
}

export interface OptionsCarte {
  conteneur: HTMLElement;
  /** Conteneur de l'encart Île-de-France (masqué en CSS sur petit écran). */
  encart: HTMLElement;
  /** Élément mis en plein écran (le widget entier, pour garder la fiche et la légende). */
  pleinEcran: HTMLElement;
  contours: Collection;
  departements: unknown;
  depart: Emprise;
  theme: Theme;
  infobulle: (code: string) => string;
  auClic: (code: string) => void;
  auChargement: () => void;
}

const ILE_DE_FRANCE: Emprise = [1.85, 48.55, 2.85, 49.15];
const VIDE = ['==', ['get', 'code'], ''] as maplibregl.FilterSpecification;
const parCode = (code: string) => ['==', ['get', 'code'], code] as maplibregl.FilterSpecification;
const sansAnimation = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function couleur(t: Theme): maplibregl.ExpressionSpecification {
  return ['match', ['get', 'bloc'], ...Object.entries(t.blocs).flat(), t.blocs.autres] as never;
}

/**
 * Opacité du remplissage : plus pâle quand la victoire est serrée (écart en points avec le 2e),
 * très atténuée hors du bloc mis en valeur, pleine au survol.
 */
function opacite(focus: Bloc | ''): maplibregl.ExpressionSpecification {
  const marge = ['interpolate', ['linear'], ['get', 'marge'], 0, 0.42, 8, 0.7, 20, 0.92, 35, 1];
  const bloc = focus === '' ? 1 : ['case', ['==', ['get', 'bloc'], focus], 1, 0.1];
  return ['case', ['boolean', ['feature-state', 'survol'], false], 1, ['*', marge, bloc]] as never;
}

function nouvelleCarte(conteneur: HTMLElement, bounds: Emprise, t: Theme, extra: Partial<maplibregl.MapOptions>) {
  return new maplibregl.Map({
    container: conteneur,
    style: { version: 8, sources: {}, layers: [{ id: 'fond', type: 'background', paint: { 'background-color': t.fond } }] },
    bounds,
    fitBoundsOptions: { padding: 12 },
    dragRotate: false,
    pitchWithRotate: false,
    ...extra,
  });
}

function ajouterCouches(carte: maplibregl.Map, o: OptionsCarte, t: Theme, focus: Bloc | '') {
  carte.addSource('circos', { type: 'geojson', data: o.contours as never, promoteId: 'code' });
  carte.addSource('deps', { type: 'geojson', data: o.departements as never });
  carte.addLayer({
    id: 'circos-fond', type: 'fill', source: 'circos',
    paint: { 'fill-color': couleur(t), 'fill-opacity': opacite(focus) },
  });
  carte.addLayer({
    id: 'circos-bord', type: 'line', source: 'circos',
    paint: {
      'line-color': t.trait, 'line-opacity': 0.75,
      'line-width': ['interpolate', ['linear'], ['zoom'], 4, 0.25, 8, 1, 11, 1.6],
    },
  });
  carte.addLayer({
    id: 'deps-bord', type: 'line', source: 'deps',
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: { 'line-color': t.trait, 'line-width': ['interpolate', ['linear'], ['zoom'], 4, 0.9, 8, 2.4, 11, 3.5] },
  });
  carte.addLayer({ id: 'circos-survol', type: 'line', source: 'circos', filter: VIDE, paint: { 'line-color': t.trait, 'line-width': 2.5 } });
  carte.addLayer({
    id: 'circos-selection', type: 'line', source: 'circos', filter: VIDE,
    layout: { 'line-join': 'round' }, paint: { 'line-color': t.selection, 'line-width': 3 },
  });
}

/** Survol (infobulle, contour) et clic, communs à la carte principale et à l'encart. */
function brancherSurvol(carte: maplibregl.Map, o: OptionsCarte, avecBulle: boolean, auClic: (code: string) => void) {
  const bulle = new maplibregl.Popup({ closeButton: false, closeOnClick: false, className: 'cl-bulle', offset: 14, maxWidth: '280px' });
  let survol: string | undefined;
  carte.on('mousemove', 'circos-fond', (e: maplibregl.MapLayerMouseEvent) => {
    const code = e.features?.[0]?.properties?.code as string | undefined;
    if (!code) return;
    if (code !== survol) {
      if (survol !== undefined) carte.setFeatureState({ source: 'circos', id: survol }, { survol: false });
      survol = code;
      carte.setFeatureState({ source: 'circos', id: code }, { survol: true });
      carte.setFilter('circos-survol', parCode(code));
      bulle.setHTML(o.infobulle(code));
      carte.getCanvas().style.cursor = 'pointer';
    }
    if (avecBulle) bulle.setLngLat(e.lngLat).addTo(carte);
  });
  carte.on('mouseleave', 'circos-fond', () => {
    if (survol !== undefined) carte.setFeatureState({ source: 'circos', id: survol }, { survol: false });
    survol = undefined;
    carte.setFilter('circos-survol', VIDE);
    carte.getCanvas().style.cursor = '';
    bulle.remove();
  });
  carte.on('click', 'circos-fond', (e: maplibregl.MapLayerMouseEvent) => {
    const code = e.features?.[0]?.properties?.code as string | undefined;
    if (code) auClic(code);
  });
}

/** Carte MapLibre sans fond de plan : seuls les contours des circonscriptions sont dessinés. */
export function creerCarte(o: OptionsCarte): CarteInteractive {
  // Sur écran tactile, deux doigts pour déplacer la carte, sinon la page ne défile plus.
  // À la souris, la molette zoome directement.
  const tactile = window.matchMedia('(pointer: coarse)').matches;
  let theme = o.theme;
  let focus: Bloc | '' = '';
  let selection = '';

  const carte = nouvelleCarte(o.conteneur, o.depart, theme, {
    attributionControl: { compact: true, customAttribution: 'Contours et résultats : data.gouv.fr' },
    cooperativeGestures: tactile,
    locale: {
      'CooperativeGesturesHandler.MobileHelpText': 'Utilisez deux doigts pour déplacer la carte',
      'NavigationControl.ZoomIn': 'Zoomer',
      'NavigationControl.ZoomOut': 'Dézoomer',
      'FullscreenControl.Enter': 'Afficher en plein écran',
      'FullscreenControl.Exit': 'Quitter le plein écran',
    },
  });
  carte.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
  carte.addControl(new maplibregl.FullscreenControl({ container: o.pleinEcran }), 'top-right');
  carte.touchZoomRotate.disableRotation();

  // Encart Île-de-France : une petite carte fixe, où Paris et la petite couronne sont lisibles.
  const encart = nouvelleCarte(o.encart, ILE_DE_FRANCE, theme, {
    // Interactive pour recevoir le survol et le clic, mais figée : ni déplacement ni zoom.
    dragPan: false, scrollZoom: false, boxZoom: false, doubleClickZoom: false,
    keyboard: false, touchZoomRotate: false, touchPitch: false,
    attributionControl: false,
    fitBoundsOptions: { padding: 4 },
  });

  const cartes = [carte, encart];
  const pret = (m: maplibregl.Map, f: () => void) => (m.getLayer('circos-fond') ? f() : m.once('load', f));

  carte.on('load', () => {
    ajouterCouches(carte, o, theme, focus);
    // Attend le premier rendu complet des contours pour lancer l'animation d'entrée.
    carte.once('idle', o.auChargement);
  });
  encart.on('load', () => ajouterCouches(encart, o, theme, focus));
  brancherSurvol(carte, o, !tactile, o.auClic);
  // Pas d'infobulle dans l'encart, trop petit : le contour suffit.
  brancherSurvol(encart, o, false, (code) => {
    o.auClic(code);
    carte.fitBounds(ILE_DE_FRANCE, { padding: 16, duration: sansAnimation() ? 0 : 800 });
  });
  // L'encart ne sert plus quand on a déjà zoomé.
  const cadreEncart = o.encart.parentElement ?? o.encart;
  carte.on('zoom', () => cadreEncart.classList.toggle('cl-encart-cache', carte.getZoom() > 7.2));

  return {
    surligner(code) {
      selection = code;
      for (const m of cartes) pret(m, () => m.setFilter('circos-selection', parCode(selection)));
    },
    cadrer(e, zoomMax = 7) {
      carte.fitBounds(e, { padding: 24, maxZoom: zoomMax, duration: sansAnimation() ? 0 : 800 });
    },
    redimensionner() {
      for (const m of cartes) m.resize();
    },
    focaliser(bloc) {
      focus = bloc;
      for (const m of cartes) pret(m, () => m.setPaintProperty('circos-fond', 'fill-opacity', opacite(focus)));
    },
    appliquerTheme(t) {
      theme = t;
      for (const m of cartes) {
        pret(m, () => {
          m.setPaintProperty('fond', 'background-color', t.fond);
          m.setPaintProperty('circos-fond', 'fill-color', couleur(t));
          for (const id of ['circos-bord', 'deps-bord', 'circos-survol']) m.setPaintProperty(id, 'line-color', t.trait);
          m.setPaintProperty('circos-selection', 'line-color', t.selection);
        });
      }
    },
  };
}
