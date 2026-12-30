/**
 * GlobeViewport.tsx
 * Interactive Dual 3D Orbital WebGL Globe & High-Zoom 2D NASA GIBS Field GIS Map.
 * Renders inside `#globe-container`.
 *
 * Capabilities:
 * - 3D Orbital Globe: MapLibre GL globe projection (OrbitalSatelliteGlobe) with Esri World
 *   Imagery, Esri boundaries & places labels that appear country -> state -> district -> town
 *   as you zoom, and the active NASA GIBS WMTS layer overlaid with adjustable opacity.
 * - Compact right-edge map controls: 3D / 2D, live zoom readout, zoom in/out, target locate,
 *   and full orbit reset.
 * - Floating HUD Color-Scale Legend: Active satellite sensor name, continuous color
 *   gradient bar with min/max scientific units, and layer glow/opacity slider (20%-100%).
 * - 2D Field GIS: Leaflet / react-leaflet high-zoom satellite imagery overlaid with live
 *   NASA GIBS WMTS raster tiles (maxNativeZoom + maxZoom 18 for crisp upscaling), reference
 *   boundaries, and 5 interactive warning/hazard markers + impact radius circles + polyline tracks.
 * - Bottom map dock: horizontal hazard filters, NASA satellite layers, and basemap selection.
 */
import {
  Component,
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type ErrorInfo,
  type MouseEvent,
  type ReactNode,
} from "react";
import {
  Globe as GlobeIcon,
  Map as MapIcon,
  Layers,
  Radar,
  Radio,
  Plus,
  Minus,
  Crosshair,
  Flame,
  Wind,
  Activity,
  TriangleAlert as AlertTriangle,
  Eye,
  EyeOff,
  Compass,
  Satellite,
  Mountain,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { MAP_LAYERS, type AgroTelemetry, type MapLayer } from "@/types/agroSpace";
import {
  GIBS_LAYER_CONFIG,
  SATELLITE_LAYERS_CONFIG,
  type SatelliteLayerMeta,
} from "@/services/gibsLayers";
import { toast } from "sonner";
import {
  MapLayerSwitcher,
  type BasemapStyle,
  type SubOptionId,
} from "@/components/map/MapLayerSwitcher";
import { LayerInfoModal } from "@/components/hud/LayerInfoModal";
import { DynamicColorScaleBar } from "@/components/hud/DynamicColorScaleBar";
import { MeteorologicalCanvasOverlay } from "@/components/hud/MeteorologicalCanvasOverlay";
import {
  fetchMeteorologicalForecast,
  generateDeterministicForecast,
  type MeteorologicalForecast,
} from "@/services/meteorologicalService";
import { useLanguage } from "@/context/LanguageContext";
import type {
  OrbitalGlobeApi,
  OrbitalGlobeMarker,
  OrbitalSatelliteGlobeProps,
} from "@/components/globe/OrbitalSatelliteGlobe";
import {
  GLOBE_DEFAULT_ZOOM,
  GLOBE_FLY_TO_MIN_ZOOM,
  GLOBE_MAX_ZOOM,
  GLOBE_MIN_ZOOM,
  clampGlobeZoom,
  flatnessForZoom,
  formatAltitude,
  orbitalStageForZoom,
  projectionModeForZoom,
} from "@/lib/orbitalZoom";
import { globeLabelsTileUrl } from "@/components/globe/globeTiles";
import {
  filterRegionLabelsForZoom,
  labelToneForBasemap,
  type ZoomFilteredRegionLabel,
} from "@/lib/regionLabels";
import type { ZoomEarthLayerId } from "@/types/zoomEarthLayers";
import { LocalizedText } from "@/components/i18n/LocalizedText";
import { sharedWebGLContextManager } from "@/lib/webglContextManager";

export { GIBS_LAYER_CONFIG, SATELLITE_LAYERS_CONFIG };
export const TELEMETRY_TABS = MAP_LAYERS;

interface LeafletMapInstance {
  getCenter?: () => { lat: number; lng: number };
  panTo: (coords: [number, number], options?: { animate?: boolean }) => void;
  flyTo?: (
    coords: [number, number],
    zoom?: number,
    options?: { animate?: boolean; duration?: number },
  ) => void;
  zoomIn?: (delta?: number, options?: { animate?: boolean }) => void;
  zoomOut?: (delta?: number, options?: { animate?: boolean }) => void;
  setZoom?: (zoom: number, options?: { animate?: boolean }) => void;
  getZoom?: () => number;
  getPane?: (name: string) => HTMLElement | undefined;
  createPane?: (name: string, container?: HTMLElement) => HTMLElement;
  latLngToContainerPoint?: (coords: [number, number]) => { x: number; y: number };
  getSize?: () => { x: number; y: number };
  fitBounds?: (
    bounds: [[number, number], [number, number]] | [number, number][],
    options?: { padding?: [number, number]; maxZoom?: number },
  ) => void;
  invalidateSize?: (options?: boolean | { animate?: boolean; pan?: boolean }) => void;
}

/**
 * A Leaflet map stays referenced after its <MapContainer> unmounts (e.g. switching to 3D).
 * Calling invalidateSize/flyTo on that removed map reads `_leaflet_pos` of a deleted pane
 * and throws, blanking the page. Only touch maps whose panes and container still exist.
 */
function isLeafletMapAlive(map: LeafletMapInstance | null | undefined): map is LeafletMapInstance {
  if (!map) return false;
  const internal = map as unknown as {
    _mapPane?: HTMLElement;
    _container?: HTMLElement;
    _loaded?: boolean;
  };
  return Boolean(internal._mapPane && internal._loaded && internal._container?.isConnected);
}

function safeInvalidateSize(map: LeafletMapInstance | null | undefined) {
  if (!isLeafletMapAlive(map) || typeof map.invalidateSize !== "function") return;
  try {
    map.invalidateSize({ animate: false });
  } catch {
    // map was torn down between the check and the call
  }
}

interface LeafletBundle {
  MapContainer: ComponentType<{
    center: [number, number];
    zoom: number;
    minZoom?: number;
    maxZoom?: number;
    attributionControl?: boolean;
    scrollWheelZoom?: boolean;
    style?: React.CSSProperties;
    children: ReactNode;
  }>;
  TileLayer: ComponentType<{
    url: string;
    pane?: string;
    maxZoom?: number;
    maxNativeZoom?: number;
    opacity?: number;
    zIndex?: number;
    attribution?: string;
    eventHandlers?: {
      loading?: () => void;
      load?: () => void;
    };
  }>;
  Marker: ComponentType<{
    position: [number, number];
    pane?: string;
    interactive?: boolean;
    icon?: unknown;
    draggable?: boolean;
    eventHandlers?: {
      dragend?: (e: { target: { getLatLng: () => { lat: number; lng: number } } }) => void;
    };
    children?: ReactNode;
  }>;
  Circle: ComponentType<{
    center: [number, number];
    radius: number;
    pathOptions?: {
      color?: string;
      fillColor?: string;
      fillOpacity?: number;
      weight?: number;
      dashArray?: string;
    };
    children?: ReactNode;
  }>;
  Polyline: ComponentType<{
    positions: [number, number][];
    pathOptions?: {
      color?: string;
      weight?: number;
      dashArray?: string;
      opacity?: number;
      className?: string;
    };
    children?: ReactNode;
  }>;
  Popup: ComponentType<{
    className?: string;
    children?: ReactNode;
  }>;
  useMap: () => LeafletMapInstance;
  useMapEvents: (handlers: {
    click?: (e: { latlng?: { lat: number; lng: number } }) => void;
    zoomend?: (e: { target: { getZoom: () => number } }) => void;
    moveend?: (e: { target: { getCenter?: () => { lat: number; lng: number } } }) => void;
  }) => void;
  L: {
    DivIcon: new (options: {
      className?: string;
      html?: string;
      iconSize?: [number, number];
      iconAnchor?: [number, number];
    }) => unknown;
  };
}

/** Safe Error Boundary for 3D WebGL Globe to catch GPU context creation errors */
class SafeGlobeErrorBoundary extends Component<
  {
    fallback: ReactNode;
    children: ReactNode;
    onFailure?: () => void;
  },
  { hasError: boolean }
> {
  constructor(props: { fallback: ReactNode; children: ReactNode; onFailure?: () => void }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }

  override componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    console.warn(
      "3D WebGL Globe failed to render, auto-reverting to 2D GIS map:",
      error,
      errorInfo,
    );
    this.props.onFailure?.();
  }

  override render(): ReactNode {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}

const LAYER_TONE: Record<MapLayer, string> = {
  NDVI: "var(--emerald)",
  EVI: "var(--emerald)",
  LAI: "var(--emerald)",
  "ECOSTRESS ESI": "var(--amber)",
  "SMAP Moisture": "var(--cyan)",
  "GPM Rain": "var(--cyan)",
  "FIRMS Fires": "var(--crimson)",
  "Smoke AOD": "var(--amber)",
};

const LON_TICKS = [-150, -120, -90, -60, -30, 0, 30, 60, 90, 120, 150];
const LAT_TICKS = [60, 30, 0, -30, -60];
const toX = (lon: number) => ((lon + 180) / 360) * 100;
const toY = (lat: number) => ((90 - lat) / 180) * 100;

interface GlobeHtmlMarkerItem {
  id: string;
  lat: number;
  lng: number;
  priority: number;
  html: string;
}

/* ---------------- 3D SLEEK CIRCULAR HAZARD MARKERS WITH INTERACTIVE HOVER TOOLTIPS ---------------- */
function renderCyclone3DMarker(metricText = "CYCLONE TRACK • 115 km/h"): string {
  const safeMetric = escapeHtml(metricText);
  return `
    <div class="group relative flex items-center justify-center cursor-pointer select-none" style="transform:translate(-50%,-50%); width:46px; height:46px;">
      <div style="position:absolute; inset:2px; border-radius:var(--radius-full); border:1.5px dashed rgba(239,68,68,0.75); box-shadow:0 0 12px rgba(239,68,68,0.3); pointer-events:none;"></div>
      <div style="position:absolute; inset:5px; border-radius:var(--radius-full); border:1.5px solid #ef4444; animation:radarPulse 2.4s cubic-bezier(0.2,0.8,0.4,1) infinite; pointer-events:none;"></div>
      <div style="position:relative; width:28px; height:28px; border-radius:var(--radius-full); background:#090D16; border:2px solid #EF4444; box-shadow:0 0 16px rgba(239,68,68,0.7), inset 0 0 6px rgba(239,68,68,0.4); display:flex; align-items:center; justify-content:center;">
        <svg class="animate-spin-slow" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="url(#cycloneGrad3D)" stroke-width="2.2" stroke-linecap="round">
          <defs>
            <linearGradient id="cycloneGrad3D" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stop-color="#C084FC"/>
              <stop offset="100%" stop-color="#38BDF8"/>
            </linearGradient>
          </defs>
          <path d="M12 2a10 10 0 0 1 7.07 17.07M12 22a10 10 0 0 1-7.07-17.07M12 6a6 6 0 0 1 4.24 10.24M12 18a6 6 0 0 1-4.24-10.24M12 10a2 2 0 1 1 0 4 2 2 0 0 1 0-4z"/>
        </svg>
      </div>
      <div class="hazard-tooltip pointer-events-none opacity-0 group-hover:opacity-100 transition-all duration-200" style="position:absolute; bottom:calc(100% + 4px); left:50%; transform:translateX(-50%); white-space:nowrap; z-index:70;">
        <div style="display:flex; align-items:center; gap:5px; padding:3px 8px; border-radius:var(--radius-sm); background:rgba(9,13,22,0.95); border:1px solid #EF4444; color:var(--text-primary); font-family:var(--font-mono); font-size:12px; font-weight:700; box-shadow:0 0 16px rgba(239,68,68,0.6), 0 4px 14px rgba(0,0,0,0.9); backdrop-filter:blur(8px);">
          <span style="display:inline-block; width:6px; height:6px; border-radius:var(--radius-full); background:#EF4444; box-shadow:0 0 6px #EF4444;"></span>
          <span>${safeMetric}</span>
        </div>
      </div>
    </div>
  `;
}

function renderFire3DMarker(metricText = "FIRMS FIRE • 42 MW"): string {
  const safeMetric = escapeHtml(metricText);
  return `
    <div class="group relative flex items-center justify-center cursor-pointer select-none" style="transform:translate(-50%,-50%); width:44px; height:44px;">
      <div style="position:absolute; inset:2px; border-radius:var(--radius-full); border:1.5px dashed rgba(245,158,11,0.75); box-shadow:0 0 12px rgba(245,158,11,0.3); pointer-events:none;"></div>
      <div style="position:absolute; inset:5px; border-radius:var(--radius-full); border:1.5px solid #F59E0B; animation:radarPulse 2.4s cubic-bezier(0.2,0.8,0.4,1) infinite; pointer-events:none;"></div>
      <div style="position:relative; width:26px; height:26px; border-radius:var(--radius-full); background:#090D16; border:2px solid #F59E0B; box-shadow:0 0 14px rgba(245,158,11,0.7), inset 0 0 6px rgba(245,158,11,0.4); display:flex; align-items:center; justify-content:center;">
        <svg class="animate-flame-flicker" viewBox="0 0 24 24" width="15" height="15" fill="url(#fireGrad3D)">
          <defs>
            <linearGradient id="fireGrad3D" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stop-color="#FDE047"/>
              <stop offset="50%" stop-color="#F59E0B"/>
              <stop offset="100%" stop-color="#EF4444"/>
            </linearGradient>
          </defs>
          <path d="M12 2c.5 2.5 2 4.5 3.5 6 1.8 1.8 2.5 3.6 2.5 5.5A7.5 7.5 0 0 1 10.5 21a7.5 7.5 0 0 1-7.5-7.5c0-3.3 2.5-6.2 5-8 0 2.5 1.5 4 3 5 0-3 1-6.5 1-8.5z"/>
        </svg>
      </div>
      <div class="hazard-tooltip pointer-events-none opacity-0 group-hover:opacity-100 transition-all duration-200" style="position:absolute; bottom:calc(100% + 4px); left:50%; transform:translateX(-50%); white-space:nowrap; z-index:70;">
        <div style="display:flex; align-items:center; gap:5px; padding:3px 8px; border-radius:var(--radius-sm); background:rgba(9,13,22,0.95); border:1px solid #F59E0B; color:var(--text-primary); font-family:var(--font-mono); font-size:12px; font-weight:700; box-shadow:0 0 16px rgba(245,158,11,0.6), 0 4px 14px rgba(0,0,0,0.9); backdrop-filter:blur(8px);">
          <span style="display:inline-block; width:6px; height:6px; border-radius:var(--radius-full); background:#F59E0B; box-shadow:0 0 6px #F59E0B;"></span>
          <span>${safeMetric}</span>
        </div>
      </div>
    </div>
  `;
}

function renderSeismic3DMarker(metricText = "USGS EPICENTER • M4.6"): string {
  const safeMetric = escapeHtml(metricText);
  return `
    <div class="group relative flex items-center justify-center cursor-pointer select-none" style="transform:translate(-50%,-50%); width:44px; height:44px;">
      <div style="position:absolute; inset:4px; border-radius:var(--radius-full); border:1.5px solid #10B981; animation:sonarRipple 2s ease-out infinite; pointer-events:none;"></div>
      <div style="position:relative; width:26px; height:26px; border-radius:var(--radius-full); background:#090D16; border:2px solid #10B981; box-shadow:0 0 14px rgba(16,185,129,0.7), inset 0 0 6px rgba(16,185,129,0.4); display:flex; align-items:center; justify-content:center;">
        <svg viewBox="0 0 24 24" width="15" height="15" fill="#F59E0B" stroke="#F59E0B" stroke-width="0.5">
          <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/>
        </svg>
      </div>
      <div class="hazard-tooltip pointer-events-none opacity-0 group-hover:opacity-100 transition-all duration-200" style="position:absolute; bottom:calc(100% + 4px); left:50%; transform:translateX(-50%); white-space:nowrap; z-index:70;">
        <div style="display:flex; align-items:center; gap:5px; padding:3px 8px; border-radius:var(--radius-sm); background:rgba(9,13,22,0.95); border:1px solid #10B981; color:var(--text-primary); font-family:var(--font-mono); font-size:12px; font-weight:700; box-shadow:0 0 16px rgba(16,185,129,0.6), 0 4px 14px rgba(0,0,0,0.9); backdrop-filter:blur(8px);">
          <span style="display:inline-block; width:6px; height:6px; border-radius:var(--radius-full); background:#10B981; box-shadow:0 0 6px #10B981;"></span>
          <span>${safeMetric}</span>
        </div>
      </div>
    </div>
  `;
}

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function safeHexColor(value: string | undefined, fallback = "#06b6d4"): string {
  return typeof value === "string" && /^#[0-9a-fA-F]{3,8}$/.test(value.trim())
    ? value.trim()
    : fallback;
}

function renderFarmReticle3DMarker(
  layerName: string,
  value: string | number,
  unit: string,
  regionLabel: string,
  cropSummary?: string,
): string {
  const safeRegion = escapeHtml(regionLabel || "Target Field");
  const safeLayer = escapeHtml(String(layerName));
  const safeValue = escapeHtml(String(value));
  const safeUnit = escapeHtml(String(unit));
  const safeCrop = cropSummary
    ? `<span style="color:var(--status-ok); margin-left:4px;">· ${escapeHtml(cropSummary)}</span>`
    : "";
  return `
    <div class="group relative flex items-center justify-center cursor-pointer select-none" style="transform:translate(-50%,-50%); width:38px; height:38px;">
      <div style="position:absolute; inset:3px; border-radius:var(--radius-full); border:1.5px solid #00F0FF; animation:radarPulse 2.2s cubic-bezier(0.2,0.8,0.4,1) infinite; pointer-events:none;"></div>
      <div style="position:relative; width:24px; height:24px; border-radius:var(--radius-full); background:#090D16; border:2px solid #00F0FF; box-shadow:0 0 16px rgba(0,240,255,0.8), inset 0 0 6px rgba(0,240,255,0.4); display:flex; align-items:center; justify-content:center;">
        <span style="width:7px; height:7px; border-radius:var(--radius-full); background:#00F0FF; box-shadow:0 0 8px #00F0FF;"></span>
      </div>
      <div class="hazard-tooltip pointer-events-none opacity-0 group-hover:opacity-100 transition-all duration-200" style="position:absolute; bottom:calc(100% + 4px); left:50%; transform:translateX(-50%); white-space:nowrap; z-index:70;">
        <div style="display:flex; align-items:center; gap:5px; padding:3px 8px; border-radius:var(--radius-sm); background:rgba(9,13,22,0.95); border:1px solid #00F0FF; color:var(--text-primary); font-family:var(--font-mono); font-size:12px; font-weight:700; box-shadow:0 0 16px rgba(0,240,255,0.6), 0 4px 14px rgba(0,0,0,0.9); backdrop-filter:blur(8px);">
          <span style="color:var(--accent);">★</span>
          <span>${safeRegion}:</span>
          <span style="color:var(--accent);">${safeLayer} ${safeValue} ${safeUnit}</span>${safeCrop}
        </div>
      </div>
    </div>
  `;
}

export interface MyCropMapSummary {
  cropName: string;
  cycleLabel: string;
  seasonName: string;
  isInSeason: boolean;
  suitabilityScore: number;
  acres?: number;
  fieldLat?: number;
  fieldLon?: number;
  healthScore?: number;
}

export interface GlobeViewportProps {
  telemetry: AgroTelemetry;
  activeLayer: MapLayer;
  onLayer: (l: MapLayer) => void;
  opacity: number;
  onOpacity: (o: number) => void;
  onPick: (lat: number, lon: number) => void;
  initialBasemapStyle?: BasemapStyle;
  activeBasemapStyle?: BasemapStyle;
  onBasemapStyleChange?: (style: BasemapStyle) => void;
  onInteraction?: () => void;
  myCropSummary?: MyCropMapSummary | undefined;
}

export function GlobeViewport({
  telemetry,
  activeLayer,
  onLayer,
  opacity,
  onOpacity,
  onPick,
  initialBasemapStyle,
  activeBasemapStyle,
  onBasemapStyleChange,
  onInteraction,
  myCropSummary,
}: GlobeViewportProps) {
  const { lat, lon } = telemetry.input;
  const { meta, hazards } = telemetry;
  const reading = telemetry.layers[activeLayer];

  const activeSatelliteConfig: SatelliteLayerMeta =
    SATELLITE_LAYERS_CONFIG[activeLayer] || SATELLITE_LAYERS_CONFIG.NDVI;

  const [viewMode, setViewMode] = useState<"3d" | "terrain" | "2d">("3d");
  const [mounted, setMounted] = useState(false);
  const [webGLSupported, setWebGLSupported] = useState(false);
  const [globeModule, setGlobeModule] = useState<ComponentType<OrbitalSatelliteGlobeProps> | null>(
    null,
  );
  const [leafletModule, setLeafletModule] = useState<LeafletBundle | null>(null);
  const [tilesLoading, setTilesLoading] = useState(false);
  const [hover, setHover] = useState<{ lat: number; lon: number } | null>(null);

  // HUD Card Minimization States (Adaptive default based on screen width)
  const [isDockMinimized, setIsDockMinimized] = useState(false);
  const { t } = useLanguage();

  // Keyboard shortcut listener for 'L' (Toggle Telemetry Dock)
  useEffect(() => {
    const handleKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key.toLowerCase() === "l" && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        setIsDockMinimized((prev) => !prev);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  // Basemap & Layer Switcher State (Zoom Earth Meteorological Modes)
  const [basemapStyle, setBasemapStyle] = useState<BasemapStyle>(
    activeBasemapStyle || initialBasemapStyle || "satellite",
  );
  const [basemapSubOption, setBasemapSubOption] = useState<SubOptionId>("satellite_live");
  const [showLabels, setShowLabels] = useState(true);
  const [enable3dTerrain, setEnable3dTerrain] = useState(true);
  const fieldTerrain = useMemo(
    () => ({
      lat: myCropSummary?.fieldLat ?? lat,
      lon: myCropSummary?.fieldLon ?? lon,
      acres: myCropSummary?.acres ?? 1,
      cropName: myCropSummary?.cropName ?? "Field",
      healthScore:
        myCropSummary?.healthScore ?? myCropSummary?.suitabilityScore ?? telemetry.plantHealth.overall,
      basemapStyle,
    }),
    [
      basemapStyle,
      lat,
      lon,
      myCropSummary?.acres,
      myCropSummary?.cropName,
      myCropSummary?.fieldLat,
      myCropSummary?.fieldLon,
      myCropSummary?.healthScore,
      myCropSummary?.suitabilityScore,
      telemetry.plantHealth.overall,
    ],
  );
  const activeFieldTerrain = viewMode === "terrain" && enable3dTerrain ? fieldTerrain : null;

  useEffect(() => {
    if (activeBasemapStyle) setBasemapStyle(activeBasemapStyle);
  }, [activeBasemapStyle]);

  // Center Layer Info Modal
  const [showLayerInfoModal, setShowLayerInfoModal] = useState(false);
  const [infoModalLayerId, setInfoModalLayerId] = useState<ZoomEarthLayerId | null>(null);
  const seenLayersRef = useRef<Set<string>>(new Set(["satellite"]));

  // Live Open-Meteo Weather & 4-Day Forecast
  const [weatherForecast, setWeatherForecast] = useState<MeteorologicalForecast>(() =>
    generateDeterministicForecast(lat, lon),
  );

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      fetchMeteorologicalForecast(lat, lon, controller.signal)
        .then((data) => {
          if (active) setWeatherForecast(data);
        })
        .catch(() => undefined);
    }, 350);
    return () => {
      active = false;
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [lat, lon]);

  const handleBasemapStyleChange = useCallback(
    (newStyle: BasemapStyle) => {
      setBasemapStyle(newStyle);
      onBasemapStyleChange?.(newStyle);
      const atmosphericModes = [
        "wind",
        "temperature",
        "humidity",
        "pressure",
        "precipitation",
        "radar",
      ];
      if (atmosphericModes.includes(newStyle) && !seenLayersRef.current.has(newStyle)) {
        seenLayersRef.current.add(newStyle);
        setInfoModalLayerId(newStyle as ZoomEarthLayerId);
        setShowLayerInfoModal(true);
      }
    },
    [onBasemapStyleChange],
  );

  // Zoom state: the 3D globe uses MapLibre zoom (1.5–19), the 2D map uses Leaflet zoom
  const [globeZoom, setGlobeZoom] = useState(GLOBE_DEFAULT_ZOOM);
  const [gisZoom, setGisZoom] = useState(12);
  const globeZoomRef = useRef(GLOBE_DEFAULT_ZOOM);
  const handleGlobeZoom = useCallback((z: number) => {
    globeZoomRef.current = z;
    setGlobeZoom(z);
  }, []);

  // 2D Hazard layers visibility & filter
  const [hazardsVisible, setHazardsVisible] = useState(true);
  const [hazardFilter, setHazardFilter] = useState<
    "all" | "fire" | "wind" | "cyclone" | "earthquake" | "flood"
  >("all");

  const globeApiRef = useRef<OrbitalGlobeApi | null>(null);
  const leafletMapRef = useRef<LeafletMapInstance | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [containerDimensions, setContainerDimensions] = useState({ width: 800, height: 500 });
  const lastGlobeClickRef = useRef<{ time: number; lat: number; lon: number }>({
    time: 0,
    lat: 0,
    lon: 0,
  });

  // Safe client-side dynamic loading of WebGL & Leaflet to keep SSR 100% deterministic
  useEffect(() => {
    setMounted(true);
    const hasGL = sharedWebGLContextManager.supportsWebGL();
    setWebGLSupported(hasGL);
    if (!hasGL) {
      setViewMode("2d");
    }

    let active = true;

    // Load leaflet for 2D GIS
    import("react-leaflet")
      .then(async (rLeafletMod) => {
        const lMod = await import("leaflet");
        if (!active) return;
        setLeafletModule({
          MapContainer: rLeafletMod.MapContainer as unknown as LeafletBundle["MapContainer"],
          TileLayer: rLeafletMod.TileLayer as unknown as LeafletBundle["TileLayer"],
          Marker: rLeafletMod.Marker as unknown as LeafletBundle["Marker"],
          Circle: rLeafletMod.Circle as unknown as LeafletBundle["Circle"],
          Polyline: rLeafletMod.Polyline as unknown as LeafletBundle["Polyline"],
          Popup: rLeafletMod.Popup as unknown as LeafletBundle["Popup"],
          useMap: rLeafletMod.useMap,
          useMapEvents: rLeafletMod.useMapEvents,
          L: lMod.default || lMod,
        });
      })
      .catch((err) => {
        console.warn("Leaflet map load warning:", err);
      });

    // Load the MapLibre satellite globe only if WebGL is supported
    if (hasGL) {
      import("@/components/globe/OrbitalSatelliteGlobe")
        .then((gMod) => {
          if (!active) return;
          setGlobeModule(
            () =>
              gMod.OrbitalSatelliteGlobe as unknown as ComponentType<OrbitalSatelliteGlobeProps>,
          );
        })
        .catch((err) => {
          console.warn("3D Globe load warning, defaulting to 2D:", err);
          setViewMode("2d");
        });
    }

    return () => {
      active = false;
    };
  }, []);

  // Canvas Auto-Resize Observer: recalculates Three.js and Leaflet immediately on window resize or dock expand/collapse
  useEffect(() => {
    if (!containerRef.current) return;

    const updateSize = (w: number, h: number) => {
      const width = Math.max(300, Math.round(w) || 800);
      const height = Math.max(300, Math.round(h) || 500);
      setContainerDimensions({ width, height });

      // Recalibrate Leaflet map
      safeInvalidateSize(leafletMapRef.current);
    };

    if (containerRef.current.clientWidth && containerRef.current.clientHeight) {
      updateSize(containerRef.current.clientWidth, containerRef.current.clientHeight);
    }

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver((entries) => {
        for (const entry of entries) {
          const { width, height } = entry.contentRect;
          if (width > 0 && height > 0) {
            updateSize(width, height);
          }
        }
      });
      ro.observe(containerRef.current);
    }

    const handleWindowResize = () => {
      if (containerRef.current) {
        updateSize(containerRef.current.clientWidth, containerRef.current.clientHeight);
      }
    };
    window.addEventListener("resize", handleWindowResize);

    return () => {
      ro?.disconnect();
      window.removeEventListener("resize", handleWindowResize);
    };
  }, [mounted, viewMode]);

  // Target Locked Reticle Banner State (Cinematic Fly-in)
  const [targetLockedBanner, setTargetLockedBanner] = useState<{
    lat: number;
    lon: number;
    visible: boolean;
  }>({ lat, lon, visible: false });

  const prevCoordsRef = useRef<{ lat: number; lon: number }>({ lat, lon });
  // Show the target-locked banner when coords change (the globe flies there itself)
  useEffect(() => {
    const dLat = Math.abs(prevCoordsRef.current.lat - lat);
    const dLon = Math.abs(prevCoordsRef.current.lon - lon);
    const coordsChanged = dLat > 0.005 || dLon > 0.005;

    if (coordsChanged) {
      prevCoordsRef.current = { lat, lon };
      setTargetLockedBanner({ lat, lon, visible: true });

      const timer = setTimeout(() => {
        setTargetLockedBanner((prev) => ({ ...prev, visible: false }));
      }, 2000);

      return () => clearTimeout(timer);
    }
    return undefined;
  }, [lat, lon]);

  // Live Satellite Overpass Countdown Ticker
  const [overpassSeconds, setOverpassSeconds] = useState(862); // 14m 22s
  useEffect(() => {
    const interval = setInterval(() => {
      setOverpassSeconds((s) => (s > 1 ? s - 1 : 1200));
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  const overpassMinutes = Math.floor(overpassSeconds / 60);
  const overpassRemSec = overpassSeconds % 60;
  const overpassTimerStr = `${overpassMinutes}m ${overpassRemSec < 10 ? "0" : ""}${overpassRemSec}s`;

  // NASA GIBS WMTS URL definition for 2D Leaflet
  const atmosphereGibsLayers: Partial<Record<BasemapStyle, { layer: string; zoom: number }>> = {
    precipitation: { layer: "IMERG_Precipitation_Rate", zoom: 6 },
    wind: { layer: "MERRA2_Surface_Wind_Speed_Monthly", zoom: 6 },
    temperature: { layer: "MODIS_Terra_Land_Surface_Temp_Day", zoom: 6 },
    humidity: { layer: "AIRS_L2_RelativeHumidity_500hPa_Day", zoom: 6 },
    pressure: { layer: "MERRA2_Surface_Pressure_Monthly", zoom: 6 },
  };
  const atmosphereGibs = atmosphereGibsLayers[basemapStyle];
  const gibsMaxZoom = atmosphereGibs?.zoom ?? activeSatelliteConfig.maxZoom;
  const gibsTileUrl = atmosphereGibs
    ? `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/${atmosphereGibs.layer}/default/default/GoogleMapsCompatible_Level${atmosphereGibs.zoom}/{z}/{y}/{x}.png`
    : `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/${activeSatelliteConfig.gibsLayerName}/default/${activeSatelliteConfig.defaultDate}/GoogleMapsCompatible_Level${activeSatelliteConfig.maxZoom}/{z}/{y}/{x}.${activeSatelliteConfig.format}`;

  // HTML target reticle + hazard markers (place names come from the Esri label tiles)
  const dynamicGlobeHtmlMarkers = useMemo(() => {
    const cropBadgeText = myCropSummary
      ? `${myCropSummary.cropName} (${myCropSummary.suitabilityScore}/100)`
      : undefined;
    const list: GlobeHtmlMarkerItem[] = [
      {
        id: "field-reticle-marker",
        lat,
        lng: lon,
        priority: 1,
        html: renderFarmReticle3DMarker(
          activeLayer,
          reading.value,
          reading.unit,
          meta.regionLabel,
          cropBadgeText,
        ),
      },
    ];

    if (hazardsVisible) {
      for (const h of hazards) {
        if (hazardFilter !== "all" && h.type !== hazardFilter) continue;
        if (h.type === "cyclone") {
          list.push({
            id: `hazard-${h.id || "cyclone"}`,
            lat: lat + 3.2,
            lng: lon + 4.5,
            priority: 1,
            html: renderCyclone3DMarker(`CYCLONE TRACK • ${h.metric || "115 km/h"}`),
          });
        } else if (h.type === "fire-smoke") {
          list.push({
            id: `hazard-${h.id || "fire"}`,
            lat: lat + 0.08,
            lng: lon - 0.06,
            priority: 1,
            html: renderFire3DMarker(`FIRMS FIRE • ${h.metric || "42 MW"}`),
          });
        } else if (h.type === "earthquake") {
          list.push({
            id: `hazard-${h.id || "quake"}`,
            lat: lat - 0.75,
            lng: lon - 0.85,
            priority: 1,
            html: renderSeismic3DMarker(`USGS EPICENTER • ${h.metric || "M4.6"}`),
          });
        }
      }
    }

    return list;
  }, [
    lat,
    lon,
    activeLayer,
    reading,
    meta.regionLabel,
    hazards,
    hazardsVisible,
    hazardFilter,
    myCropSummary,
  ]);
  // Target reticle + hazard markers drawn on the 3D satellite globe
  const globeMarkers = useMemo<OrbitalGlobeMarker[]>(
    () => dynamicGlobeHtmlMarkers.map((m) => ({ id: m.id, lat: m.lat, lng: m.lng, html: m.html })),
    [dynamicGlobeHtmlMarkers],
  );

  // 2D Field GIS Hazard Features List
  const mapHazardsList = useMemo(() => {
    return [
      {
        id: "hazard-firms-fire",
        type: "fire" as const,
        name: "NASA FIRMS — Stubble Fire & Smoke Hotspot",
        severity: "warning" as const,
        lat: lat + 0.08,
        lon: lon - 0.06,
        radiusM: 50000,
        color: "#f59e0b",
        icon: "🔥",
        telemetry: "6 hotspots / 50 km • AOD 0.55 • FRP 42 MW",
        impact:
          "Agricultural residue burning detected. Aerosol smoke dimming reduces PAR sunlight.",
        action:
          "Upland biomass burning active. Monitor smoke plume drift; clean solar PV panels and greenhouse polyhouse covers.",
      },
      {
        id: "hazard-firms-fire-sub",
        type: "fire" as const,
        name: "NASA FIRMS — Satellite Cluster Spot B",
        severity: "warning" as const,
        lat: lat - 0.045,
        lon: lon + 0.075,
        radiusM: 25000,
        color: "#f59e0b",
        icon: "🔥",
        telemetry: "VIIRS 375m • FRP 28 MW",
        impact: "Secondary field clearing hotspot.",
        action: "Halt downwind crop drying and protect open grain silos.",
      },
      {
        id: "hazard-wind-drift",
        type: "wind" as const,
        name: "NASA POWER — High Wind Spray Drift Hazard",
        severity: "warning" as const,
        lat: lat + 0.006,
        lon: lon + 0.006,
        radiusM: 5000,
        color: "#f59e0b",
        icon: "💨",
        telemetry: "7.2 m/s (25.9 km/h) Wind Speed at 2m",
        impact: "Pesticide and foliar spray droplet drift risk across field boundaries.",
        action:
          "Southwest monsoon gusting above 6.5 m/s. Halt pesticide spraying to protect adjacent crops and prevent chemical waste.",
      },
      {
        id: "hazard-cyclone-track",
        type: "cyclone" as const,
        name: "NASA EONET — Severe Storm / Cyclone Track",
        severity: "critical" as const,
        lat: lat + 3.2,
        lon: lon + 4.5,
        radiusM: 180000,
        polyline: [
          [lat + 3.2, lon + 4.5],
          [lat, lon],
        ] as [number, number][],
        color: "#ef4444",
        icon: "🌀",
        telemetry: "EONET 680 km from farm • Central Wind 38 kt",
        impact: "Potential heavy precipitation, flash flooding, and crop lodging.",
        action:
          "Dig radial drainage trenches to clear storm surface runoff; provide bamboo propping for tall crops (banana, sugarcane).",
      },
      {
        id: "hazard-usgs-quake",
        type: "earthquake" as const,
        name: "USGS Seismic Event Epicenter",
        severity: "nominal" as const,
        lat: lat - 0.75,
        lon: lon - 0.85,
        radiusM: 35000,
        color: "#10b981",
        icon: "⚡",
        telemetry: "M2.3 max depth 10km • Fault Proximity",
        impact: "Background micro-seismicity detected by USGS global monitoring.",
        action:
          "Inspect borewell casing integrity, submersible pump alignment, and electrical grounding.",
      },
      {
        id: "hazard-flood-hypoxia",
        type: "flood" as const,
        name: "GPM / SMAP — Flood & Root Hypoxia Zone",
        severity: "warning" as const,
        lat: lat - 0.02,
        lon: lon - 0.015,
        radiusM: 7000,
        color: "#06b6d4",
        icon: "🌊",
        telemetry: "GPM 24h Rain: 48mm • Root Saturation 88%",
        impact: "Risk of nitrogen leaching and root rot (damping-off).",
        action:
          "Aerate soil surface; delay top-dressing urea until drainage stabilizes; check low-lying bunds.",
      },
    ];
  }, [lat, lon]);

  // Filtered list of hazards for 2D GIS map
  const activeMapHazards = useMemo(() => {
    if (!hazardsVisible) return [];
    if (hazardFilter === "all") return mapHazardsList;
    return mapHazardsList.filter((h) => h.type === hazardFilter);
  }, [mapHazardsList, hazardsVisible, hazardFilter]);

  // Shared zoom level for the slider: MapLibre globe zoom in 3D, Leaflet zoom in 2D
  const currentZoomLevel = viewMode === "2d" ? gisZoom : globeZoom;

  const lastAutoTransitionRef = useRef(0);

  const handleGlobeReady = useCallback((api: OrbitalGlobeApi | null) => {
    globeApiRef.current = api;
  }, []);

  const handleGlobeFailure = useCallback(() => {
    setViewMode("2d");
  }, []);

  // Explicit view switchers: the globe keeps its last zoom, 2D inherits a field-level zoom
  const handleSwitchTo3D = useCallback(() => {
    if (!webGLSupported) return;
    globeApiRef.current?.setPitch(0);
    setViewMode("3d");
  }, [webGLSupported]);

  const handleSwitchToTerrain = useCallback(() => {
    if (!webGLSupported || !enable3dTerrain) return;
    handleGlobeZoom(15);
    setViewMode("terrain");
  }, [enable3dTerrain, handleGlobeZoom, webGLSupported]);

  const handleSwitchTo2D = useCallback(() => {
    const z = globeApiRef.current?.getZoom() ?? globeZoomRef.current;
    if (z >= 5) setGisZoom(Math.max(3, Math.min(18, Math.round(z))));
    setViewMode("2d");
  }, []);

  // 2D map zoomed all the way out hands off to the orbital globe
  const handleAutoTransitionTo3D = useCallback(() => {
    const now = Date.now();
    if (now - lastAutoTransitionRef.current < 400) return;
    lastAutoTransitionRef.current = now;
    if (!webGLSupported) return;
    handleGlobeZoom(GLOBE_DEFAULT_ZOOM);
    setViewMode("3d");
    toast.info(<LocalizedText text="Entering 3D Orbital Overview" />, {
      description: (
        <LocalizedText text="Zoomed out to the global view. Switched to the 3D satellite globe." />
      ),
    });
  }, [webGLSupported, handleGlobeZoom]);

  const handleZoomIn = useCallback(() => {
    if (viewMode !== "2d") {
      globeApiRef.current?.zoomIn();
    } else {
      leafletMapRef.current?.zoomIn?.(1, { animate: true });
    }
  }, [viewMode]);

  const handleZoomOut = useCallback(() => {
    if (viewMode !== "2d") {
      globeApiRef.current?.zoomOut();
      return;
    }
    const curZ = leafletMapRef.current?.getZoom?.() ?? gisZoom;
    if (curZ <= 2) {
      handleAutoTransitionTo3D();
    } else {
      leafletMapRef.current?.zoomOut?.(1, { animate: true });
    }
  }, [viewMode, gisZoom, handleAutoTransitionTo3D]);

  // Keyboard Shortcuts: +, -, R (reset), 0 (full orbit)
  useEffect(() => {
    const handleKeyDown = (e: globalThis.KeyboardEvent) => {
      const activeEl = document.activeElement;
      const tag = activeEl?.tagName?.toLowerCase();
      if (tag === "input" || tag === "textarea" || (activeEl as HTMLElement)?.isContentEditable) {
        return;
      }

      if (e.key === "+" || e.key === "=") {
        e.preventDefault();
        handleZoomIn();
      } else if (e.key === "-" || e.key === "_") {
        e.preventDefault();
        handleZoomOut();
      } else if (e.key === "r" || e.key === "R") {
        e.preventDefault();
        if (viewMode !== "2d") {
          const target = viewMode === "terrain" ? fieldTerrain : { lat, lon };
          globeApiRef.current?.flyTo(
            target.lat,
            target.lon,
            GLOBE_FLY_TO_MIN_ZOOM,
            viewMode === "terrain" ? 58 : 0,
          );
          toast.info(<LocalizedText text="Target camera reset" />);
        } else {
          leafletMapRef.current?.flyTo?.([lat, lon], 13, { animate: true, duration: 0.8 });
        }
      } else if (e.key === "0") {
        e.preventDefault();
        handleFullOrbit();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [fieldTerrain, handleZoomIn, handleZoomOut, viewMode, lat, lon]);

  // Quick Action: Target Farm (Z:15)
  const handleTargetFarm = () => {
    if (viewMode !== "2d") {
      const target = viewMode === "terrain" ? fieldTerrain : { lat, lon };
      globeApiRef.current?.flyTo(target.lat, target.lon, 15);
    } else {
      leafletMapRef.current?.flyTo?.([lat, lon], 15, { animate: true, duration: 1.2 });
      setGisZoom(15);
    }
  };

  // Quick Action: Full Orbit
  const handleFullOrbit = () => {
    if (viewMode === "terrain") {
      globeApiRef.current?.flyTo(lat, lon, GLOBE_DEFAULT_ZOOM, 0);
      setViewMode("3d");
    } else if (viewMode === "3d") {
      globeApiRef.current?.flyTo(lat, lon, GLOBE_DEFAULT_ZOOM);
    } else {
      handleAutoTransitionTo3D();
    }
  };

  // Telemetry layer click: the NASA GIBS overlay is drawn on whichever view is active
  const handleSelectTelemetryLayer = useCallback(
    (layerKey: MapLayer) => {
      onLayer(layerKey);
    },
    [onLayer],
  );

  // Globe → flat-map morph at 1 km altitude (reverses on zoom-out).
  const projectionMode = projectionModeForZoom(globeZoom);
  const globeFlatness = flatnessForZoom(globeZoom);
  const projectionTag =
    projectionMode === "flat"
      ? "2D Flat Map"
      : projectionMode === "morph"
        ? "Morphing"
        : "3D Globe";

  // 4-Stage Zoom HUD Status Information
  const zoomStageInfo = useMemo(() => {
    if (viewMode === "terrain") {
      return {
        stage: "Field preview",
        label: "3D Field Terrain",
        detail: `${fieldTerrain.acres.toLocaleString()} acres · crop health ${Math.round(fieldTerrain.healthScore)}%`,
        color: "#10B981",
        badgeColor: "bg-emerald-500/20 text-emerald-400 border-emerald-400/40",
      };
    }
    if (viewMode === "3d") {
      const s = orbitalStageForZoom(globeZoom);
      const mode = projectionModeForZoom(globeZoom);
      const label =
        mode === "flat"
          ? "Field Level · 2D Flat Map"
          : mode === "morph"
            ? "District / Field · Flattening to 2D"
            : s.label;
      const tone =
        s.id === "orbital"
          ? { color: "#38BDF8", badgeColor: "bg-[var(--surface-glass)] text-[var(--accent)] border-[var(--border-hairline)]" }
          : s.id === "continental"
            ? { color: "#06B6D4", badgeColor: "bg-[var(--surface-glass)] text-[var(--accent)] border-[var(--border-hairline)]" }
            : s.id === "regional"
              ? { color: "#22D3EE", badgeColor: "bg-[var(--surface-glass)] text-[var(--accent)] border-[var(--border-hairline)]" }
              : {
                  color: "#10B981",
                  badgeColor: "bg-[var(--surface-glass)] text-[var(--status-ok)] border-[var(--border-hairline)]",
                };
      return {
        stage: s.stage,
        label,
        detail: `Alt ${formatAltitude(globeZoom)}`,
        ...tone,
      };
    }
    if (gisZoom >= 13) {
      return {
        stage: "Stage 4",
        label: "2D Tactical Map · Field Parcel GIS",
        detail: `Zoom ${gisZoom.toFixed(1)} · High-Res`,
        color: "#10B981",
        badgeColor: "bg-[var(--surface-glass)] text-[var(--status-ok)] border-[var(--border-hairline)]",
      };
    }
    if (gisZoom > 2) {
      return {
        stage: "Stage 4",
        label: "2D Tactical Map · Regional Overview",
        detail: `Zoom ${gisZoom.toFixed(1)}`,
        color: "#06B6D4",
        badgeColor: "bg-[var(--surface-glass)] text-[var(--accent)] border-[var(--border-hairline)]",
      };
    }
    return {
      stage: "Stage 1",
      label: "Auto-Hand-Off · 3D Orbital Globe",
      detail: `Zoom ${gisZoom.toFixed(1)} ≤ 2`,
      color: "#38BDF8",
      badgeColor: "bg-[var(--surface-glass)] text-[var(--accent)] border-[var(--border-hairline)]",
    };
  }, [fieldTerrain.acres, fieldTerrain.healthScore, viewMode, globeZoom, gisZoom]);

  // Fit All Hazards in 2D View
  const handleFitAllHazards = () => {
    if (viewMode === "2d" && leafletMapRef.current) {
      const bounds: [number, number][] = [
        [lat - 0.9, lon - 1.0],
        [lat + 3.6, lon + 5.0],
      ];
      leafletMapRef.current.fitBounds?.(bounds, { padding: [40, 40] });
    }
  };

  const x = toX(lon);
  const y = toY(lat);
  const tone = LAYER_TONE[activeLayer];
  const tintStrength = Math.round((opacity / 100) * (25 + reading.intensity * 55));

  const fromEvent = (e: MouseEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const ex = (e.clientX - r.left) / r.width;
    const ey = (e.clientY - r.top) / r.height;
    return {
      lat: Math.round((90 - ey * 180) * 10000) / 10000,
      lon: Math.round((ex * 360 - 180) * 10000) / 10000,
    };
  };

  const GlobeComponent = globeModule;
  const LeafletComp = leafletModule;

  // Coordinate grid fallback for SSR and non-WebGL environments
  const graticuleGridFallback = (
    <div
      data-hud-overlay="coordinate-grid"
      role="button"
      tabIndex={0}
      aria-label="Coordinate grid. Click to set latitude and longitude."
      className="hud-graticule absolute inset-0 cursor-crosshair"
      onClick={(e) => {
        const p = fromEvent(e);
        onPick(p.lat, p.lon);
      }}
      onMouseMove={(e) => setHover(fromEvent(e))}
      onMouseLeave={() => setHover(null)}
    >
      <div
        className="pointer-events-none absolute inset-0 transition-[background] duration-500"
        style={{
          background: `radial-gradient(circle at ${x}% ${y}%, color-mix(in oklab, ${tone} ${tintStrength}%, transparent) 0%, transparent 28%)`,
        }}
      />
      <div className="pointer-events-none absolute inset-x-0 top-1/2 h-px bg-cyan/25" />
      <div className="pointer-events-none absolute inset-y-0 left-1/2 w-px bg-cyan/25" />

      <div
        className="pointer-events-none absolute inset-x-0 h-px bg-cyan/50"
        style={{ top: `${y}%` }}
      />
      <div
        className="pointer-events-none absolute inset-y-0 w-px bg-cyan/50"
        style={{ left: `${x}%` }}
      />
      <div
        className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2"
        style={{ left: `${x}%`, top: `${y}%` }}
      >
        <span
          className="absolute inset-0 m-auto size-3 rounded-[var(--radius-full)] animate-ping-slow"
          style={{ background: tone }}
        />
        <span
          className="relative block size-3 rounded-[var(--radius-full)] border-2 border-background"
          style={{ background: tone }}
        />
        <span className="absolute left-1/2 top-1/2 size-9 -translate-x-1/2 -translate-y-1/2 rounded-[var(--radius-full)] border border-cyan/60" />
      </div>

      {LON_TICKS.map((t) => (
        <span
          key={`lon-${t}`}
          className="pointer-events-none absolute top-1 -translate-x-1/2 font-mono text-xs text-[var(--text-muted)]"
          style={{ left: `${toX(t)}%` }}
        >
          {t}°
        </span>
      ))}
      {LAT_TICKS.map((t) => (
        <span
          key={`lat-${t}`}
          className="pointer-events-none absolute right-1.5 -translate-y-1/2 font-mono text-xs text-[var(--text-muted)]"
          style={{ top: `${toY(t)}%` }}
        >
          {t}°
        </span>
      ))}

      <div className="pointer-events-none absolute inset-x-0 top-0 h-24 animate-scan bg-gradient-to-b from-transparent via-cyan/5 to-transparent" />
    </div>
  );

  return (
    <div
      ref={containerRef}
      id="globe-container"
      data-lat={lat}
      data-lon={lon}
      data-layer={activeLayer}
      onPointerDown={() => onInteraction?.()}
      className="relative mx-auto w-full max-w-[1920px] h-[calc(100dvh-5.5rem)] sm:h-[calc(100dvh-5.25rem)] min-h-[420px] sm:min-h-[460px] max-h-[860px] rounded-[var(--radius-lg)] border border-white/[0.08] bg-[#03060d] overflow-hidden select-none shadow-[0_24px_60px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,255,255,0.18)] mb-3 sm:mb-4"
    >
      {/* Ambient Radiant Orbital Glows (Google Stitch) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-32 -left-32 size-96 rounded-[var(--radius-full)] bg-cyan-500/10 blur-[120px] z-10"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-32 -right-32 size-96 rounded-[var(--radius-full)] bg-emerald-500/10 blur-[130px] z-10"
      />

      {/* Aerospace Tactical Corner Frame Ticks & Animated Sci-Fi Reticle */}
      <div className="pointer-events-none absolute inset-0 z-10 border border-cyan/25">
        <span className="absolute top-2 left-2 size-3 border-t-2 border-l-2 border-cyan-400" />
        <span className="absolute top-2 right-2 size-3 border-t-2 border-r-2 border-cyan-400" />
        <span className="absolute bottom-2 left-2 size-3 border-b-2 border-l-2 border-cyan-400" />
        <span className="absolute bottom-2 right-2 size-3 border-b-2 border-r-2 border-cyan-400" />

        {/* Center Sci-Fi Orbital Targeting Reticle */}
        <div
          data-hud-overlay="reticle"
          className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 size-24 pointer-events-none flex items-center justify-center select-none opacity-80"
        >
          {/* Rotating outer dashed ring */}
          <div className="absolute inset-0 rounded-[var(--radius-full)] border border-dashed border-cyan-400/50 animate-spin-slow" />
          {/* Inner concentric ring */}
          <div className="absolute inset-3 rounded-[var(--radius-full)] border border-cyan-400/30" />
          {/* 4 Precision Rangefinder Tick Marks */}
          <span className="absolute -top-1 left-1/2 -translate-x-1/2 w-2 h-0.5 bg-cyan-400 shadow-[0_0_6px_#22d3ee]" />
          <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 w-2 h-0.5 bg-cyan-400 shadow-[0_0_6px_#22d3ee]" />
          <span className="absolute -left-1 top-1/2 -translate-y-1/2 w-0.5 h-2 bg-cyan-400 shadow-[0_0_6px_#22d3ee]" />
          <span className="absolute -right-1 top-1/2 -translate-y-1/2 w-0.5 h-2 bg-cyan-400 shadow-[0_0_6px_#22d3ee]" />
          {/* Crosshair lines */}
          <div className="absolute top-0 bottom-0 left-1/2 w-px bg-cyan-400/40" />
          <div className="absolute left-0 right-0 top-1/2 h-px bg-cyan-400/40" />
          {/* Pulsing center target beacon */}
          <span className="size-2 rounded-[var(--radius-full)] bg-cyan-300 animate-ping opacity-75" />
          <span className="size-2 rounded-[var(--radius-full)] bg-cyan-400 shadow-[0_0_10px_#22d3ee]" />
        </div>
      </div>
      {/* ---------------- 3D ORBITAL SATELLITE GLOBE (MAPLIBRE GLOBE + ESRI IMAGERY + NASA GIBS) ---------------- */}
      {viewMode !== "2d" && GlobeComponent && mounted && webGLSupported ? (
        <SafeGlobeErrorBoundary
          fallback={graticuleGridFallback}
          onFailure={() => setViewMode("2d")}
        >
          <div className="absolute inset-0">
            {/* Deep-space starfield behind the transparent globe canvas; fades out as the
                sphere flattens into the 2D field map and returns on zoom-out. */}
            <div
              className="cosmic-starfield-canvas transition-opacity duration-500"
              style={{ opacity: viewMode === "terrain" ? 0 : 1 - globeFlatness }}
            >
              <div className="cosmic-stars-1" />
              <div className="cosmic-stars-2" />
              <div className="cosmic-stars-3" />
            </div>
            <GlobeComponent
              lat={activeFieldTerrain?.lat ?? lat}
              lon={activeFieldTerrain?.lon ?? lon}
              initialZoom={viewMode === "terrain" ? 15 : globeZoomRef.current}
              basemapStyle={basemapStyle}
              showLabels={showLabels}
              overlayUrl={gibsTileUrl}
              overlayMaxZoom={gibsMaxZoom}
              overlayOpacity={opacity / 100}
              markers={globeMarkers}
              fieldTerrain={activeFieldTerrain}
              onPick={onPick}
              onZoom={handleGlobeZoom}
              onLoading={setTilesLoading}
              onReady={handleGlobeReady}
              onFailure={handleGlobeFailure}
            />
          </div>
        </SafeGlobeErrorBoundary>
      ) : null}

      {/* ---------------- TARGET LOCKED RETICLE BANNER OVERLAY ---------------- */}
      {targetLockedBanner.visible && (
        <div className="pointer-events-none absolute top-12 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2 rounded-[var(--radius-full)] border border-cyan-400/60 bg-slate-950/90 px-4 py-1 backdrop-blur-xl shadow-[0_0_25px_rgba(34,211,238,0.45)] text-xs font-mono animate-in fade-in zoom-in-95 duration-200">
          <span className="relative flex size-2">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-[var(--radius-full)] bg-cyan-400 opacity-80" />
            <span className="relative inline-flex rounded-[var(--radius-full)] size-2 bg-cyan-400" />
          </span>
          <span className="font-bold text-[var(--accent)] tracking-wider">
            <LocalizedText text="[ Target locked: " />
            {Math.abs(targetLockedBanner.lat).toFixed(4)}° {targetLockedBanner.lat >= 0 ? "N" : "S"}
            , {Math.abs(targetLockedBanner.lon).toFixed(4)}°{" "}
            {targetLockedBanner.lon >= 0 ? "E" : "W"} ]
          </span>
        </div>
      )}

      {/* ---------------- 2D FIELD GIS MODE (LEAFLET + NASA GIBS + HAZARDS) ---------------- */}
      {viewMode === "2d" && LeafletComp && mounted ? (
        <div className="absolute inset-0 z-0 w-full h-full rounded-[var(--radius-lg)] overflow-hidden">
          <LeafletComp.MapContainer
            center={[lat, lon]}
            zoom={gisZoom}
            minZoom={2}
            maxZoom={18}
            scrollWheelZoom={true}
            attributionControl={false}
            style={{ width: "100%", height: "100%", background: "#050811" }}
          >
            {/* Dynamic Basemap Tile Layer (Instant In-Place Swap via React Key) */}
            <LeafletComp.TileLayer
              key={`2d-base-${basemapStyle}`}
              url={
                basemapStyle === "dark" ||
                basemapStyle === "wind" ||
                basemapStyle === "humidity" ||
                basemapStyle === "temperature" ||
                basemapStyle === "precipitation" ||
                basemapStyle === "radar"
                  ? "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}"
                  : basemapStyle === "pressure"
                    ? "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}"
                    : basemapStyle === "terrain"
                      ? "https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}"
                      : basemapStyle === "default"
                        ? "https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}"
                        : "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
              }
              maxZoom={18}
              eventHandlers={{
                loading: () => setTilesLoading(true),
                load: () => setTilesLoading(false),
              }}
              attribution={
                basemapStyle === "dark"
                  ? "Tiles © Esri — Esri Dark Canvas"
                  : basemapStyle === "terrain"
                    ? "Tiles © Esri — World Topo Map & Elevation Contours"
                    : basemapStyle === "default"
                      ? "Tiles © Esri — World Street Map"
                      : "Tiles © Esri — High-Resolution Farm Satellite"
              }
            />

            {/* Live Radar Reflectivity Layer in 2D */}
            {basemapStyle === "radar" && (
              <LeafletComp.TileLayer
                key="2d-radar-reflectivity"
                url="https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/GPM_3IMERGM_Precipitation/default/default/GoogleMapsCompatible_Level6/{z}/{y}/{x}.png"
                maxZoom={12}
                zIndex={12}
                opacity={0.8}
              />
            )}

            {/* Dedicated non-blocking labelsPane (zIndex 650) with Esri keyless Reference Labels
                + bundled Indian States/UTs and global regions fallback/enhancement */}
            <LeafletLabelsLayer
              LeafletComp={LeafletComp}
              showLabels={showLabels}
              basemapStyle={basemapStyle}
              zoom={gisZoom}
              targetLat={lat}
              targetLon={lon}
            />

            {/* NASA GIBS WMTS Raster Tile Layer (Level maxZoom with smooth upscaling up to 18) */}
            <LeafletComp.TileLayer
              key={`2d-nasa-overlay-${activeLayer}`}
              url={gibsTileUrl}
              maxNativeZoom={gibsMaxZoom}
              maxZoom={18}
              opacity={opacity / 100}
              zIndex={10}
              attribution="NASA GIBS WMTS"
              eventHandlers={{
                loading: () => setTilesLoading(true),
                load: () => setTilesLoading(false),
              }}
            />

            {/* Interactive & Draggable Farm Marker Pin */}
            <LeafletComp.Marker
              position={[lat, lon]}
              draggable={true}
              eventHandlers={{
                dragend: (e) => {
                  const latlng = e?.target?.getLatLng();
                  if (latlng) {
                    onPick(
                      Math.round(latlng.lat * 10000) / 10000,
                      Math.round(latlng.lng * 10000) / 10000,
                    );
                  }
                },
              }}
              icon={
                new LeafletComp.L.DivIcon({
                  className: "custom-farm-pin",
                  html: `
                    <div style="position:relative; width:28px; height:28px; cursor:grab;">
                      <span style="position:absolute; inset:0; border-radius:var(--radius-full); background:#00e5ff; opacity:0.4; animation:ping 2s infinite;"></span>
                      <span style="position:absolute; inset:4px; border-radius:var(--radius-full); background:#06b6d4; border:2px solid #ffffff; box-shadow:0 0 10px #00e5ff;"></span>
                    </div>
                  `,
                  iconSize: [28, 28],
                  iconAnchor: [14, 14],
                })
              }
            >
              <LeafletComp.Popup className="hud-leaflet-popup">
                <div className="font-mono text-xs p-1 text-[var(--text-primary)]">
                  <div className="font-bold text-[var(--accent)] flex items-center gap-1.5">
                    <Radar className="size-3.5" /> <LocalizedText text="Farm pin reticle" />
                  </div>
                  <div className="mt-1 text-[var(--text-muted)]">
                    <LocalizedText text="Lat: " />
                    <span className="text-[var(--accent)]">{lat.toFixed(4)}°</span>{" "}
                    <LocalizedText text=" Lon:" />{" "}
                    <span className="text-[var(--accent)]">{lon.toFixed(4)}°</span>
                  </div>
                  <div className="mt-1 font-semibold" style={{ color: tone }}>
                    {activeLayer}: {reading.value} {reading.unit}
                  </div>
                  {myCropSummary && (
                    <div className="mt-1 rounded-[var(--radius-sm)] border border-emerald-400/30 bg-emerald-500/10 px-1.5 py-0.5 text-xs font-semibold text-[var(--status-ok)]">
                      {myCropSummary.cropName} · {myCropSummary.suitabilityScore}/100 (
                      {myCropSummary.seasonName})
                    </div>
                  )}
                  <div className="mt-1 text-xs text-[var(--text-muted)] border-t border-border/50 pt-1">
                    <LocalizedText text="Drag pin or click map to reposition field pin." />
                  </div>
                </div>
              </LeafletComp.Popup>
            </LeafletComp.Marker>

            {/* ---------------- 2D WARNING & HAZARD MARKERS + IMPACT RINGS ---------------- */}
            {activeMapHazards.map((hazard) => (
              <Fragment key={hazard.id}>
                {/* Geodesic Impact Radius Circle */}
                {hazard.radiusM && (
                  <LeafletComp.Circle
                    center={[hazard.lat, hazard.lon]}
                    radius={hazard.radiusM}
                    pathOptions={{
                      color: hazard.color,
                      fillColor: hazard.color,
                      fillOpacity: 0.12,
                      weight: 1.5,
                      dashArray: "5 5",
                    }}
                  />
                )}

                {/* Threat Vector Polyline (e.g. Cyclone to Farm with animated dashFlow) */}
                {hazard.polyline && (
                  <LeafletComp.Polyline
                    positions={hazard.polyline}
                    pathOptions={{
                      color: hazard.color,
                      weight: 2.5,
                      dashArray: "6 6",
                      opacity: 0.85,
                      className: "leaflet-dash-flow",
                    }}
                  />
                )}

                {/* Tactical Animated Hazard Marker */}
                {(() => {
                  const safeColor = safeHexColor(hazard.color);
                  return (
                    <LeafletComp.Marker
                      position={[hazard.lat, hazard.lon]}
                      icon={
                        new LeafletComp.L.DivIcon({
                          className: "hazard-marker",
                          html: `
                            <div style="position:relative; width:36px; height:36px; display:flex; align-items:center; justify-content:center; cursor:pointer;">
                              <span style="position:absolute; inset:0; border-radius:var(--radius-full); border:2px dashed ${safeColor}; opacity:0.85; animation:spin 8s linear infinite;"></span>
                              <span style="position:absolute; inset:3px; border-radius:var(--radius-full); background:${safeColor}25; border:1.5px solid ${safeColor}; animation:ping 2.5s cubic-bezier(0,0,0.2,1) infinite;"></span>
                              <span style="position:relative; width:26px; height:26px; border-radius:var(--radius-full); background:#090D16; border:2px solid ${safeColor}; display:flex; align-items:center; justify-content:center; box-shadow:0 0 14px ${safeColor}; font-size:14px;">
                                ${
                                  hazard.type === "cyclone"
                                    ? `🌀`
                                    : hazard.type === "fire"
                                      ? `🔥`
                                      : hazard.type === "earthquake"
                                        ? `⚡`
                                        : hazard.type === "wind"
                                          ? `💨`
                                          : `🌊`
                                }
                              </span>
                            </div>
                          `,
                          iconSize: [36, 36],
                          iconAnchor: [18, 18],
                        })
                      }
                    >
                      <LeafletComp.Popup className="hud-leaflet-popup">
                        <div className="font-mono text-xs p-1 text-[var(--text-primary)] max-w-64">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold truncate" style={{ color: safeColor }}>
                          {hazard.name}
                        </span>
                        <span
                          className={cn(
                            "rounded-[var(--radius-sm)] px-1.5 py-0.5 text-xs font-semibold",
                            hazard.severity === "critical"
                              ? "bg-crimson/20 text-[var(--status-danger)] border border-crimson/40"
                              : hazard.severity === "warning"
                                ? "bg-amber/20 text-[var(--status-warn)] border border-amber/40"
                                : "bg-emerald/20 text-[var(--status-ok)] border border-emerald/40",
                          )}
                        >
                          {hazard.severity}
                        </span>
                      </div>
                      <div className="mt-1 font-semibold text-[var(--accent)] text-xs">
                        {hazard.telemetry}
                      </div>
                      <p className="mt-1 text-xs text-[var(--text-muted)] leading-relaxed">
                        {hazard.impact}
                      </p>
                      <div className="mt-2 rounded-[var(--radius-sm)] bg-black/40 p-1.5 border border-border/50 text-xs text-[var(--status-ok)]">
                        <div className="font-semibold text-[var(--status-ok)] text-xs">
                          <LocalizedText text="Farmer action checklist:" />
                        </div>
                        {hazard.action}
                      </div>
                    </div>
                  </LeafletComp.Popup>
                </LeafletComp.Marker>
                  );
                })()}
              </Fragment>
            ))}

            {/* Map click listener & bridge */}
            <LeafletClickHandler onPick={onPick} useMapEvents={LeafletComp.useMapEvents} />
            <LeafletRecenter lat={lat} lon={lon} useMap={LeafletComp.useMap} />
            <LeafletBridge
              setMapInstance={(m) => {
                leafletMapRef.current = m;
              }}
              onZoomChange={setGisZoom}
              onAutoSwitchTo3D={handleAutoTransitionTo3D}
              onCenterChange={onPick}
              useMap={LeafletComp.useMap}
              useMapEvents={LeafletComp.useMapEvents}
            />
          </LeafletComp.MapContainer>
        </div>
      ) : null}

      {/* ---------------- SSR & ENGINE LOADING FALLBACK GRID ---------------- */}
      {(!mounted ||
        (viewMode !== "2d" && (!GlobeComponent || !webGLSupported)) ||
        (viewMode === "2d" && !LeafletComp)) &&
        graticuleGridFallback}

      {/* ---------------- LIVE WEBGL / CANVAS METEOROLOGICAL OVERLAYS (WIND STREAMLINES, HEATMAPS, ISOBARS, RADAR) ---------------- */}
      <MeteorologicalCanvasOverlay
        activeLayer={basemapStyle as ZoomEarthLayerId}
        activeSubLayer={basemapSubOption}
        windStreamlinesActive={basemapStyle === "wind"}
        centerLat={lat}
        centerLon={lon}
        zoomLevel={viewMode === "2d" ? gisZoom : Math.round(globeZoom)}
        viewMode={viewMode === "2d" ? "2d" : "3d"}
      />

      {/* Top non-overlapping map overlay row: Left stack (Selected Field + Dynamic Color Scale), Center Stage Pill */}
      <div className="pointer-events-none absolute inset-x-2.5 sm:inset-x-3 top-2.5 sm:top-3 z-20 flex items-start justify-between gap-2 pr-12">
        <div className="flex min-w-0 flex-col items-start gap-2">
          <div
            data-hud-overlay="reticle"
            data-tour="reticle-lock"
            className="pointer-events-auto w-auto max-w-[calc(100vw-5.5rem)] sm:max-w-xs overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-glass)] p-2 sm:p-2.5 shadow-[var(--shadow-hud)] backdrop-blur-xl"
          >
            <div className="flex items-center gap-1.5 sm:gap-2 text-xs font-semibold text-[var(--text-primary)]">
              <Radar className="size-3.5 sm:size-4 shrink-0 text-[var(--accent)]" />
              <span className="truncate">Selected Field</span>
              <span
                className="size-2 shrink-0 rounded-[var(--radius-full)]"
                style={{ backgroundColor: "var(--status-ok)" }}
              />
            </div>
            {meta.regionLabel && (
              <div
                data-hud-overlay="selected-region"
                className="mt-0.5 truncate font-sans text-xs font-semibold text-[var(--accent)]"
                title={meta.regionLabel}
              >
                {meta.regionLabel}
              </div>
            )}
            <div className="mt-1 break-words font-mono text-xs font-medium tabular-nums text-[var(--text-primary)]">
              {Math.abs(lat).toFixed(4)}° {lat >= 0 ? "N" : "S"} · {Math.abs(lon).toFixed(4)}°{" "}
              {lon >= 0 ? "E" : "W"}
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-1 font-mono text-xs">
              <span
                className="rounded-[var(--radius-sm)] border px-1.5 py-0.5 tabular-nums font-medium"
                style={{
                  borderColor: "color-mix(in srgb, var(--status-ok) 45%, transparent)",
                  backgroundColor: "color-mix(in srgb, var(--status-ok) 12%, var(--bg-surface))",
                  color: "var(--status-ok)",
                }}
              >
                NDVI{" "}
                {typeof telemetry.layers.NDVI.value === "number"
                  ? Number(telemetry.layers.NDVI.value.toFixed(2))
                  : telemetry.layers.NDVI.value}{" "}
                {telemetry.layers.NDVI.unit}
              </span>
              {activeLayer !== "NDVI" && (
                <span
                  data-hud-overlay="layer-readout"
                  className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1.5 py-0.5 tabular-nums text-[var(--accent)] font-medium"
                >
                  {activeLayer}{" "}
                  {typeof reading.value === "number"
                    ? Number(reading.value.toFixed(2))
                    : reading.value}{" "}
                  {reading.unit}
                </span>
              )}
              {myCropSummary && (
                <span
                  data-hud-overlay="my-crop-reticle-badge"
                  className="rounded-[var(--radius-sm)] border px-1.5 py-0.5 tabular-nums font-medium"
                  style={{
                    borderColor: myCropSummary.isInSeason
                      ? "color-mix(in srgb, var(--status-ok) 45%, transparent)"
                      : "color-mix(in srgb, var(--status-warn) 45%, transparent)",
                    backgroundColor: myCropSummary.isInSeason
                      ? "color-mix(in srgb, var(--status-ok) 12%, var(--bg-surface))"
                      : "color-mix(in srgb, var(--status-warn) 12%, var(--bg-surface))",
                    color: myCropSummary.isInSeason ? "var(--status-ok)" : "var(--status-warn)",
                  }}
                  title={`${myCropSummary.cycleLabel} · ${myCropSummary.seasonName}`}
                >
                  {myCropSummary.cropName} · {myCropSummary.suitabilityScore}/100
                </span>
              )}
            </div>
            <div
              data-testid="tile-loading-pill"
              role="status"
              aria-live="polite"
              aria-hidden={!tilesLoading}
              className={cn(
                "pointer-events-none mt-1.5 inline-flex items-center gap-1.5 rounded-[var(--radius-full)] border border-[var(--border-hairline)] bg-[var(--surface-glass)] px-2.5 py-1 font-sans text-xs font-medium text-[var(--text-secondary)] shadow-[var(--shadow-hud)] backdrop-blur-md transition-all duration-300 ease-out",
                tilesLoading ? "translate-y-0 opacity-100" : "-translate-y-1 opacity-0",
              )}
            >
              <span
                className={cn(
                  "inline-block size-1.5 shrink-0 rounded-[var(--radius-full)]",
                  tilesLoading && "animate-pulse",
                )}
                style={{ backgroundColor: "var(--accent)" }}
              />
              <LocalizedText text={"Syncing tiles…"} />
            </div>
          </div>

          {(basemapStyle === "wind" ||
            basemapStyle === "temperature" ||
            basemapStyle === "humidity" ||
            basemapStyle === "pressure" ||
            basemapStyle === "precipitation" ||
            basemapStyle === "radar") && (
            <DynamicColorScaleBar
              activeLayer={basemapStyle as ZoomEarthLayerId}
              activeSubLayer={basemapSubOption}
              hoverValue={
                basemapStyle === "wind"
                  ? weatherForecast?.current?.windSpeed
                  : basemapStyle === "temperature"
                    ? weatherForecast?.current?.temperature
                    : basemapStyle === "humidity"
                      ? basemapSubOption === "hum_wetbulb"
                        ? weatherForecast?.current?.wetBulb
                        : weatherForecast?.current?.relativeHumidity
                      : basemapStyle === "pressure"
                        ? weatherForecast?.current?.pressure
                        : weatherForecast?.current?.precipitation
              }
              className="hidden lg:block"
            />
          )}
        </div>

        <div
          data-hud-overlay="zoom-stage-pill"
          className="pointer-events-none hidden xl:inline-flex shrink-0 items-center gap-2 rounded-[var(--radius-full)] border border-[var(--border-subtle)] bg-[var(--bg-glass)] px-3 py-1.5 font-mono text-xs shadow-[var(--shadow-hud)] backdrop-blur-xl"
        >
          <span
            className="size-2 shrink-0 rounded-[var(--radius-full)]"
            style={{ background: zoomStageInfo.color }}
          />
          <span className="font-semibold text-[var(--text-primary)]">{zoomStageInfo.label}</span>
          <span className="text-[var(--text-muted)]">{zoomStageInfo.detail}</span>
          {viewMode === "3d" && (
            <span className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1.5 py-0.5 text-[var(--accent)]">
              {projectionTag}
            </span>
          )}
        </div>
      </div>

      {/* Slim right-edge view, zoom, and location controls */}
      <div
        data-hud-overlay="zoom-controls"
        className="pointer-events-auto absolute right-3 top-3 z-30 flex w-12 flex-col items-center gap-1 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-glass)] p-1.5 shadow-[var(--shadow-hud)] backdrop-blur-xl"
      >
        <div
          data-tour="view-toggle-dock"
          role="group"
          aria-label="Map view controls"
          className="flex flex-col gap-1"
        >
          <Button
            type="button"
            size="icon"
            variant="icon"
            disabled={!webGLSupported}
            aria-label="3D Orbital View"
            aria-pressed={viewMode === "3d"}
            title="3D Orbital View"
            onClick={handleSwitchTo3D}
          >
            <GlobeIcon className="size-4" />
          </Button>
          <Button
            type="button"
            size="icon"
            variant="icon"
            disabled={!webGLSupported || !enable3dTerrain}
            aria-label="3D Field Terrain View"
            aria-pressed={viewMode === "terrain"}
            title="3D Field Terrain View"
            onClick={handleSwitchToTerrain}
          >
            <Mountain className="size-4" />
          </Button>
          <Button
            type="button"
            size="icon"
            variant="icon"
            aria-label="2D Field GIS View"
            aria-pressed={viewMode === "2d"}
            title="2D Field GIS View"
            onClick={handleSwitchTo2D}
          >
            <MapIcon className="size-4" />
          </Button>
        </div>
        <div className="my-0.5 h-px w-full bg-[var(--border-subtle)]" />
        <span
          className="w-full rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] py-1 text-center font-mono text-xs font-semibold tabular-nums text-[var(--accent)]"
          title={
            viewMode === "3d"
              ? `Altitude: ${formatAltitude(globeZoom)}`
              : `Field zoom: ${viewMode === "terrain" ? globeZoom.toFixed(1) : gisZoom.toFixed(1)}`
          }
        >
          Z:{viewMode === "2d" ? currentZoomLevel.toFixed(1) : globeZoom.toFixed(1)}
        </span>
        <Button
          type="button"
          size="icon"
          variant="icon"
          onClick={handleZoomIn}
          title="Zoom in"
          aria-label="Zoom in"
        >
          <Plus className="size-4" />
        </Button>
        <Button
          type="button"
          size="icon"
          variant="icon"
          onClick={handleZoomOut}
          title="Zoom out"
          aria-label="Zoom out"
        >
          <Minus className="size-4" />
        </Button>
        <div className="my-0.5 h-px w-full bg-[var(--border-subtle)]" />
        <Button
          type="button"
          size="icon"
          variant="icon"
          onClick={handleTargetFarm}
          title="Center on target coordinates"
          aria-label="Locate target coordinates"
        >
          <Crosshair className="size-4 text-[var(--status-ok)]" />
        </Button>
        <Button
          type="button"
          size="icon"
          variant="icon"
          onClick={handleFullOrbit}
          title="Full orbit"
          aria-label="Reset to full orbit"
        >
          <Compass className="size-4 text-[var(--accent)]" />
        </Button>
      </div>

      {/* Unified bottom map dock: hazards, satellite layers, and basemap */}
      <div
        data-hud-overlay="layer-switcher"
        data-tour="nasa-telemetry-dock"
        className="pointer-events-none absolute bottom-3 left-3 right-3 z-20 pr-14"
      >
        {isDockMinimized ? (
          <button
            type="button"
            onClick={() => setIsDockMinimized(false)}
            className="btn-secondary pointer-events-auto max-w-full tabular-nums"
            title="Open map controls (L)"
          >
            <Satellite className="size-4 shrink-0 text-[var(--accent)]" />
            <span className="truncate">
              {activeLayer} ·{" "}
              {typeof reading.value === "number" ? Number(reading.value.toFixed(2)) : reading.value}{" "}
              {reading.unit}
            </span>
            <ChevronUp className="size-3.5 shrink-0 text-[var(--text-muted)]" />
          </button>
        ) : (
          <div className="pointer-events-auto flex w-full min-w-0 max-w-full flex-col gap-1.5 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-glass)] p-1.5 sm:p-2 shadow-[var(--shadow-hud)] backdrop-blur-xl">
            <div className="flex min-w-0 items-center gap-1.5">
              <div className="flex shrink-0 items-center gap-1.5">
                <Button
                  type="button"
                  size="pill"
                  variant={showLabels ? "primary" : "secondary"}
                  aria-pressed={showLabels}
                  aria-label={showLabels ? "Hide region and state labels" : "Show region and state labels"}
                  onClick={() => setShowLabels((visible) => !visible)}
                  title={showLabels ? "Hide region & state labels" : "Show region & state labels"}
                  className="shrink-0"
                >
                  {showLabels ? (
                    <Eye className="size-3.5 text-[var(--accent)]" />
                  ) : (
                    <EyeOff className="size-3.5" />
                  )}
                  Labels
                </Button>
                <Button
                  type="button"
                  size="pill"
                  variant={hazardsVisible ? "primary" : "secondary"}
                  aria-pressed={hazardsVisible}
                  aria-label={
                    hazardsVisible ? "Turn hazard overlays off" : "Turn hazard overlays on"
                  }
                  onClick={() => setHazardsVisible((visible) => !visible)}
                  title={hazardsVisible ? "Turn hazard overlays off" : "Turn hazard overlays on"}
                  className="shrink-0"
                >
                  <AlertTriangle
                    className={cn("size-3.5", hazardsVisible && "text-[var(--status-warn)]")}
                  />
                  Hazards
                </Button>
                {hazardsVisible && (
                  <span className="hidden rounded-[var(--radius-full)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 font-mono text-xs text-[var(--status-warn)] sm:inline-flex">
                    {activeMapHazards.length} active
                  </span>
                )}
              </div>
              <div
                data-hud-overlay="hazard-filter"
                aria-label="Hazard filters"
                className="relative min-w-0 flex-1 overflow-hidden"
              >
                <div
                  className="flex snap-x snap-mandatory items-center gap-1.5 overflow-x-auto no-scrollbar px-2 py-1"
                  style={{
                    maskImage:
                      "linear-gradient(to right, transparent, black 14px, black calc(100% - 14px), transparent)",
                  }}
                >
                  {(
                    [
                      ["all", "All"],
                      ["fire", "Fires"],
                      ["wind", "Wind"],
                      ["cyclone", "Storms"],
                      ["earthquake", "Seismic"],
                    ] as const
                  ).map(([filter, label]) => (
                    <button
                      key={filter}
                      type="button"
                      aria-pressed={hazardFilter === filter}
                      onClick={() => setHazardFilter(filter)}
                      className={cn(
                        hazardFilter === filter ? "btn-primary" : "btn-secondary",
                        "snap-start shrink-0",
                      )}
                    >
                      {label}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={handleFitAllHazards}
                    className="btn-secondary snap-start shrink-0"
                  >
                    Fit All
                  </button>
                </div>
              </div>
              <div data-tour="basemap-switcher" className="shrink-0">
                <MapLayerSwitcher
                  currentStyle={basemapStyle}
                  onStyleChange={handleBasemapStyleChange}
                  activeSubOption={basemapSubOption}
                  onSubOptionChange={setBasemapSubOption}
                  onOpenInfoModal={(style) => {
                    setInfoModalLayerId(style as ZoomEarthLayerId);
                    setShowLayerInfoModal(true);
                  }}
                  showLabels={showLabels}
                  onToggleLabels={setShowLabels}
                  enable3dTerrain={enable3dTerrain}
                  onToggle3dTerrain={(enabled) => {
                    setEnable3dTerrain(enabled);
                    if (!enabled && viewMode === "terrain") {
                      globeApiRef.current?.setPitch(0);
                      setViewMode("3d");
                    }
                  }}
                  viewMode={viewMode}
                  coordinates={{ lat, lon }}
                  compact
                />
              </div>
              <button
                type="button"
                onClick={() => setIsDockMinimized(true)}
                aria-label="Collapse map controls"
                title="Collapse map controls (L)"
                className="btn-icon hidden sm:inline-flex"
              >
                <ChevronDown className="size-4" />
              </button>
            </div>

            <div
              role="radiogroup"
              aria-label="Satellite map layers"
              className="relative min-w-0 overflow-hidden"
            >
              <div
                className="flex snap-x snap-mandatory items-center gap-1.5 overflow-x-auto no-scrollbar px-2 py-1"
                style={{
                  maskImage:
                    "linear-gradient(to right, transparent, black 14px, black calc(100% - 14px), transparent)",
                }}
              >
                {(
                  [
                    ["NDVI", "MODIS Terra"],
                    ["ECOSTRESS ESI", "ECOSTRESS"],
                    ["SMAP Moisture", "SMAP Moisture"],
                    ["GPM Rain", "GPM IMERG"],
                  ] as const
                ).map(([layer, label]) => {
                  const selected = activeLayer === layer;
                  return (
                    <button
                      key={layer}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      aria-label={label}
                      onClick={() => handleSelectTelemetryLayer(layer)}
                      className={cn(
                        selected ? "btn-primary" : "btn-secondary",
                        "snap-start shrink-0",
                      )}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ---------------- CENTER LAYER EXPLANATION MODAL (WITH BLUE "OK" BUTTON) ---------------- */}
      <LayerInfoModal
        layerId={infoModalLayerId}
        subLayerId={basemapSubOption}
        open={showLayerInfoModal}
        onClose={() => setShowLayerInfoModal(false)}
      />
    </div>
  );
}

// Dedicated high-z-index non-interactive Leaflet labels pane (Esri Reference tiles + bundled state/country labels)
function LeafletLabelsLayer({
  LeafletComp,
  showLabels,
  basemapStyle,
  zoom,
  targetLat,
  targetLon,
}: {
  LeafletComp: LeafletBundle;
  showLabels: boolean;
  basemapStyle: BasemapStyle;
  zoom: number;
  targetLat: number;
  targetLon: number;
}) {
  const map = LeafletComp.useMap();
  const [paneReady, setPaneReady] = useState(false);
  const [viewTick, setViewTick] = useState(0);

  useEffect(() => {
    if (!map) return;
    if (typeof map.createPane === "function") {
      const existing = map.getPane?.("labelsPane");
      const pane = existing ?? map.createPane("labelsPane");
      pane.classList.add("leaflet-labels-pane");
      pane.style.zIndex = "650";
      pane.style.pointerEvents = "none";
    }
    setPaneReady(true);
  }, [map]);

  LeafletComp.useMapEvents({
    zoomend() {
      setViewTick((n) => n + 1);
    },
    moveend() {
      setViewTick((n) => n + 1);
    },
  });

  const tone = labelToneForBasemap(basemapStyle);
  const visibleLabels = useMemo(() => {
    if (!showLabels || !paneReady) return [];
    const currentZoom = map?.getZoom?.() ?? zoom;
    const candidates = filterRegionLabelsForZoom(currentZoom).sort((a, b) => b.priority - a.priority);

    // If map projection helpers aren't ready (e.g., jsdom), return all zoom-filtered labels.
    if (typeof map?.latLngToContainerPoint !== "function" || typeof map?.getSize !== "function") {
      return candidates;
    }

    const size = map.getSize();
    const placedBoxes: Array<{ minX: number; maxX: number; minY: number; maxY: number }> = [];
    if (currentZoom >= 6) {
      const targetPt = map.latLngToContainerPoint([targetLat, targetLon]);
      placedBoxes.push({
        minX: targetPt.x - 28,
        maxX: targetPt.x + 28,
        minY: targetPt.y - 28,
        maxY: targetPt.y + 28,
      });
    }

    const out: ZoomFilteredRegionLabel[] = [];
    for (const entry of candidates) {
      const pt = map.latLngToContainerPoint([entry.lat, entry.lng]);
      if (pt.x < -30 || pt.x > size.x + 30 || pt.y < -30 || pt.y > size.y + 30) continue;

      const approxHalfW = Math.max(24, entry.name.length * 4.2);
      const approxHalfH = 10;
      const box = {
        minX: pt.x - approxHalfW,
        maxX: pt.x + approxHalfW,
        minY: pt.y - approxHalfH,
        maxY: pt.y + approxHalfH,
      };
      const overlaps = placedBoxes.some(
        (b) =>
          box.minX < b.maxX && box.maxX > b.minX && box.minY < b.maxY && box.maxY > b.minY,
      );
      if (overlaps) continue;
      placedBoxes.push(box);
      out.push(entry);
    }
    return out;
  }, [showLabels, paneReady, map, zoom, targetLat, targetLon, viewTick]);

  if (!showLabels || !paneReady) return null;

  return (
    <>
      <LeafletComp.TileLayer
        key={`2d-labels-${basemapStyle}`}
        url={globeLabelsTileUrl(basemapStyle)}
        pane="labelsPane"
        maxZoom={18}
        opacity={basemapStyle === "dark" ? 0.92 : 0.88}
        attribution="Labels &copy; Esri"
      />
      {visibleLabels.map((entry) => {
        const classes = [
          "region-map-label",
          entry.tier === "country" ? "region-map-label--country" : "region-map-label--state",
          entry.subtle ? "region-map-label--subtle" : "",
        ]
          .filter(Boolean)
          .join(" ");
        return (
          <LeafletComp.Marker
            key={`region-label-${entry.tier}-${entry.name}`}
            position={[entry.lat, entry.lng]}
            pane="labelsPane"
            interactive={false}
            icon={
              new LeafletComp.L.DivIcon({
                className: "region-map-label-marker",
                html: `<span class="${classes}" data-label-tier="${entry.tier}" data-label-tone="${tone}">${escapeHtml(entry.name)}</span>`,
                iconSize: [0, 0],
                iconAnchor: [0, 0],
              })
            }
          />
        );
      })}
    </>
  );
}

// Leaflet click listener component
function LeafletClickHandler({
  onPick,
  useMapEvents,
}: {
  onPick: (lat: number, lon: number) => void;
  useMapEvents: LeafletBundle["useMapEvents"];
}) {
  useMapEvents({
    click(e) {
      if (e?.latlng) {
        onPick(Math.round(e.latlng.lat * 10000) / 10000, Math.round(e.latlng.lng * 10000) / 10000);
      }
    },
  });
  return null;
}

// Leaflet map center updater with smooth flyTo animation that preserves user's 2D field zoom & prevents jitter snapping
function LeafletRecenter({
  lat,
  lon,
  useMap,
}: {
  lat: number;
  lon: number;
  useMap: LeafletBundle["useMap"];
}) {
  const map = useMap();
  const prevCenterRef = useRef<{ lat: number; lon: number } | null>(null);

  useEffect(() => {
    if (!isLeafletMapAlive(map)) return;

    if (prevCenterRef.current) {
      const dLat = Math.abs(prevCenterRef.current.lat - lat);
      const dLon = Math.abs(prevCenterRef.current.lon - lon);
      // Skip micro-jitter (< 0.005 deg ~ 550m) so user's zoomed-in field exploration and pan position are strictly preserved
      if (dLat < 0.005 && dLon < 0.005) {
        return;
      }
    }
    prevCenterRef.current = { lat, lon };

    // Strictly preserve user's current zoom level: never reset zoom back out
    const currentZoom = typeof map.getZoom === "function" ? Math.max(map.getZoom(), 13) : 13;
    if (typeof map.flyTo === "function") {
      map.flyTo([lat, lon], currentZoom, { animate: true, duration: 1.0 });
    } else if (typeof map.panTo === "function") {
      map.panTo([lat, lon], { animate: true });
    }
  }, [lat, lon, map]);
  return null;
}

// Leaflet bridge to store map instance and sync zoom state
function LeafletBridge({
  setMapInstance,
  onZoomChange,
  onAutoSwitchTo3D,
  onCenterChange,
  useMap,
  useMapEvents,
}: {
  setMapInstance: (m: LeafletMapInstance | null) => void;
  onZoomChange: (z: number) => void;
  onAutoSwitchTo3D?: () => void;
  onCenterChange?: (lat: number, lon: number) => void;
  useMap: LeafletBundle["useMap"];
  useMapEvents: LeafletBundle["useMapEvents"];
}) {
  const map = useMap();
  useEffect(() => {
    if (map) {
      setMapInstance(map);
      if (typeof map.getZoom === "function") {
        onZoomChange(map.getZoom());
      }
      safeInvalidateSize(map);
      const timer = setTimeout(() => safeInvalidateSize(map), 150);
      return () => {
        clearTimeout(timer);
        // Drop the reference so resize/zoom handlers never reach a removed map
        setMapInstance(null);
      };
    }
    return undefined;
  }, [map, setMapInstance, onZoomChange]);

  useMapEvents({
    zoomend(e) {
      if (e?.target && typeof e.target.getZoom === "function") {
        const z = e.target.getZoom();
        onZoomChange(z);
        if (z <= 2 && onAutoSwitchTo3D) {
          onAutoSwitchTo3D();
        }
      }
    },
    moveend(e) {
      const center = e?.target?.getCenter?.();
      if (center)
        onCenterChange?.(
          Math.round(center.lat * 10000) / 10000,
          Math.round(center.lng * 10000) / 10000,
        );
    },
  });
  return null;
}
