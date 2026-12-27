import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { RefreshCw } from "lucide-react";
import { useIsMobile } from "@/hooks/use-mobile";
import { DashboardSidebar, TABS } from "@/components/agro/DashboardSidebar";
import { CommandBar } from "@/components/agro/CommandBar";
import { GlobeContainer } from "@/components/agro/GlobeContainer";
import { ForecastAtmospherePanel } from "@/components/hud/ZoomEarthSidebar";
import type { BasemapStyle } from "@/components/map/MapLayerSwitcher";
import type { ZoomEarthLayerId } from "@/types/zoomEarthLayers";
import { AuthGate } from "@/components/auth/AuthGate";
import { CosmicAuthPage } from "@/components/CosmicAuthPage";
import { UserProfileModal } from "@/components/UserProfileModal";
import type { UserProfile } from "@/types/userProfile";
import { toast } from "sonner";
import {
  PlantHealthRadar,
  PowerChart,
  SoilMoistureChart,
  WaterBudgetChart,
} from "@/components/agro/TelemetryCharts";
import { HazardMatrixSlot } from "@/components/agro/HazardMatrixSlot";
import { CropEngineSlot } from "@/components/agro/CropEngineSlot";
import { FieldShiftCropAdvisor } from "@/components/agro/FieldShiftCropAdvisor";
import { MyCropAndCarePanel } from "@/components/agro/MyCropAndCarePanel";
import { SeasonIndicatorWidget, type GpsLockMode } from "@/components/agro/SeasonIndicatorWidget";
import { CropPickerModal } from "@/components/agro/CropPickerModal";
import { CropAccountsStrip } from "@/components/agro/CropAccountsStrip";
import {
  CROP_ACCOUNTS_EVENT,
  createCropAccount,
  deleteCropAccount,
  getActiveCropAccountId,
  loadCropAccounts,
  type CropAccount,
} from "@/services/cropAccountsService";
import { deleteAllPhotosForAccount } from "@/services/cropPhotoDb";
import { readUserStorageRaw } from "@/services/userStorage";
import {
  LIVE_TIME_STEP_INDEX,
  TimePlayerPill,
  ZOOM_EARTH_TIME_STEPS,
  formatOffsetDate,
} from "@/components/hud/TimePlayerPill";
import {
  DEFAULT_MY_CROP_ID,
  computeCropCycleStatus,
  detectActiveSeason,
  evaluateCatalogCropSuitability,
  evaluateCropSeasonAlignment,
  getCatalogCropById,
  loadMyCropState,
  saveMyCropState,
  type MyCropState,
} from "@/services/cropCareAndSeasonEngine";
import {
  buildBaselineDailyForecast,
  fetchDailyCropForecast,
  type DailyForecastSource,
  type DailyMeteorologyPoint,
} from "@/services/openMeteoDailyService";
import { GranuleInspector } from "@/components/agro/GranuleInspector";
import { PlantPillarList } from "@/components/agro/PlantPillarList";
import { generateTelemetry } from "@/services/mockNasaTelemetry";
import { fetchLiveTelemetry, type LiveApiStatus } from "@/services/nasaLiveApiService";
import { AgroDecisionCard } from "@/components/agro/AgroDecisionCard";
import { NasaMissionBriefModal } from "@/components/NasaMissionBriefModal";
import { FarmerAdvisoryModal } from "@/components/HazardAlertCenter";
import { GuidedTourOverlay } from "@/components/tutorial/GuidedTourOverlay";
import { VibeCosmicBackground } from "@/components/ui/VibeCosmicBackground";
import {
  clampCoords,
  computeKoppenClimateZone,
  consumePendingUrlCoords,
  getStoredLocation,
  getUrlCoords,
  isInsecureLanContext,
  peekPendingUrlCoords,
  reverseGeocodeAndElevation,
  saveStoredLocation,
  syncUrlCoords,
} from "@/utils/preciseLocation";
import { findNearestRegion } from "@/lib/regionLabels";
import type {
  AgroTelemetry,
  DashboardTab,
  Irrigation,
  MapLayer,
  Scenario,
  Season,
} from "@/types/agroSpace";
import { LocalizedText } from "@/components/i18n/LocalizedText";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "AgroSpace Nexus — Precision Agriculture & Multi-Hazard HUD" },
      {
        name: "description",
        content:
          "Satellite-powered farm HUD: plant health, soil moisture, groundwater, crop water budgets and 8 hazard alerts for any field on Earth.",
      },
      { property: "og:title", content: "AgroSpace Nexus — Precision Agriculture HUD" },
      {
        property: "og:description",
        content:
          "NASA-style telemetry for plant health, groundwater, crops and multi-hazard alerts.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AgroSpaceAppRoot,
});

function AgroSpaceAppRoot() {
  const [liveFlyTarget, setLiveFlyTarget] = useState<{
    lat: number;
    lon: number;
    label: string;
  } | null>(null);

  return (
    <AuthGate
      onLiveLocationAcquired={(lat, lon, label) => {
        setLiveFlyTarget({ lat, lon, label });
      }}
    >
      {({ user, onSignOut, onSwitchAccount, onUpdateUser }) => (
        <AgroSpaceDashboard
          user={user}
          onSignOut={onSignOut}
          onSwitchAccount={onSwitchAccount}
          onUpdateUser={onUpdateUser}
          liveTarget={liveFlyTarget}
        />
      )}
    </AuthGate>
  );
}

interface AgroSpaceDashboardProps {
  user?: UserProfile | null;
  onSignOut?: () => void;
  onSwitchAccount?: () => void;
  onUpdateUser?: (u: UserProfile) => void;
  liveTarget?: { lat: number; lon: number; label: string } | null;
}

function AgroSpaceDashboard({
  user,
  onSignOut,
  onSwitchAccount,
  onUpdateUser,
  liveTarget,
}: AgroSpaceDashboardProps) {
  const isMobile = useIsMobile();
  const [collapsed, setCollapsed] = useState(true);
  const [isPinned, setIsPinned] = useState(false);
  const [tab, setTab] = useState<DashboardTab>("overview");

  // Keyboard shortcut listener for Tab or H (Toggle Orbital Dock)
  useEffect(() => {
    const handleKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === "Tab" || e.key.toLowerCase() === "h") {
        e.preventDefault();
        setCollapsed((c) => !c);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const handleMapInteraction = useCallback(() => {
    if (!isPinned) {
      setCollapsed(true);
    }
  }, [isPinned]);

  const [initialCoords] = useState<{ lat: number; lon: number; label?: string }>(() => {
    if (typeof window !== "undefined") {
      const urlCoords = getUrlCoords();
      if (urlCoords) return urlCoords;
      const pendingCoords = peekPendingUrlCoords();
      if (pendingCoords) return pendingCoords;
      const stored = getStoredLocation(user?.id);
      if (stored) return stored;
    }
    return { lat: 12.6622, lon: 77.4503 };
  });

  const SSR_REFERENCE_MS = Date.UTC(2026, 11, 1, 12, 0, 0);

  const navigate = useNavigate();
  const [lat, setLat] = useState(initialCoords.lat);
  const [lon, setLon] = useState(initialCoords.lon);
  const [borewellDepth, setBorewellDepth] = useState(60);
  const [irrigation, setIrrigation] = useState<Irrigation>("Borewell");
  const [myCropState, setMyCropState] = useState<MyCropState>({
    cropId: DEFAULT_MY_CROP_ID,
    plantingDate: "",
    growthStage: "Auto",
  });
  const [cropAccounts, setCropAccounts] = useState<CropAccount[]>([]);
  const [showCropPickerModal, setShowCropPickerModal] = useState(false);
  const [gpsMode, setGpsMode] = useState<GpsLockMode>("map-fallback");
  const [timeStepIndex, setTimeStepIndex] = useState<number>(
    LIVE_TIME_STEP_INDEX >= 0 ? LIVE_TIME_STEP_INDEX : 4,
  );
  const [isTimePlaying, setIsTimePlaying] = useState(false);
  const [customClockDate, setCustomClockDate] = useState("");
  const [liveClockTick, setLiveClockTick] = useState(SSR_REFERENCE_MS);
  const [season, setSeason] = useState<Season>(
    () =>
      detectActiveSeason(
        initialCoords.lat,
        initialCoords.lon,
        new Date(SSR_REFERENCE_MS),
        initialCoords.label,
      ).hydroSeason,
  );
  const [scenario, setScenario] = useState<Scenario>("Nominal");
  const [activeLayer, setActiveLayer] = useState<MapLayer>("NDVI");
  const [mapBasemap, setMapBasemap] = useState<BasemapStyle>("satellite");
  const [opacity, setOpacity] = useState(70);

  const [locationMeta, setLocationMeta] = useState<{
    label: string;
    zone: string;
    elevationM: number;
  } | null>(null);

  const [operator, setOperator] = useState<UserProfile | null>(user ?? null);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [showMissionBriefModal, setShowMissionBriefModal] = useState(false);
  const [showAdvisoryReportModal, setShowAdvisoryReportModal] = useState(false);
  const [showTour, setShowTour] = useState(false);

  // Auto-launch guided tutorial tour for first-time visitors / hackathon judges after 1200ms
  useEffect(() => {
    if (typeof window === "undefined") return;
    const completed = readUserStorageRaw("settings", user?.id);
    if (completed !== "tour_completed") {
      const timer = setTimeout(() => {
        setShowTour(true);
      }, 1200);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [user?.id]);

  useEffect(() => {
    if (user) {
      setOperator(user);
    }
  }, [user]);

  useEffect(() => {
    if (liveTarget) {
      setLocation(liveTarget.lat, liveTarget.lon, liveTarget.label);
    }
  }, [liveTarget]);

  useEffect(() => {
    if (isMobile) setCollapsed(true);
  }, [isMobile]);

  // Synchronize initial location from URL query (?lat=...&lon=...) / pending OAuth deep-link / localStorage + popstate
  useEffect(() => {
    const applyDeepLink = (coords: { lat: number; lon: number }, labelHint?: string) => {
      setLat(coords.lat);
      setLon(coords.lon);
      const synZone = computeKoppenClimateZone(coords.lat, coords.lon);
      const stored = getStoredLocation(user?.id);
      const existingFriendly =
        labelHint ||
        (stored &&
        stored.label &&
        !stored.label.startsWith("Field ") &&
        Math.abs(stored.lat - coords.lat) < 0.05 &&
        Math.abs(stored.lon - coords.lon) < 0.05
          ? stored.label
          : null);
      setLocationMeta({
        label:
          existingFriendly ||
          findNearestRegion(coords.lat, coords.lon)?.label ||
          `Field ${Math.abs(coords.lat).toFixed(4)}°${coords.lat >= 0 ? "N" : "S"}, ${Math.abs(coords.lon).toFixed(4)}°${coords.lon >= 0 ? "E" : "W"}`,
        zone: synZone,
        elevationM: 500,
      });
      saveStoredLocation(coords.lat, coords.lon, existingFriendly || undefined, user?.id);
      syncUrlCoords(coords.lat, coords.lon);
    };

    const pending = consumePendingUrlCoords();
    const urlCoords = getUrlCoords() ?? pending;
    if (urlCoords) {
      applyDeepLink(urlCoords);
    } else {
      const stored = getStoredLocation(user?.id);
      if (stored) {
        applyDeepLink({ lat: stored.lat, lon: stored.lon }, stored.label);
      }
    }

    const onPopState = () => {
      const nextUrlCoords = getUrlCoords();
      if (nextUrlCoords) {
        applyDeepLink(nextUrlCoords);
      }
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  // Dynamic reverse-geocoding, elevation, and Köppen climate zone calculation on lat/lon changes
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      reverseGeocodeAndElevation(lat, lon, controller.signal)
        .then((res) => {
          if (!active) return;
          setLocationMeta((prev) => {
            // If reverseGeocodeAndElevation returned a raw "Field ..." fallback but we already have a friendly name, keep the friendly name
            if (prev?.label && !prev.label.startsWith("Field ") && res.label.startsWith("Field ")) {
              return {
                ...res,
                label: prev.label,
              };
            }
            return res;
          });
        })
        .catch(() => undefined);
    }, 400);
    return () => {
      active = false;
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [lat, lon]);

  const fallbackTelemetry = useMemo(
    () => generateTelemetry({ lat, lon, borewellDepth, season, scenario, irrigation }),
    [lat, lon, borewellDepth, season, scenario, irrigation],
  );

  const [liveTelemetry, setLiveTelemetry] = useState<AgroTelemetry | null>(null);
  const [liveStatus, setLiveStatus] = useState<LiveApiStatus | null>(null);
  const [isLoadingLive, setIsLoadingLive] = useState(false);
  const [liveFetchError, setLiveFetchError] = useState(false);
  const [liveRetryTick, setLiveRetryTick] = useState(0);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    setIsLoadingLive(true);
    setLiveFetchError(false);
    setLiveTelemetry(null);

    const timer = window.setTimeout(() => {
      fetchLiveTelemetry(
        { lat, lon, borewellDepth, season, scenario, irrigation },
        { signal: controller.signal, activeLayer, activeView: tab, lazyLayerOnly: true },
      )
        .then((res) => {
          if (!active) return;
          setLiveTelemetry(res.telemetry);
          setLiveStatus(res.status);
          setLiveFetchError(false);
          setIsLoadingLive(false);
        })
        .catch(() => {
          if (!active || controller.signal.aborted) return;
          setLiveTelemetry(null);
          setLiveFetchError(true);
          setIsLoadingLive(false);
        });
    }, 350);

    return () => {
      active = false;
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [lat, lon, borewellDepth, season, scenario, irrigation, activeLayer, tab, liveRetryTick]);

  const baseTelemetry = liveTelemetry ?? fallbackTelemetry;

  // Augment telemetry with dynamic reverse-geocoded location, climate zone, and elevation
  const telemetry = useMemo(() => {
    if (!locationMeta) return baseTelemetry;
    return {
      ...baseTelemetry,
      meta: {
        ...baseTelemetry.meta,
        regionLabel: locationMeta.label || baseTelemetry.meta.regionLabel,
        climateZone: locationMeta.zone || baseTelemetry.meta.climateZone,
        elevationM: locationMeta.elevationM || baseTelemetry.meta.elevationM,
      },
    };
  }, [baseTelemetry, locationMeta]);

  const setLocation = (la: number, lo: number, label?: string) => {
    const { lat: fixedLat, lon: fixedLon } = clampCoords(la, lo);
    const dLat = Math.abs(fixedLat - lat);
    const dLon = Math.abs(fixedLon - lon);
    const isSignificantMove = dLat > 0.05 || dLon > 0.05;

    setLat(fixedLat);
    setLon(fixedLon);
    const synZone = computeKoppenClimateZone(fixedLat, fixedLon);
    const rawCoordsFallback =
      findNearestRegion(fixedLat, fixedLon)?.label ||
      `Field ${Math.abs(fixedLat).toFixed(4)}°${fixedLat >= 0 ? "N" : "S"}, ${Math.abs(fixedLon).toFixed(4)}°${fixedLon >= 0 ? "E" : "W"}`;

    setLocationMeta((prev) => {
      // 1. If explicit friendly label is passed (not starting with "Field "), always use it
      const isExplicitFriendly = Boolean(label && !label.startsWith("Field "));
      if (isExplicitFriendly && label) {
        return {
          label,
          zone: synZone,
          elevationM: prev?.elevationM ?? 500,
        };
      }
      // 2. If we already have a resolved friendly place name (not starting with "Field ")
      // and the coordinate shift is minor (<= 0.05 degrees ~ 5.5km), strictly keep the friendly name to prevent flickering!
      if (prev?.label && !prev.label.startsWith("Field ") && !isSignificantMove) {
        return {
          label: prev.label,
          zone: synZone,
          elevationM: prev?.elevationM ?? 500,
        };
      }
      return {
        label: label || rawCoordsFallback,
        zone: synZone,
        elevationM: prev?.elevationM ?? 500,
      };
    });
    saveStoredLocation(fixedLat, fixedLon, label, user?.id);
    syncUrlCoords(fixedLat, fixedLon);
  };
  const activeHazards = telemetry.hazards.filter(
    (h) => h.severity === "critical" || h.severity === "warning",
  ).length;
  const tabLabel = TABS.find((t) => t.id === tab)?.label;

  const handleMyCropChange = useCallback(
    (next: MyCropState) => {
      setMyCropState(next);
      saveMyCropState(next, user?.id);
    },
    [user?.id],
  );

  // Hydrate persisted My Crop state & crop accounts strictly scoped to active user + sync live clock
  useEffect(() => {
    setMyCropState(loadMyCropState(user?.id));
    setCropAccounts(loadCropAccounts(user?.id));
    setLiveClockTick(Date.now());

    const syncAccounts = () => setCropAccounts(loadCropAccounts(user?.id));
    window.addEventListener(CROP_ACCOUNTS_EVENT, syncAccounts);

    if (isInsecureLanContext()) {
      setGpsMode("lan-fallback");
    } else if (
      !getUrlCoords() &&
      !getStoredLocation(user?.id) &&
      typeof navigator !== "undefined" &&
      "geolocation" in navigator
    ) {
      setGpsMode("locating");
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const nextLat = Math.round(pos.coords.latitude * 10000) / 10000;
          const nextLon = Math.round(pos.coords.longitude * 10000) / 10000;
          setLat(nextLat);
          setLon(nextLon);
          saveStoredLocation(nextLat, nextLon, undefined, user?.id);
          setGpsMode("gps-locked");
        },
        () => {
          setGpsMode("map-fallback");
        },
        { enableHighAccuracy: false, timeout: 4500, maximumAge: 300_000 },
      );
    }

    const id = window.setInterval(() => setLiveClockTick(Date.now()), 60_000);
    return () => {
      window.clearInterval(id);
      window.removeEventListener(CROP_ACCOUNTS_EVENT, syncAccounts);
    };
  }, [user?.id]);

  const handleSyncGps = useCallback(() => {
    if (isInsecureLanContext()) {
      setGpsMode("lan-fallback");
      toast.info(
        `Browser geolocation requires HTTPS on LAN. Using selected map coordinates (${lat.toFixed(4)}°, ${lon.toFixed(4)}°).`,
      );
      return;
    }
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      setGpsMode("map-fallback");
      toast.info("Geolocation unavailable in this browser; using selected map coordinates.");
      return;
    }
    setGpsMode("locating");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const nextLat = Math.round(pos.coords.latitude * 10000) / 10000;
        const nextLon = Math.round(pos.coords.longitude * 10000) / 10000;
        setLat(nextLat);
        setLon(nextLon);
        saveStoredLocation(nextLat, nextLon, undefined, user?.id);
        syncUrlCoords(nextLat, nextLon);
        setGpsMode("gps-locked");
        toast.success(`GPS coordinates locked (${nextLat}°, ${nextLon}°)`);
      },
      () => {
        setGpsMode("map-fallback");
        toast.info("Could not acquire GPS fix; keeping selected map coordinates.");
      },
      { enableHighAccuracy: true, timeout: 6000, maximumAge: 60_000 },
    );
  }, [lat, lon]);

  // Timeline playback interval for TimePlayerPill
  useEffect(() => {
    if (!isTimePlaying) return undefined;
    const id = window.setInterval(() => {
      setCustomClockDate("");
      setTimeStepIndex((prev) => (prev + 1) % ZOOM_EARTH_TIME_STEPS.length);
    }, 2200);
    return () => window.clearInterval(id);
  }, [isTimePlaying]);

  const activeTimeStep =
    ZOOM_EARTH_TIME_STEPS[timeStepIndex] ?? ZOOM_EARTH_TIME_STEPS[LIVE_TIME_STEP_INDEX];
  const isTimeScrubbed = Boolean(customClockDate) || (activeTimeStep?.offsetDays ?? 0) !== 0;

  const referenceDate = useMemo(() => {
    if (customClockDate && /^\d{4}-\d{2}-\d{2}$/.test(customClockDate)) {
      const parts = customClockDate.split("-").map((n) => Number.parseInt(n, 10));
      return new Date(parts[0] || 2026, (parts[1] || 1) - 1, parts[2] || 1, 12, 0, 0);
    }
    const base = new Date(liveClockTick);
    const offset = activeTimeStep?.offsetDays ?? 0;
    return offset === 0 ? base : formatOffsetDate(base, offset);
  }, [customClockDate, liveClockTick, activeTimeStep]);

  const detectedSeason = useMemo(
    () => detectActiveSeason(lat, lon, referenceDate, telemetry.meta.regionLabel),
    [lat, lon, referenceDate, telemetry.meta.regionLabel],
  );

  // Sync hydrological season parameter automatically when location/time-scrubber changes
  useEffect(() => {
    setSeason(detectedSeason.hydroSeason);
  }, [detectedSeason.hydroSeason]);

  const selectedMyCrop = useMemo(
    () => getCatalogCropById(myCropState.cropId),
    [myCropState.cropId],
  );

  const myCropCycle = useMemo(
    () =>
      computeCropCycleStatus(
        selectedMyCrop,
        myCropState.plantingDate,
        myCropState.growthStage,
        referenceDate,
      ),
    [selectedMyCrop, myCropState.plantingDate, myCropState.growthStage, referenceDate],
  );

  const myCropAlignment = useMemo(
    () => evaluateCropSeasonAlignment(selectedMyCrop, detectedSeason),
    [selectedMyCrop, detectedSeason],
  );

  const myCropSuitability = useMemo(
    () => evaluateCatalogCropSuitability(selectedMyCrop, telemetry),
    [selectedMyCrop, telemetry],
  );

  const activeCropAccount = useMemo(() => {
    const activeId = getActiveCropAccountId(user?.id);
    return cropAccounts.find((account) => account.id === activeId) ?? cropAccounts[0] ?? null;
  }, [cropAccounts, user?.id]);

  const myCropMapSummary = useMemo(
    () => ({
      cropName: activeCropAccount?.cropName ?? selectedMyCrop.name,
      cycleLabel: myCropCycle.stageBadgeLabel,
      seasonName: detectedSeason.name,
      isInSeason: myCropAlignment.isInSeason,
      suitabilityScore: myCropSuitability.score,
      acres: activeCropAccount?.acres ?? 1,
      fieldLat: activeCropAccount?.lat ?? lat,
      fieldLon: activeCropAccount?.lon ?? lon,
      healthScore: telemetry.plantHealth.overall,
    }),
    [
      activeCropAccount,
      selectedMyCrop.name,
      myCropCycle.stageBadgeLabel,
      detectedSeason.name,
      myCropAlignment.isInSeason,
      myCropSuitability.score,
      lat,
      lon,
      telemetry.plantHealth.overall,
    ],
  );

  const [dailyForecast, setDailyForecast] = useState<DailyMeteorologyPoint[]>(() =>
    buildBaselineDailyForecast(
      initialCoords.lat,
      initialCoords.lon,
      fallbackTelemetry.power,
      new Date(SSR_REFERENCE_MS),
    ),
  );
  const [dailyForecastSource, setDailyForecastSource] =
    useState<DailyForecastSource>("NASA POWER Baseline");
  const [dailyForecastLoading, setDailyForecastLoading] = useState(false);
  const [forecastRetryTick, setForecastRetryTick] = useState(0);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    setDailyForecastLoading(true);

    fetchDailyCropForecast(lat, lon, {
      powerPoints: telemetry.power,
      referenceDate,
      signal: controller.signal,
    })
      .then((res) => {
        if (!active) return;
        setDailyForecast(res.days);
        setDailyForecastSource(res.source);
        setDailyForecastLoading(false);
      })
      .catch(() => {
        if (!active || controller.signal.aborted) return;
        setDailyForecast(buildBaselineDailyForecast(lat, lon, telemetry.power, referenceDate, 8));
        setDailyForecastSource("NASA POWER Baseline");
        setDailyForecastLoading(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [lat, lon, telemetry.power, referenceDate, forecastRetryTick]);

  return (
    <div className="relative flex min-h-[100dvh] w-full max-w-full overflow-x-clip">
      {/* GitHub + Linear + DeepMind GPU-Accelerated Cosmic Background */}
      <VibeCosmicBackground />

      <DashboardSidebar
        isMobile={isMobile}
        collapsed={collapsed}
        onToggle={() => setCollapsed((c) => !c)}
        isPinned={isPinned}
        onTogglePin={() => setIsPinned((p) => !p)}
        tab={tab}
        onTab={setTab}
        lat={lat}
        lon={lon}
        onPreset={(p) => setLocation(p.lat, p.lon, p.name)}
        activeHazards={activeHazards}
        operator={operator}
        onOpenAuth={() => (operator ? setShowSettingsModal(true) : setShowAuthModal(true))}
        onOpenSettings={() => setShowSettingsModal(true)}
      />

      <main className="min-w-0 w-full flex-1 overflow-x-clip pb-20 md:pb-0">
        <h1 className="sr-only">
          {<LocalizedText text={"AgroSpace Nexus — Precision Agriculture & Multi-Hazard HUD"} />}
        </h1>
        <CommandBar
          isMobile={isMobile}
          lat={lat}
          lon={lon}
          borewellDepth={borewellDepth}
          irrigation={irrigation}
          season={season}
          scenario={scenario}
          locationLabel={telemetry.meta.regionLabel}
          onLocation={setLocation}
          onDepth={setBorewellDepth}
          onIrrigation={setIrrigation}
          onSeason={setSeason}
          onScenario={setScenario}
          profile={operator}
          onOpenAuth={() => setShowAuthModal(true)}
          onOpenSettings={() => setShowSettingsModal(true)}
          onOpenMissionBrief={() => setShowMissionBriefModal(true)}
          onNavigateHome={(hLat, hLon, hLabel) => setLocation(hLat, hLon, hLabel)}
          onUpdateUser={(updated) => {
            setOperator(updated);
            onUpdateUser?.(updated);
          }}
          onSignOut={() => {
            setOperator(null);
            onSignOut?.();
          }}
          onSwitchAccount={() => {
            setOperator(null);
            onSwitchAccount?.();
          }}
          onToggleSidebar={() => setCollapsed((c) => !c)}
          sidebarCollapsed={collapsed}
          plantHealthOverall={telemetry.plantHealth.overall}
          elevationM={telemetry.meta.elevationM}
          onOpenTour={() => setShowTour(true)}
          onSearchDestination={(destination) => {
            if (destination === "soil") setTab("groundwater");
            if (destination === "satellite") {
              setActiveLayer("NDVI");
              setTab("overview");
            }
            if (destination === "hazards") setTab("hazards");
            if (destination === "atmosphere") setTab("atmosphere");
          }}
        />

        <div
          className="min-w-0 space-y-2.5 p-2 sm:p-3 lg:p-4"
          style={{ paddingLeft: isMobile ? 8 : collapsed ? 80 : 256 }}
        >
          {/* Single Compact VisionOS Field Context Bar */}
          <div
            data-testid="field-context-bar"
            className="flex w-full min-w-0 items-center justify-between gap-2 overflow-x-auto rounded-[var(--radius-lg)] border border-[var(--border-hairline)] bg-[var(--surface-glass)] px-2.5 py-1.5 shadow-[var(--shadow-hud)] backdrop-blur-xl no-scrollbar"
          >
            <SeasonIndicatorWidget
              season={detectedSeason}
              crop={selectedMyCrop}
              cycle={myCropCycle}
              alignment={myCropAlignment}
              isTimeScrubbed={isTimeScrubbed}
              gpsMode={gpsMode}
              onSyncGps={handleSyncGps}
              compact
              onJumpToMyCrop={() => {
                if (tab !== "overview" && tab !== "crop-atlas") {
                  setTab("overview");
                }
                window.setTimeout(() => {
                  document.getElementById("my-crop-module")?.scrollIntoView({
                    behavior: "smooth",
                    block: "start",
                  });
                }, 60);
              }}
            />

            <span aria-hidden="true" className="h-5 w-px shrink-0 bg-[var(--border-hairline)]" />

            <CropAccountsStrip
              accounts={cropAccounts}
              detectedSeason={detectedSeason}
              referenceDate={referenceDate}
              compact
              onOpenPicker={() => setShowCropPickerModal(true)}
              onOpenAccount={(accountId) =>
                void navigate({ to: "/crop/$accountId", params: { accountId } })
              }
              onDeleteAccount={(accountId) => {
                deleteCropAccount(accountId, user?.id);
                void deleteAllPhotosForAccount(accountId, user?.id);
                setCropAccounts(loadCropAccounts(user?.id));
                toast.info("Crop account removed.", { id: "crop-deleted" });
              }}
            />

            <span aria-hidden="true" className="h-5 w-px shrink-0 bg-[var(--border-hairline)]" />

            <TimePlayerPill
              currentStepIndex={timeStepIndex}
              onStepChange={(idx) => {
                setIsTimePlaying(false);
                setTimeStepIndex(idx);
              }}
              isPlaying={isTimePlaying}
              onTogglePlay={() => setIsTimePlaying((p) => !p)}
              referenceDate={referenceDate}
              customDate={customClockDate}
              compact
              onCustomDateChange={(iso) => {
                setIsTimePlaying(false);
                setCustomClockDate(iso);
              }}
            />
          </div>

          <CropPickerModal
            open={showCropPickerModal}
            onOpenChange={setShowCropPickerModal}
            telemetry={telemetry}
            detectedSeason={detectedSeason}
            onSelectCrop={(chosen) => {
              const created = createCropAccount(
                {
                  cropId: chosen.id,
                  lat,
                  lon,
                  regionLabel: telemetry.meta.regionLabel,
                },
                user?.id,
              );
              setCropAccounts(loadCropAccounts(user?.id));
              toast.success(`Created ${created.cropName} account`, { id: "crop-created" });
              void navigate({ to: "/crop/$accountId", params: { accountId: created.id } });
            }}
          />

          <div className="grid min-w-0 gap-3 xl:grid-cols-[minmax(0,1.6fr)_minmax(340px,0.8fr)] xl:items-start">
            <GlobeContainer
              telemetry={telemetry}
              activeLayer={activeLayer}
              onLayer={setActiveLayer}
              opacity={opacity}
              onOpacity={setOpacity}
              onPick={setLocation}
              onInteraction={handleMapInteraction}
              activeBasemapStyle={mapBasemap}
              onBasemapStyleChange={setMapBasemap}
              myCropSummary={myCropMapSummary}
            />

            <div className="grid min-w-0 content-start gap-3 xl:max-h-[min(820px,calc(100dvh-8rem))] xl:overflow-y-auto xl:pr-1 no-scrollbar">
              {tab === "atmosphere" && (
                <ForecastAtmospherePanel
                  coordinates={{ lat, lon }}
                  activeLayer={mapBasemap as ZoomEarthLayerId}
                  onLayerChange={(layer) => setMapBasemap(layer as BasemapStyle)}
                />
              )}

              {/* AI Agronomic & Climate Decision Card */}
              <div className="min-w-0" data-tour="crop-decision-engine">
                <AgroDecisionCard
                  telemetry={telemetry}
                  onExportReport={() => setShowAdvisoryReportModal(true)}
                />
              </div>
            </div>
          </div>

          {tab === "overview" && (
            <div className="space-y-4">
              <MyCropAndCarePanel
                telemetry={telemetry}
                cropState={myCropState}
                onCropStateChange={handleMyCropChange}
                detectedSeason={detectedSeason}
                referenceDate={referenceDate}
                forecast={dailyForecast}
                forecastSource={dailyForecastSource}
                forecastLoading={dailyForecastLoading}
                onRefreshForecast={() => setForecastRetryTick((n) => n + 1)}
              />
              <div className="grid min-w-0 gap-4 md:grid-cols-2 items-stretch">
                <PowerChart data={telemetry.power} />
                <SoilMoistureChart data={telemetry.soil} depth={telemetry.input.borewellDepth} />
                <PlantHealthRadar health={telemetry.plantHealth} />
                <WaterBudgetChart data={telemetry.waterBudget} crop={telemetry.crop.crop} />
              </div>
              <div className="grid min-w-0 gap-4 md:grid-cols-2 items-stretch">
                <HazardMatrixSlot
                  hazards={telemetry.hazards}
                  telemetry={telemetry}
                  variant="summary"
                />
                <div className="flex min-w-0 flex-col gap-4">
                  <CropEngineSlot crop={telemetry.crop} />
                  <section
                    aria-label="Soil and water telemetry breakdown"
                    className="hud-card rounded-[var(--radius-lg)] border border-[var(--border-hairline)] bg-[var(--surface-glass)] p-4 sm:p-5 shadow-[var(--shadow-hud)] backdrop-blur-xl space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2 border-b border-[var(--border-hairline)] pb-2.5">
                      <h3 className="font-sans text-sm font-semibold text-[var(--text-primary)]">
                        Agronomic Soil &amp; Water Summary
                      </h3>
                      <span className="font-sans text-xs text-[var(--text-muted)]">
                        {telemetry.meta.climateZone}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 text-xs">
                      <div className="rounded-[var(--radius-md)] border border-[var(--border-hairline)] bg-[var(--surface-tile)] p-2.5">
                        <div className="font-sans text-[var(--text-muted)]">Surface SM</div>
                        <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-[var(--text-primary)]">
                          {Math.round(telemetry.soil[telemetry.soil.length - 1]?.sm0_5 ?? 0)}%
                        </div>
                      </div>
                      <div className="rounded-[var(--radius-md)] border border-[var(--border-hairline)] bg-[var(--surface-tile)] p-2.5">
                        <div className="font-sans text-[var(--text-muted)]">Root-zone SM</div>
                        <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-[var(--text-primary)]">
                          {Math.round(telemetry.soil[telemetry.soil.length - 1]?.sm28_100 ?? 0)}%
                        </div>
                      </div>
                      <div className="rounded-[var(--radius-md)] border border-[var(--border-hairline)] bg-[var(--surface-tile)] p-2.5">
                        <div className="font-sans text-[var(--text-muted)]">Elevation</div>
                        <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-[var(--text-primary)]">
                          {Math.round(telemetry.meta.elevationM)} m
                        </div>
                      </div>
                      <div className="rounded-[var(--radius-md)] border border-[var(--border-hairline)] bg-[var(--surface-tile)] p-2.5">
                        <div className="font-sans text-[var(--text-muted)]">Irrigation</div>
                        <div className="mt-0.5 font-sans text-sm font-semibold text-[var(--accent)]">
                          {telemetry.input.irrigation}
                        </div>
                      </div>
                      <div className="rounded-[var(--radius-md)] border border-[var(--border-hairline)] bg-[var(--surface-tile)] p-2.5">
                        <div className="font-sans text-[var(--text-muted)]">Borewell depth</div>
                        <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-[var(--text-primary)]">
                          {telemetry.input.borewellDepth} m
                        </div>
                      </div>
                      <div className="rounded-[var(--radius-md)] border border-[var(--border-hairline)] bg-[var(--surface-tile)] p-2.5">
                        <div className="font-sans text-[var(--text-muted)]">Seasonal ETc</div>
                        <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-[var(--text-primary)]">
                          {Math.round(telemetry.crop.seasonalETc)} mm
                        </div>
                      </div>
                    </div>
                  </section>

                  <section
                    aria-label="Field action summary"
                    className="hud-card flex-1 rounded-[var(--radius-lg)] border border-[var(--border-hairline)] bg-[var(--surface-glass)] p-4 sm:p-5 shadow-[var(--shadow-hud)] backdrop-blur-xl space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2 border-b border-[var(--border-hairline)] pb-2.5">
                      <h3 className="font-sans text-sm font-semibold text-[var(--text-primary)]">
                        Field Action Summary
                      </h3>
                      <span className="font-mono text-xs tabular-nums text-[var(--text-secondary)]">
                        {activeHazards} active {activeHazards === 1 ? "alert" : "alerts"}
                      </span>
                    </div>
                    <ul className="space-y-2">
                      {telemetry.hazards.slice(0, 4).map((h) => (
                        <li
                          key={h.id}
                          className="flex items-start justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--border-hairline)] bg-[var(--surface-tile)] p-3"
                        >
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-sans text-xs font-semibold text-[var(--text-primary)]">
                                {h.title}
                              </span>
                              <span className="font-mono text-xs tabular-nums text-[var(--text-muted)]">
                                {h.metric}
                              </span>
                            </div>
                            <p className="font-sans text-xs leading-relaxed text-[var(--text-secondary)]">
                              {h.detail}
                            </p>
                          </div>
                          <span
                            className="shrink-0 rounded-[var(--radius-full)] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-0.5 font-sans text-xs font-medium capitalize"
                            style={{
                              color:
                                h.severity === "critical"
                                  ? "var(--status-danger)"
                                  : h.severity === "warning"
                                    ? "var(--status-warn)"
                                    : h.severity === "watch"
                                      ? "var(--accent)"
                                      : "var(--status-ok)",
                            }}
                          >
                            {h.severity}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </section>
                </div>
              </div>
            </div>
          )}

          {tab === "crop-atlas" && (
            <div className="space-y-4">
              <MyCropAndCarePanel
                telemetry={telemetry}
                cropState={myCropState}
                onCropStateChange={handleMyCropChange}
                detectedSeason={detectedSeason}
                referenceDate={referenceDate}
                forecast={dailyForecast}
                forecastSource={dailyForecastSource}
                forecastLoading={dailyForecastLoading}
                onRefreshForecast={() => setForecastRetryTick((n) => n + 1)}
              />
              <FieldShiftCropAdvisor telemetry={telemetry} />
            </div>
          )}

          {tab === "plant-health" && (
            <div className="grid min-w-0 gap-4 md:grid-cols-2 items-stretch">
              <PlantHealthRadar health={telemetry.plantHealth} tall />
              <PlantPillarList health={telemetry.plantHealth} />
              <div className="md:col-span-2">
                <PowerChart data={telemetry.power} />
              </div>
            </div>
          )}

          {tab === "groundwater" && (
            <div className="space-y-4">
              <div className="grid min-w-0 gap-4 md:grid-cols-2 items-stretch">
                <SoilMoistureChart data={telemetry.soil} depth={telemetry.input.borewellDepth} />
                <WaterBudgetChart data={telemetry.waterBudget} crop={telemetry.crop.crop} />
                <div className="md:col-span-2">
                  <CropEngineSlot crop={telemetry.crop} />
                </div>
              </div>
              <FieldShiftCropAdvisor telemetry={telemetry} />
            </div>
          )}

          {tab === "hazards" && (
            <HazardMatrixSlot hazards={telemetry.hazards} telemetry={telemetry} variant="full" />
          )}

          {tab === "granules" && <GranuleInspector telemetry={telemetry} />}

          {/* Clean Unified Footer & Live Telemetry Feed Status */}
          <footer className="mt-4 flex w-full flex-col gap-3 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-glass)] p-3.5 sm:p-4 font-mono text-xs text-[var(--text-muted)] shadow-[var(--shadow-hud)] backdrop-blur-xl md:flex-row md:items-center md:justify-between">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="font-semibold text-[var(--text-primary)]">AgroSpace Nexus</span>
              <span aria-hidden="true">·</span>
              <ul
                aria-label="Footer telemetry data sources"
                className="flex flex-wrap items-center gap-1.5"
              >
                <li>NASA POWER</li>
                <li aria-hidden="true">·</li>
                <li>Open-Meteo 7D</li>
                <li aria-hidden="true">·</li>
                <li>NASA GIBS</li>
              </ul>
              <span className="hidden sm:inline" aria-hidden="true">·</span>
              <span className="flex items-center gap-1.5">
                {isLoadingLive ? (
                  <>
                    <RefreshCw className="size-3.5 animate-spin text-[var(--accent)]" />
                    <span className="font-semibold text-[var(--accent)]">
                      <LocalizedText text="Syncing Live Telemetry…" />
                    </span>
                  </>
                ) : liveFetchError || (liveStatus?.failedFeeds?.length ?? 0) > 0 ? (
                  <>
                    <span
                      className="size-2 rounded-[var(--radius-full)]"
                      style={{ backgroundColor: "var(--status-warn)" }}
                    />
                    <span className="font-semibold text-[var(--status-warn)]">
                      {liveFetchError ? (
                        <LocalizedText text="Fallback baseline active" />
                      ) : (
                        <LocalizedText
                          text={`Partial feed (${liveStatus?.failedFeeds.length} fallback)`}
                        />
                      )}
                    </span>
                    <button
                      type="button"
                      onClick={() => setLiveRetryTick((n) => n + 1)}
                      className="btn-secondary"
                    >
                      <RefreshCw className="size-3" />
                      <LocalizedText text="Retry" />
                    </button>
                  </>
                ) : (
                  <>
                    <span
                      className="size-2 rounded-[var(--radius-full)]"
                      style={{ backgroundColor: "var(--status-ok)" }}
                    />
                    <span className="font-semibold text-[var(--status-ok)]">
                      <LocalizedText text="Live feeds active" />
                    </span>
                  </>
                )}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setTab("overview")}
                className="btn-ghost"
              >
                <LocalizedText text="Overview" />
              </button>
              <button
                type="button"
                onClick={() => setTab("crop-atlas")}
                className="btn-ghost"
              >
                <LocalizedText text="Crop Atlas" />
              </button>
              <button
                type="button"
                onClick={() => setShowMissionBriefModal(true)}
                className="btn-ghost"
              >
                <LocalizedText text="Data Guide" />
              </button>
            </div>
          </footer>
        </div>
      </main>

      {/* Cosmic Parallax Auth Modal Overlay */}
      {showAuthModal && (
        <div className="fixed inset-0 z-[9999] overflow-y-auto">
          <CosmicAuthPage
            onSuccess={(u) => {
              setOperator(u);
              setShowAuthModal(false);
            }}
            onClose={() => setShowAuthModal(false)}
          />
        </div>
      )}

      {/* User Profile & Account Settings Modal */}
      {showSettingsModal && operator && (
        <UserProfileModal
          profile={operator}
          currentLat={lat}
          currentLon={lon}
          onSave={(updated) => {
            setOperator(updated);
            onUpdateUser?.(updated);
          }}
          onSignOut={() => {
            setOperator(null);
            setShowSettingsModal(false);
            onSignOut?.();
          }}
          onNavigateHome={(hLat, hLon, hLabel) => {
            setLocation(hLat, hLon, hLabel);
          }}
          onClose={() => setShowSettingsModal(false)}
        />
      )}

      {/* NASA Space Apps Mission Brief Modal */}
      <NasaMissionBriefModal
        isOpen={showMissionBriefModal}
        onClose={() => setShowMissionBriefModal(false)}
        onStartTour={() => setShowTour(true)}
      />

      {/* 1-Click Printable NASA Field Report / Farmer Advisory Modal */}
      {showAdvisoryReportModal && (
        <FarmerAdvisoryModal
          telemetry={telemetry}
          tacticalHazards={[]}
          checkedSteps={{}}
          onClose={() => setShowAdvisoryReportModal(false)}
        />
      )}

      {/* Interactive Vision-OS Spotlight Guided Tour Overlay */}
      <GuidedTourOverlay
        isOpen={showTour}
        onClose={() => setShowTour(false)}
        onRecenterGlobe={() => setLocation(lat, lon, telemetry.meta.regionLabel)}
      />
    </div>
  );
}
