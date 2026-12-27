import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Clock,
  Droplets,
  Gauge,
  Layers,
  MapPin,
  Plus,
  RefreshCw,
  Save,
  ShieldAlert,
  Sprout,
  Trash2,
  Wind,
} from "lucide-react";
import { toast } from "sonner";
import { AuthGate } from "@/components/auth/AuthGate";
import { VibeCosmicBackground } from "@/components/ui/VibeCosmicBackground";
import { AnimatedThemeSwitch } from "@/components/theme/AnimatedThemeSwitch";
import { ThemeSwitcher } from "@/components/theme/ThemeSwitcher";
import { CropPickerModal } from "@/components/agro/CropPickerModal";
import { CropHealthInspection } from "@/components/crop/CropHealthInspection";
import { cn } from "@/lib/utils";
import { generateTelemetry } from "@/services/mockNasaTelemetry";
import { fetchLiveTelemetry } from "@/services/nasaLiveApiService";
import {
  buildBaselineDailyForecast,
  fetchDailyCropForecast,
  type DailyForecastSource,
  type DailyMeteorologyPoint,
} from "@/services/openMeteoDailyService";
import {
  detectActiveSeason,
  evaluateCatalogCropSuitability,
  evaluateCropSeasonAlignment,
  getCatalogCropById,
  type CatalogCropEntry,
} from "@/services/cropCareAndSeasonEngine";
import {
  CROP_ACCOUNTS_EVENT,
  computeDetailedAccountCycle,
  createCropAccount,
  deleteCropAccount,
  getCropAccountById,
  loadCropAccounts,
  resolveCleanRegionLabel,
  setActiveCropAccountId,
  updateCropAccount,
  type CropAccount,
} from "@/services/cropAccountsService";
import {
  computeCultivationTimeline,
  computePesticideSpraySchedule,
  computeWaterSupplyGuide,
} from "@/services/cropAccountScheduleEngine";
import { deleteAllPhotosForAccount } from "@/services/cropPhotoDb";
import { getActiveUserId } from "@/services/userStorage";

export const Route = createFileRoute("/crop/$accountId")({
  head: () => ({
    meta: [{ title: "Crop Account Workspace — AgroSpace Nexus" }],
  }),
  component: CropAccountRouteWrapper,
});

function CropAccountRouteWrapper() {
  const { accountId } = Route.useParams();
  return <AuthGate>{({ user }) => <CropAccountWorkspace accountId={accountId} userId={user.id} />}</AuthGate>;
}

const SSR_REF_MS = Date.UTC(2026, 11, 1, 12, 0, 0);

export function CropAccountWorkspace({
  accountId,
  userId,
}: {
  accountId: string;
  userId?: string | null | undefined;
}) {
  const navigate = useNavigate();
  const effectiveUserId = userId ?? getActiveUserId();

  const [accounts, setAccounts] = useState<CropAccount[]>([]);
  const [account, setAccount] = useState<CropAccount | null>(null);
  const [hydrated, setHydrated] = useState(false);

  const [plantingInput, setPlantingInput] = useState("2026-12-01T07:00");
  const [acresInput, setAcresInput] = useState("1.0");
  const [acresError, setAcresError] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [referenceMs, setReferenceMs] = useState(SSR_REF_MS);

  const reloadAccounts = useCallback(() => {
    if (!effectiveUserId) {
      setAccounts([]);
      setAccount(null);
      return;
    }
    const list = loadCropAccounts(effectiveUserId);
    setAccounts(list);
    const found = getCropAccountById(accountId, effectiveUserId);
    setAccount(found);
    if (found) {
      setActiveCropAccountId(found.id, effectiveUserId);
      setPlantingInput(found.plantingDateTime);
      setAcresInput(String(found.acres));
    }
  }, [accountId, effectiveUserId]);

  useEffect(() => {
    setReferenceMs(Date.now());
    reloadAccounts();
    setHydrated(true);

    const onChange = () => reloadAccounts();
    window.addEventListener(CROP_ACCOUNTS_EVENT, onChange);
    return () => window.removeEventListener(CROP_ACCOUNTS_EVENT, onChange);
  }, [reloadAccounts]);

  // Route guard: redirect cleanly to Dashboard when account belongs to another user or does not exist.
  useEffect(() => {
    if (!hydrated || !effectiveUserId || account) return;
    const owned = getCropAccountById(accountId, effectiveUserId);
    if (!owned) {
      toast.info("This crop account is unavailable or belongs to another user.", {
        id: "crop-route-guard",
      });
      void navigate({ to: "/", replace: true });
    }
  }, [hydrated, effectiveUserId, account, accountId, navigate]);

  const referenceDate = useMemo(() => new Date(referenceMs), [referenceMs]);
  const lat = account?.lat ?? 12.6622;
  const lon = account?.lon ?? 77.4503;
  const regionLabel = resolveCleanRegionLabel(account?.regionLabel, lat, lon);

  const detectedSeason = useMemo(
    () => detectActiveSeason(lat, lon, referenceDate, regionLabel),
    [lat, lon, referenceDate, regionLabel],
  );

  const fallbackTelemetry = useMemo(
    () =>
      generateTelemetry({
        lat,
        lon,
        borewellDepth: 60,
        season: detectedSeason.hydroSeason,
        scenario: "Nominal",
        irrigation: "Borewell",
      }),
    [lat, lon, detectedSeason.hydroSeason],
  );

  const [liveTelemetry, setLiveTelemetry] = useState(fallbackTelemetry);
  const [forecast, setForecast] = useState<DailyMeteorologyPoint[]>(() =>
    buildBaselineDailyForecast(lat, lon, fallbackTelemetry.power, new Date(SSR_REF_MS)),
  );
  const [forecastSource, setForecastSource] = useState<DailyForecastSource>("NASA POWER Baseline");
  const [forecastLoading, setForecastLoading] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);

  useEffect(() => {
    if (!account) return undefined;
    let active = true;
    const controller = new AbortController();
    setForecastLoading(true);

    fetchLiveTelemetry(
      {
        lat,
        lon,
        borewellDepth: 60,
        season: detectedSeason.hydroSeason,
        scenario: "Nominal",
        irrigation: "Borewell",
      },
      {
        signal: controller.signal,
        activeLayer: "NDVI",
        activeView: "overview",
        lazyLayerOnly: true,
      },
    )
      .then((res) => {
        if (active) setLiveTelemetry(res.telemetry);
      })
      .catch(() => {
        if (active) setLiveTelemetry(fallbackTelemetry);
      });

    fetchDailyCropForecast(lat, lon, {
      powerPoints: fallbackTelemetry.power,
      referenceDate,
      signal: controller.signal,
    })
      .then((res) => {
        if (!active) return;
        setForecast(res.days);
        setForecastSource(res.source);
        setForecastLoading(false);
      })
      .catch(() => {
        if (!active || controller.signal.aborted) return;
        setForecast(
          buildBaselineDailyForecast(lat, lon, fallbackTelemetry.power, referenceDate, 8),
        );
        setForecastSource("NASA POWER Baseline");
        setForecastLoading(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [
    account,
    lat,
    lon,
    detectedSeason.hydroSeason,
    fallbackTelemetry,
    referenceDate,
    refreshTick,
  ]);

  const crop = useMemo(
    () => getCatalogCropById(account?.cropId ?? "finger-millet"),
    [account?.cropId],
  );

  const cycle = useMemo(
    () => computeDetailedAccountCycle(crop, plantingInput, referenceDate),
    [crop, plantingInput, referenceDate],
  );

  const alignment = useMemo(
    () => evaluateCropSeasonAlignment(crop, detectedSeason),
    [crop, detectedSeason],
  );

  const suitability = useMemo(
    () => evaluateCatalogCropSuitability(crop, liveTelemetry),
    [crop, liveTelemetry],
  );

  const parsedAcres = useMemo(() => {
    const n = Number.parseFloat(acresInput);
    if (Number.isFinite(n) && n >= 0.1) return n;
    return account?.acres && account.acres > 0 ? account.acres : 1.0;
  }, [acresInput, account?.acres]);

  const rawSmap =
    liveTelemetry.layers?.["SMAP Moisture"]?.value ?? liveTelemetry.soil[0]?.sm0_5 ?? 32;
  const soilMoisturePct = typeof rawSmap === "number" && rawSmap <= 1 ? rawSmap * 100 : rawSmap;

  const waterGuide = useMemo(
    () =>
      computeWaterSupplyGuide(crop, cycle, forecast, parsedAcres, {
        soilMoisturePct,
        irrigation: liveTelemetry.input.irrigation,
      }),
    [crop, cycle, forecast, parsedAcres, soilMoisturePct, liveTelemetry.input.irrigation],
  );

  const spraySchedule = useMemo(
    () => computePesticideSpraySchedule(crop, cycle, forecast, parsedAcres),
    [crop, cycle, forecast, parsedAcres],
  );

  const cultivationTimeline = useMemo(() => computeCultivationTimeline(crop, cycle), [crop, cycle]);

  const handleSaveSetup = (e: React.FormEvent) => {
    e.preventDefault();
    if (!account) return;
    const trimmed = acresInput.trim();
    if (!trimmed) {
      const fallbackAcres = 1.0;
      setAcresInput("1.0");
      setAcresError(null);
      const updated = updateCropAccount(
        account.id,
        {
          plantingDateTime: plantingInput,
          acres: fallbackAcres,
        },
        effectiveUserId,
      );
      if (updated) {
        setAccount(updated);
        toast.success(
          `Saved ${updated.cropName} setup (${updated.acres} Acres · Day ${cycle.dayNumber} · ${cycle.stage})`,
          { id: "crop-setup" },
        );
      }
      return;
    }

    const parsed = Number.parseFloat(trimmed);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setAcresError("Land size must be greater than 0 acres (minimum 0.1).");
      toast.error("Enter a valid land size greater than 0 acres.", { id: "acres-validation" });
      return;
    }

    const acresVal = Math.max(0.1, Math.round(parsed * 100) / 100);
    setAcresError(null);
    const updated = updateCropAccount(
      account.id,
      {
        plantingDateTime: plantingInput,
        acres: acresVal,
      },
      effectiveUserId,
    );
    if (updated) {
      setAccount(updated);
      setAcresInput(String(updated.acres));
      toast.success(
        `Saved ${updated.cropName} setup (${updated.acres} Acres · Day ${cycle.dayNumber} · ${cycle.stage})`,
        { id: "crop-setup" },
      );
    }
  };

  const handleAddCropFromModal = (chosen: CatalogCropEntry) => {
    const created = createCropAccount(
      {
        cropId: chosen.id,
        lat,
        lon,
        regionLabel,
      },
      effectiveUserId,
    );
    toast.success(`Created ${created.cropName} account`, { id: "crop-created" });
    void navigate({ to: "/crop/$accountId", params: { accountId: created.id } });
  };

  const handleDeleteCurrentAccount = async () => {
    if (!account) return;
    const deletingId = account.id;
    const remaining = deleteCropAccount(deletingId, effectiveUserId);
    await deleteAllPhotosForAccount(deletingId, effectiveUserId);
    toast.info(`Deleted ${account.cropName} account and cleared its photos.`, {
      id: "crop-deleted",
    });
    if (remaining[0]) {
      void navigate({
        to: "/crop/$accountId",
        params: { accountId: remaining[0].id },
        replace: true,
      });
    } else {
      void navigate({ to: "/", replace: true });
    }
  };

  return (
    <div className="relative min-h-[100dvh] w-full overflow-x-clip">
      <VibeCosmicBackground />

      {/* Top Glass Header & Multi-Crop Switcher */}
      <header className="sticky top-0 z-40 border-b border-[var(--border-subtle)] bg-[var(--bg-glass)] px-3 py-2.5 backdrop-blur-2xl sm:px-6">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <button
              type="button"
              data-testid="back-to-dashboard-btn"
              onClick={() => void navigate({ to: "/" })}
              className="btn-secondary"
            >
              <ArrowLeft className="size-3.5" />
              <span>Back to Dashboard</span>
            </button>

            {/* Account Switcher Pills */}
            {accounts.length > 0 && (
              <div
                data-testid="crop-account-switcher"
                className="flex max-w-full items-center gap-1.5 overflow-x-auto no-scrollbar"
              >
                {accounts.map((acc) => {
                  const isActive = acc.id === account?.id;
                  return (
                    <button
                      key={acc.id}
                      type="button"
                      onClick={() =>
                        void navigate({ to: "/crop/$accountId", params: { accountId: acc.id } })
                      }
                      aria-pressed={isActive}
                      className="btn-secondary shrink-0"
                    >
                      <Sprout className="size-3 shrink-0" />
                      <span>{acc.cropName}</span>
                      <span className="text-xs opacity-80">({acc.acres}ac)</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              data-testid="workspace-add-crop-btn"
              onClick={() => setPickerOpen(true)}
              className="btn-primary"
            >
              <Plus className="size-3.5" />
              <span>Add Crop</span>
            </button>

            {account && (
              <button
                type="button"
                data-testid="delete-crop-account-btn"
                onClick={() => void handleDeleteCurrentAccount()}
                title="Delete this crop account"
                className="btn-secondary"
              >
                <Trash2 className="size-3.5 text-[var(--status-danger)]" />
                <span className="hidden sm:inline text-[var(--status-danger)]">Delete Account</span>
              </button>
            )}

            <ThemeSwitcher variant="compact" />
            <AnimatedThemeSwitch />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-5 p-3 sm:p-6">
        {hydrated && !account ? (
          <div className="rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-glass)] p-8 text-center shadow-[var(--shadow-hud)] backdrop-blur-xl space-y-4">
            <Sprout className="mx-auto size-10 text-[var(--accent)]" />
            <h1 className="text-xl font-bold text-[var(--text-primary)]">Crop Account Not Found</h1>
            <p className="mx-auto max-w-md text-sm text-[var(--text-muted)]">
              This crop account does not exist or has been deleted. Choose a crop to create a new
              account or return to the main dashboard.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => setPickerOpen(true)}
                className="btn-primary"
              >
                <Plus className="size-4" /> + Choose / Add Crop
              </button>
              <button
                type="button"
                onClick={() => void navigate({ to: "/" })}
                className="btn-secondary"
              >
                <ArrowLeft className="size-4" /> Back to Dashboard
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Crop Profile Summary & Planting Setup Card */}
            <section className="rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-glass)] p-4 sm:p-6 shadow-[var(--shadow-hud)] backdrop-blur-xl space-y-5">
              <div className="flex flex-col gap-3 border-b border-[var(--border-subtle)] pb-4 lg:flex-row lg:items-start lg:justify-between">
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--text-primary)]">
                      {crop.name}
                    </h1>
                    {crop.localName && (
                      <span className="font-mono text-xs text-[var(--text-muted)]">
                        ({crop.localName})
                      </span>
                    )}
                    <span
                      className="rounded-[var(--radius-full)] border px-2.5 py-0.5 font-mono text-xs font-semibold"
                      style={{
                        borderColor: alignment.isInSeason
                          ? "color-mix(in srgb, var(--status-ok) 45%, transparent)"
                          : "color-mix(in srgb, var(--status-warn) 50%, transparent)",
                        backgroundColor: alignment.isInSeason
                          ? "color-mix(in srgb, var(--status-ok) 14%, var(--bg-surface))"
                          : "color-mix(in srgb, var(--status-warn) 14%, var(--bg-surface))",
                        color: alignment.isInSeason ? "var(--status-ok)" : "var(--status-warn)",
                      }}
                    >
                      {alignment.badgeText}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 font-mono text-xs text-[var(--text-muted)]">
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="size-3.5 text-[var(--accent)]" />
                      {regionLabel} ({lat.toFixed(4)}°, {lon.toFixed(4)}°)
                    </span>
                    {detectedSeason.agroClimaticZone && (
                      <span>
                        · Zone {detectedSeason.agroClimaticZone.zoneNumber} (
                        {detectedSeason.agroClimaticZone.name})
                      </span>
                    )}
                    <span>
                      · Season: {detectedSeason.name} ({detectedSeason.daysRemaining}d left)
                    </span>
                  </div>
                </div>

                {/* Live Stage, Target Harvest, & Source Refresh */}
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <span
                    data-testid="account-cycle-badge"
                    className="inline-flex items-center gap-1.5 rounded-[var(--radius-full)] border px-3 py-1 font-mono text-xs font-semibold tabular-nums"
                    style={{
                      borderColor: "color-mix(in srgb, var(--accent) 42%, transparent)",
                      backgroundColor: "color-mix(in srgb, var(--accent) 12%, var(--bg-surface))",
                      color: "var(--accent)",
                    }}
                  >
                    <Calendar className="size-3.5" />
                    {cycle.dayNumber > 0
                      ? `Day ${cycle.dayNumber}`
                      : `Pre-sow (-${cycle.daysUntilPlanting}d)`}{" "}
                    · {cycle.stage}
                  </span>

                  <span className="inline-flex items-center gap-1.5 rounded-[var(--radius-full)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1 font-mono text-xs text-[var(--text-primary)]">
                    <Gauge className="size-3.5 text-[var(--accent)]" />
                    Fit {suitability.score}/100 ({suitability.tier})
                  </span>

                  <button
                    type="button"
                    onClick={() => setRefreshTick((t) => t + 1)}
                    disabled={forecastLoading}
                    className="btn-secondary"
                  >
                    <RefreshCw
                      className={cn(
                        "size-3.5 text-[var(--accent)]",
                        forecastLoading && "animate-spin",
                      )}
                    />
                    <span>{forecastSource}</span>
                  </button>
                </div>
              </div>

              {/* Planting Setup Form */}
              <form
                onSubmit={handleSaveSetup}
                className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,260px)_minmax(0,220px)_auto_1fr] lg:items-end"
              >
                <div className="space-y-1">
                  <label
                    htmlFor="account-planting-datetime"
                    className="block font-mono text-xs font-semibold text-[var(--text-muted)]"
                  >
                    Planting Date & Time
                  </label>
                  <input
                    id="account-planting-datetime"
                    data-testid="planting-datetime-input"
                    type="datetime-local"
                    value={plantingInput}
                    onChange={(e) => {
                      const next = e.target.value;
                      setPlantingInput(next);
                      if (account && next) {
                        const updated = updateCropAccount(
                          account.id,
                          { plantingDateTime: next },
                          effectiveUserId,
                        );
                        if (updated) setAccount(updated);
                      }
                    }}
                    className="h-10 w-full rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 font-mono text-xs sm:text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                  />
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="account-land-acres"
                    className="block font-mono text-xs font-semibold text-[var(--text-muted)]"
                  >
                    Land Size (Acres)
                  </label>
                  <div className="relative flex items-center">
                    <input
                      id="account-land-acres"
                      data-testid="land-acres-input"
                      type="number"
                      min="0.1"
                      step="0.1"
                      value={acresInput}
                      aria-invalid={Boolean(acresError)}
                      aria-describedby={acresError ? "account-land-acres-error" : undefined}
                      onChange={(e) => {
                        const val = e.target.value;
                        setAcresInput(val);
                        const trimmed = val.trim();
                        if (!trimmed) {
                          setAcresError(null);
                          return;
                        }
                        const num = Number.parseFloat(trimmed);
                        if (!Number.isFinite(num) || num <= 0) {
                          setAcresError("Land size must be greater than 0 acres (minimum 0.1).");
                          return;
                        }
                        setAcresError(null);
                        if (account && num >= 0.1) {
                          const updated = updateCropAccount(account.id, { acres: num }, effectiveUserId);
                          if (updated) setAccount(updated);
                        }
                      }}
                      onBlur={() => {
                        if (!acresInput.trim()) {
                          setAcresInput("1.0");
                          setAcresError(null);
                          if (account) {
                            const updated = updateCropAccount(
                              account.id,
                              { acres: 1.0 },
                              effectiveUserId,
                            );
                            if (updated) setAccount(updated);
                          }
                        }
                      }}
                      className="h-10 w-full rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] pl-3 pr-16 font-mono text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                    />
                    <span className="pointer-events-none absolute right-3 font-mono text-xs font-semibold text-[var(--text-muted)]">
                      Acres
                    </span>
                  </div>
                  {acresError && (
                    <p
                      id="account-land-acres-error"
                      role="alert"
                      className="font-mono text-xs text-[var(--status-danger)]"
                    >
                      {acresError}
                    </p>
                  )}
                </div>

                <button
                  type="submit"
                  data-testid="save-setup-btn"
                  disabled={Boolean(acresError)}
                  className="btn-primary"
                >
                  <Save className="size-4" />
                  <span>Save Setup</span>
                </button>

                {/* Live Cycle Progress Bar */}
                <div className="space-y-1.5 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-xs">
                    <span className="text-[var(--text-muted)]">
                      Target Harvest:{" "}
                      <strong className="text-[var(--text-primary)]">
                        {cycle.targetHarvestLabel}
                      </strong>
                    </span>
                    <span className="font-mono font-semibold tabular-nums text-[var(--text-secondary)]">
                      {cycle.progressPct}% ({cycle.daysToHarvest}d remaining)
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-[var(--radius-full)] bg-[var(--bg-canvas)]">
                    <div
                      className="h-full rounded-[var(--radius-full)] transition-all duration-300"
                      style={{
                        width: `${Math.max(4, cycle.progressPct)}%`,
                        backgroundColor: "var(--status-ok)",
                      }}
                    />
                  </div>
                </div>
              </form>
            </section>

            {/* 3-Column Automated Maintenance & Safeguard Grid */}
            <section
              data-testid="automated-care-grid"
              aria-label="Automated Water, Pesticide Spray, and Cultivation Schedules"
              className="grid grid-cols-1 gap-4 lg:grid-cols-3"
            >
              {/* COLUMN 1: Water Supply Guide (When & How Much) */}
              <div className="flex flex-col justify-between rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-glass)] p-4 sm:p-5 shadow-[var(--shadow-hud)] backdrop-blur-xl space-y-4">
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
                    <div className="flex items-center gap-2">
                      <Droplets className="size-5 text-[var(--accent)]" />
                      <div>
                        <h2 className="text-base font-bold text-[var(--text-primary)]">
                          Water Supply Guide
                        </h2>
                        <p className="font-mono text-xs text-[var(--text-muted)]">
                          When & How Much ({parsedAcres} Acres)
                        </p>
                      </div>
                    </div>
                    <span
                      className="rounded-[var(--radius-full)] border px-2 py-0.5 font-mono text-xs font-semibold"
                      style={{
                        borderColor: waterGuide.skipTodayRain
                          ? "color-mix(in srgb, var(--status-ok) 45%, transparent)"
                          : "color-mix(in srgb, var(--accent) 45%, transparent)",
                        color: waterGuide.skipTodayRain ? "var(--status-ok)" : "var(--accent)",
                      }}
                    >
                      {waterGuide.skipTodayRain ? "Rain Offset" : "Schedule Active"}
                    </span>
                  </div>

                  <div className="rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 space-y-1.5">
                    <div className="flex items-center justify-between font-mono text-xs">
                      <span className="text-[var(--text-muted)]">Next Irrigation</span>
                      <span className="font-bold text-[var(--text-primary)]">
                        {waterGuide.nextIrrigationLabel}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 font-mono text-xs text-[var(--accent)]">
                      <Clock className="size-3.5 shrink-0" />
                      <span>{waterGuide.optimalWindow}</span>
                    </div>
                  </div>

                  {/* Acreage Volume Readouts */}
                  <div className="grid grid-cols-3 gap-2">
                    <div className="rounded-[var(--radius-md)] border border-[var(--border-hairline)] bg-[var(--surface-tile)] p-2.5 text-center">
                      <div className="font-sans text-xs text-[var(--text-muted)]">Depth</div>
                      <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-[var(--text-primary)]">
                        {waterGuide.mmPerDay} mm
                      </div>
                    </div>
                    <div className="rounded-[var(--radius-md)] border border-[var(--border-hairline)] bg-[var(--surface-tile)] p-2.5 text-center">
                      <div className="font-sans text-xs text-[var(--text-muted)]">Per acre</div>
                      <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-[var(--text-primary)]">
                        {waterGuide.litersPerAcre.toLocaleString("en-US")} L
                      </div>
                    </div>
                    <div className="rounded-[var(--radius-md)] border border-[var(--border-hairline)] bg-[var(--surface-tile)] p-2.5 text-center">
                      <div className="font-sans text-xs text-[var(--text-muted)]">
                        Field total
                      </div>
                      <div
                        data-testid="water-total-liters"
                        className="mt-0.5 font-mono text-sm font-bold tabular-nums text-[var(--accent)]"
                      >
                        {waterGuide.totalLitersForField.toLocaleString("en-US")} L
                      </div>
                    </div>
                  </div>
                </div>

                <ul className="space-y-1.5 border-t border-[var(--border-subtle)] pt-3 text-xs text-[var(--text-muted)]">
                  {waterGuide.adjustments.map((adj, idx) => (
                    <li key={idx} className="flex items-start gap-1.5">
                      <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-[var(--status-ok)]" />
                      <span>{adj}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* COLUMN 2: Pesticide Spray Schedule (When to Spray) */}
              <div className="flex flex-col rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-glass)] p-4 sm:p-5 shadow-[var(--shadow-hud)] backdrop-blur-xl space-y-4">
                <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
                  <div className="flex items-center gap-2">
                    <Wind className="size-5 text-[var(--status-warn)]" />
                    <div>
                      <h2 className="text-base font-bold text-[var(--text-primary)]">
                        Pesticide Spray Schedule
                      </h2>
                      <p className="font-mono text-xs text-[var(--text-muted)]">
                        Low-Wind IPM & Weather Safeguards
                      </p>
                    </div>
                  </div>
                  <span className="rounded-[var(--radius-full)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 font-mono text-xs text-[var(--text-primary)]">
                    {spraySchedule.length} Window(s)
                  </span>
                </div>

                <div className="space-y-2.5">
                  {spraySchedule.map((item) => {
                    const sevColor =
                      item.severity === "Alert"
                        ? "var(--status-danger)"
                        : item.severity === "Caution"
                          ? "var(--status-warn)"
                          : "var(--status-ok)";
                    return (
                      <div
                        key={item.id}
                        className="rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-[var(--text-primary)]">
                              {item.title}
                            </div>
                            <div className="font-mono text-xs text-[var(--accent)]">
                              {item.recommendedDayLabel} · {item.safeTimeWindow}
                            </div>
                          </div>
                          <span
                            className="inline-flex shrink-0 items-center gap-1 rounded-[var(--radius-full)] border px-2 py-0.5 font-mono text-xs font-semibold"
                            style={{
                              borderColor: `color-mix(in srgb, ${sevColor} 45%, transparent)`,
                              color: sevColor,
                            }}
                          >
                            {item.severity === "Alert" && <ShieldAlert className="size-2.5" />}
                            {item.triggerType}
                          </span>
                        </div>

                        <p className="text-xs leading-relaxed text-[var(--text-muted)]">
                          {item.guidance}
                        </p>

                        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-1.5 font-mono text-xs tabular-nums text-[var(--text-muted)]">
                          <span>
                            Wind {item.windKmh} km/h · Rain {item.rainMm} mm
                          </span>
                          <span className="font-semibold text-[var(--text-primary)]">
                            {item.volumePerAcreLiters} L/ac ({item.totalTankLiters} L total)
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* COLUMN 3: Cultivation & Harvest Timeline */}
              <div className="flex flex-col rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-glass)] p-4 sm:p-5 shadow-[var(--shadow-hud)] backdrop-blur-xl space-y-4">
                <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
                  <div className="flex items-center gap-2">
                    <Layers className="size-5 text-[var(--status-ok)]" />
                    <div>
                      <h2 className="text-base font-bold text-[var(--text-primary)]">
                        Cultivation & Harvest Timeline
                      </h2>
                      <p className="font-mono text-xs text-[var(--text-muted)]">
                        Day 1 to {cycle.targetHarvestLabel} ({cycle.totalDurationDays}d cycle)
                      </p>
                    </div>
                  </div>
                </div>

                <ol className="relative space-y-3 pl-5 before:absolute before:bottom-2 before:left-[7px] before:top-2 before:w-px before:bg-[var(--border-subtle)]">
                  {cultivationTimeline.map((step) => {
                    const dotColor =
                      step.status === "completed"
                        ? "var(--status-ok)"
                        : step.status === "active"
                          ? "var(--accent)"
                          : "var(--border-subtle)";

                    return (
                      <li key={step.id} className="relative space-y-0.5">
                        <span
                          className={cn(
                            "absolute -left-5 top-1 size-3.5 rounded-[var(--radius-full)] border-2 border-[var(--bg-canvas)]",
                            step.status === "active" && "animate-pulse",
                          )}
                          style={{ backgroundColor: dotColor }}
                        />
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <span className="text-xs font-bold text-[var(--text-primary)]">
                            Day {step.dayNumber} · {step.title}
                          </span>
                          <span
                            className="rounded-[var(--radius-full)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 font-mono text-xs"
                            style={{
                              color:
                                step.status === "active"
                                  ? "var(--accent)"
                                  : step.status === "completed"
                                    ? "var(--status-ok)"
                                    : "var(--text-muted)",
                            }}
                          >
                            {step.dateLabel}
                          </span>
                        </div>
                        <p className="text-xs leading-snug text-[var(--text-muted)]">
                          {step.description}
                        </p>
                      </li>
                    );
                  })}
                </ol>
              </div>
            </section>

            {/* All-Direction Photo Capture & Crop Health Inspection */}
            {account && (
              <CropHealthInspection
                accountId={account.id}
                userId={effectiveUserId}
                telemetry={liveTelemetry}
                todayForecast={forecast[0]}
                cycle={cycle}
                alignment={alignment}
              />
            )}
          </>
        )}
      </main>

      <CropPickerModal
        open={pickerOpen}
        onOpenChange={setPickerOpen}
        telemetry={liveTelemetry}
        detectedSeason={detectedSeason}
        onSelectCrop={handleAddCropFromModal}
      />
    </div>
  );
}
