import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'url:maplibre-gl/dist/maplibre-gl-worker.mjs';
import { BLOCS } from './donnees';
import type { Collection, Emprise } from './geo';

// Parcel publie le worker de MapLibre comme un fichier à part : on lui donne son adresse.
maplibregl.setWorkerUrl(workerUrl);

export interface CarteInteractive {
  surligner(code: string): void;
  cadrer(e: Emprise, zoomMax?: number): void;
  redimensionner(): void;
}

export interface OptionsCarte {
  conteneur: HTMLElement;
  /** Élément mis en plein écran (le widget entier, pour garder la fiche et la légende). */
  pleinEcran: HTMLElement;
  contours: Collection;
  departements: unknown;
  depart: Emprise;
  infobulle: (code: string) => string;
  auClic: (code: string) => void;
}

const VIDE = ['==', ['get', 'code'], ''] as maplibregl.FilterSpecification;
const parCode = (code: string) => ['==', ['get', 'code'], code] as maplibregl.FilterSpecification;

/** Carte MapLibre sans fond de plan : seuls les contours des circonscriptions sont dessinés. */
export function creerCarte(o: OptionsCarte): CarteInteractive {
  // Sur écran tactile, deux doigts pour déplacer la carte, sinon la page ne défile plus.
  // À la souris, la molette zoome directement.
  const tactile = window.matchMedia('(pointer: coarse)').matches;
  const carte = new maplibregl.Map({
    container: o.conteneur,
    style: {
      version: 8,
      sources: {},
      layers: [{ id: 'fond', type: 'background', paint: { 'background-color': '#e9eef3' } }],
    },
    bounds: o.depart,
    fitBoundsOptions: { padding: 12 },
    attributionControl: { compact: true, customAttribution: 'Contours et résultats : data.gouv.fr' },
    dragRotate: false,
    pitchWithRotate: false,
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

  const couleur = [
    'match', ['get', 'bloc'],
    ...Object.entries(BLOCS).flatMap(([b, v]) => [b, v.couleur]),
    BLOCS.autres.couleur,
  ] as unknown as maplibregl.ExpressionSpecification;

  carte.on('load', () => {
    carte.addSource('circos', { type: 'geojson', data: o.contours as never, promoteId: 'code' });
    carte.addSource('deps', { type: 'geojson', data: o.departements as never });
    carte.addLayer({
      id: 'circos-fond', type: 'fill', source: 'circos',
      paint: {
        'fill-color': couleur,
        'fill-opacity': ['case', ['boolean', ['feature-state', 'survol'], false], 1, 0.88],
      },
    });
    carte.addLayer({
      id: 'circos-bord', type: 'line', source: 'circos',
      paint: {
        'line-color': '#ffffff',
        'line-opacity': 0.8,
        'line-width': ['interpolate', ['linear'], ['zoom'], 4, 0.25, 8, 1, 11, 1.6],
      },
    });
    carte.addLayer({
      id: 'deps-bord', type: 'line', source: 'deps',
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: {
        'line-color': '#ffffff',
        'line-width': ['interpolate', ['linear'], ['zoom'], 4, 0.9, 8, 2.4, 11, 3.5],
      },
    });
    carte.addLayer({
      id: 'circos-survol', type: 'line', source: 'circos', filter: VIDE,
      paint: { 'line-color': '#ffffff', 'line-width': 2.5 },
    });
    carte.addLayer({
      id: 'circos-selection', type: 'line', source: 'circos', filter: VIDE,
      layout: { 'line-join': 'round' },
      paint: { 'line-color': '#111111', 'line-width': 3 },
    });
  });

  const bulle = new maplibregl.Popup({
    closeButton: false, closeOnClick: false, className: 'cl-bulle', offset: 14, maxWidth: '280px',
  });
  let survol: string | undefined;

  const quitter = () => {
    if (survol !== undefined) carte.setFeatureState({ source: 'circos', id: survol }, { survol: false });
    survol = undefined;
    carte.setFilter('circos-survol', VIDE);
    carte.getCanvas().style.cursor = '';
    bulle.remove();
  };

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
    if (!tactile) bulle.setLngLat(e.lngLat).addTo(carte);
  });
  carte.on('mouseleave', 'circos-fond', quitter);
  carte.on('click', 'circos-fond', (e: maplibregl.MapLayerMouseEvent) => {
    const code = e.features?.[0]?.properties?.code as string | undefined;
    if (code) o.auClic(code);
  });

  return {
    surligner(code) {
      const appliquer = () => carte.setFilter('circos-selection', parCode(code));
      if (carte.getLayer('circos-selection')) appliquer();
      else carte.once('load', appliquer);
    },
    cadrer(e, zoomMax = 7) {
      carte.fitBounds(e, { padding: 24, maxZoom: zoomMax, duration: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 800 });
    },
    redimensionner() {
      carte.resize();
    },
  };
}
