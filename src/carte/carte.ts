import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'url:maplibre-gl/dist/maplibre-gl-worker.mjs';
import { BLOCS } from './donnees';

// Parcel publie le worker de MapLibre comme un fichier à part : on lui donne son adresse.
maplibregl.setWorkerUrl(workerUrl);
import type { Collection, Emprise } from './geo';

export interface CarteInteractive {
  surligner(code: string): void;
  cadrer(e: Emprise, zoomMax?: number): void;
  redimensionner(): void;
}

/** Carte MapLibre sans fond de plan : seuls les contours des circonscriptions sont dessinés. */
export function creerCarte(
  conteneur: HTMLElement,
  contours: Collection,
  depart: Emprise,
  auClic: (code: string) => void,
): CarteInteractive {
  const carte = new maplibregl.Map({
    container: conteneur,
    style: {
      version: 8,
      sources: {},
      layers: [{ id: 'fond', type: 'background', paint: { 'background-color': '#eef1f4' } }],
    },
    bounds: depart,
    fitBoundsOptions: { padding: 12 },
    attributionControl: { compact: true, customAttribution: 'Contours et résultats : data.gouv.fr' },
    dragRotate: false,
    pitchWithRotate: false,
    cooperativeGestures: true,
    locale: {
      'CooperativeGesturesHandler.WindowsHelpText': 'Utilisez Ctrl + molette pour zoomer',
      'CooperativeGesturesHandler.MacHelpText': 'Utilisez ⌘ + molette pour zoomer',
      'CooperativeGesturesHandler.MobileHelpText': 'Utilisez deux doigts pour déplacer la carte',
    },
  });
  carte.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
  carte.touchZoomRotate.disableRotation();

  const couleur = [
    'match', ['get', 'bloc'],
    ...Object.entries(BLOCS).flatMap(([b, v]) => [b, v.couleur]),
    BLOCS.autres.couleur,
  ] as unknown as maplibregl.ExpressionSpecification;

  let survol: string | number | undefined;
  carte.on('load', () => {
    carte.addSource('circos', { type: 'geojson', data: contours as never, promoteId: 'code' });
    carte.addLayer({
      id: 'circos-fond', type: 'fill', source: 'circos',
      paint: {
        'fill-color': couleur,
        'fill-opacity': ['case', ['boolean', ['feature-state', 'survol'], false], 0.7, 0.92],
      },
    });
    carte.addLayer({
      id: 'circos-bord', type: 'line', source: 'circos',
      paint: { 'line-color': '#ffffff', 'line-width': ['interpolate', ['linear'], ['zoom'], 4, 0.3, 9, 1.2] },
    });
    carte.addLayer({
      id: 'circos-selection', type: 'line', source: 'circos', filter: ['==', ['get', 'code'], ''],
      paint: { 'line-color': '#111111', 'line-width': 3 },
    });
  });

  carte.on('mousemove', 'circos-fond', (e: maplibregl.MapLayerMouseEvent) => {
    const id = e.features?.[0]?.id;
    if (id === survol) return;
    if (survol !== undefined) carte.setFeatureState({ source: 'circos', id: survol }, { survol: false });
    survol = id;
    if (id !== undefined) carte.setFeatureState({ source: 'circos', id }, { survol: true });
    carte.getCanvas().style.cursor = 'pointer';
  });
  carte.on('mouseleave', 'circos-fond', () => {
    if (survol !== undefined) carte.setFeatureState({ source: 'circos', id: survol }, { survol: false });
    survol = undefined;
    carte.getCanvas().style.cursor = '';
  });
  carte.on('click', 'circos-fond', (e: maplibregl.MapLayerMouseEvent) => {
    const code = e.features?.[0]?.properties?.code as string | undefined;
    if (code) auClic(code);
  });

  return {
    surligner(code) {
      const appliquer = () => carte.setFilter('circos-selection', ['==', ['get', 'code'], code]);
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
