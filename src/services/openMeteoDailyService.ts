import type { PowerDailyPoint } from "@/types/agroSpace";

export interface DailyMeteorologyPoint {
  date: string; // YYYY-MM-DD
  dayLabel: string; // e.g. "Today" or "Tue 02 Dec"
  shortDay: string; // e.g. "Today" or "Tue"
  isToday: boolean;
  tempMaxC: number;
  tempMinC: number;
  tempMeanC: number;
  humidityMeanPct: number;
  rainMm: number;
  windMaxKmh: number;
  et0Mm: number;
}

export type DailyForecastSource =
  "Open-Meteo Live + NASA POWER" | "Cached Forecast + NASA POWER" | "NASA POWER Baseline";

export interface DailyMeteorologyResponse {
  days: DailyMeteorologyPoint[];
  source: DailyForecastSource;
  fetchedAt: string;
  timezone: string;
}

const STORAGE_KEY = "agrospace_openmeteo_daily_v2";
const MEMORY_CACHE_TTL_MS = 10 * 60 * 1000;
const STORAGE_CACHE_TTL_MS = 60 * 60 * 1000;
const MAX_STORED_ENTRIES = 10;

interface StoredForecastEntry {
  cachedAt: number;
  timezone: string;
  days: DailyMeteorologyPoint[];
}

const memoryCache = new Map<string, StoredForecastEntry>();

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function coordKey(lat: number, lon: number): string {
  return `${lat.toFixed(2)},${lon.toFixed(2)}`;
}

export function toLocalIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function parseIsoDateLocal(iso: string): Date {
  const parts = iso.split("-").map((n) => Number.parseInt(n, 10));
  const y = parts[0] || 2026;
  const m = (parts[1] || 1) - 1;
  const d = parts[2] || 1;
  return new Date(y, m, d);
}

function formatDayLabels(
  isoDate: string,
  refIsoDate: string,
): {
  dayLabel: string;
  shortDay: string;
  isToday: boolean;
} {
  const isToday = isoDate === refIsoDate;
  if (isToday) {
    return { dayLabel: "Today", shortDay: "Today", isToday: true };
  }
  const dt = parseIsoDateLocal(isoDate);
  const weekday = dt.toLocaleDateString("en-US", { weekday: "short" });
  const dayMonth = dt.toLocaleDateString("en-US", { day: "2-digit", month: "short" });
  return {
    dayLabel: `${weekday} ${dayMonth}`,
    shortDay: weekday,
    isToday: false,
  };
}

function seedHash(lat: number, lon: number, dayOffset: number, refIso: string): number {
  const str = `${lat.toFixed(2)}:${lon.toFixed(2)}:${refIso}:${dayOffset}`;
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 1000) / 1000;
}

/**
 * Deterministic 8-day (Today + 7-day forecast) baseline derived from NASA POWER telemetry
 * + latitude climate curve when live Open-Meteo is offline or viewing distant timeline dates.
 */
export function buildBaselineDailyForecast(
  lat: number,
  lon: number,
  powerPoints: readonly PowerDailyPoint[] = [],
  referenceDate: Date = new Date(),
  dayCount = 8,
): DailyMeteorologyPoint[] {
  const refIso = toLocalIsoDate(referenceDate);
  const absLat = Math.abs(lat);
  const monthIdx = referenceDate.getMonth();
  const hemiShift = lat >= 0 ? 0 : 6;
  const seasonalPhase = Math.cos((((monthIdx + hemiShift - 4 + 12) % 12) / 12) * Math.PI * 2);

  const recentPower = powerPoints.slice(-7);
  const avgPowerRain =
    recentPower.length > 0
      ? recentPower.reduce((acc, p) => acc + p.PRECTOTCORR, 0) / recentPower.length
      : 1.4;
  const avgPowerTemp =
    recentPower.length > 0
      ? clamp(
          18 +
            recentPower.reduce((acc, p) => acc + p.PAR, 0) / recentPower.length / 28 +
            (recentPower.reduce((acc, p) => acc + p.VPD, 0) / recentPower.length) * 4.2 -
            absLat * 0.14 +
            seasonalPhase * 3.5,
          4,
          38,
        )
      : clamp(31 - absLat * 0.34 + seasonalPhase * 4.5, 4, 38);
  const avgPowerRh =
    recentPower.length > 0
      ? clamp(
          82 -
            (recentPower.reduce((acc, p) => acc + p.VPD, 0) / recentPower.length) * 16 +
            Math.min(18, avgPowerRain * 2.2),
          22,
          92,
        )
      : clamp(
          64 - Math.abs(absLat - 12) * 0.25 + (monthIdx >= 5 && monthIdx <= 9 ? 12 : -6),
          25,
          88,
        );
  const avgPowerEt0 =
    recentPower.length > 0
      ? recentPower.reduce((acc, p) => acc + Math.max(1.8, p.EVPTRNS), 0) / recentPower.length
      : clamp(3.6 + (avgPowerTemp - 18) * 0.14, 1.5, 8.2);

  const baseDate = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate(),
  );

  const out: DailyMeteorologyPoint[] = [];
  for (let i = 0; i < dayCount; i++) {
    const dt = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate() + i);
    const iso = toLocalIsoDate(dt);
    const r1 = seedHash(lat, lon, i, refIso);
    const r2 = seedHash(lat, lon, i + 17, refIso);
    const r3 = seedHash(lat, lon, i + 31, refIso);

    const diurnalAmp = clamp(9.5 - avgPowerRh * 0.04, 4.5, 13.5);
    const wave = Math.sin((i + 1) * 0.9 + r1 * 2.2) * 2.1;
    const tempMean = round1(clamp(avgPowerTemp + wave, -10, 44));
    const tempMax = round1(tempMean + diurnalAmp * 0.55 + (r1 - 0.5) * 1.4);
    const tempMin = round1(tempMean - diurnalAmp * 0.45 + (r2 - 0.5) * 1.2);
    const humidity = Math.round(clamp(avgPowerRh + (r2 - 0.5) * 18 - wave * 1.8, 18, 96));
    const rainChance = r1;
    const rainMm =
      rainChance > 0.72
        ? round1(clamp(avgPowerRain * (1.8 + r2 * 4.5), 2.2, 34))
        : rainChance > 0.56
          ? round1(clamp(avgPowerRain * (0.4 + r2 * 1.2), 0.2, 6.5))
          : 0;
    const windMaxKmh = round1(clamp(6.5 + r3 * 14 + (rainMm > 5 ? 6 : 0), 4, 34));
    const et0Mm = round1(
      clamp(avgPowerEt0 + (tempMax - avgPowerTemp) * 0.14 - rainMm * 0.06, 1.2, 9.5),
    );
    const labels = formatDayLabels(iso, refIso);

    out.push({
      date: iso,
      dayLabel: labels.dayLabel,
      shortDay: labels.shortDay,
      isToday: labels.isToday,
      tempMaxC: tempMax,
      tempMinC: tempMin,
      tempMeanC: tempMean,
      humidityMeanPct: humidity,
      rainMm,
      windMaxKmh,
      et0Mm,
    });
  }

  return out;
}

function readStoredForecast(key: string): StoredForecastEntry | null {
  const mem = memoryCache.get(key);
  if (mem) return mem;
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<string, StoredForecastEntry>;
    const entry = map[key];
    if (!entry || !Array.isArray(entry.days) || entry.days.length === 0) return null;
    memoryCache.set(key, entry);
    return entry;
  } catch {
    return null;
  }
}

function writeStoredForecast(key: string, entry: StoredForecastEntry): void {
  memoryCache.set(key, entry);
  if (typeof window === "undefined") return;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, StoredForecastEntry>) : {};
    map[key] = entry;
    const entries = Object.entries(map).sort((a, b) => b[1].cachedAt - a[1].cachedAt);
    const pruned = Object.fromEntries(entries.slice(0, MAX_STORED_ENTRIES));
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(pruned));
  } catch {
    // Ignore storage quota issues
  }
}

function realignDaysToReferenceDate(
  days: DailyMeteorologyPoint[],
  lat: number,
  lon: number,
  powerPoints: readonly PowerDailyPoint[],
  referenceDate: Date,
): DailyMeteorologyPoint[] | null {
  const refIso = toLocalIsoDate(referenceDate);
  const matchIdx = days.findIndex((d) => d.date === refIso);
  if (matchIdx === -1) {
    const firstDate = days[0]?.date;
    const lastDate = days[days.length - 1]?.date;
    if (!firstDate || !lastDate) return null;
    if (refIso < firstDate || refIso > lastDate) {
      return null;
    }
  }
  const sliced = matchIdx > 0 ? days.slice(matchIdx) : days.slice();
  const baseMissing =
    sliced.length < 7
      ? buildBaselineDailyForecast(
          lat,
          lon,
          powerPoints,
          new Date(
            referenceDate.getFullYear(),
            referenceDate.getMonth(),
            referenceDate.getDate() + sliced.length,
          ),
          8 - sliced.length,
        )
      : [];

  return [...sliced, ...baseMissing].slice(0, 8).map((pt) => {
    const labels = formatDayLabels(pt.date, refIso);
    return {
      ...pt,
      windMaxKmh: typeof pt.windMaxKmh === "number" ? pt.windMaxKmh : 10,
      dayLabel: labels.dayLabel,
      shortDay: labels.shortDay,
      isToday: labels.isToday,
    };
  });
}

interface OpenMeteoDailyRaw {
  timezone?: string;
  daily?: {
    time?: string[];
    temperature_2m_max?: (number | null)[];
    temperature_2m_min?: (number | null)[];
    relative_humidity_2m_mean?: (number | null)[];
    precipitation_sum?: (number | null)[];
    wind_speed_10m_max?: (number | null)[];
    et0_fao_evapotranspiration?: (number | null)[];
  };
}

/**
 * Queries keyless Open-Meteo 7-day daily forecast (Today + 7 days = 8 points) including wind_speed_10m_max,
 * with localStorage caching and deterministic NASA POWER baseline fallback when offline.
 */
export async function fetchDailyCropForecast(
  lat: number,
  lon: number,
  options?: {
    powerPoints?: readonly PowerDailyPoint[];
    referenceDate?: Date;
    signal?: AbortSignal;
  },
): Promise<DailyMeteorologyResponse> {
  const referenceDate = options?.referenceDate ?? new Date();
  const powerPoints = options?.powerPoints ?? [];
  const refIso = toLocalIsoDate(referenceDate);
  const liveTodayIso = toLocalIsoDate(new Date());
  const key = coordKey(lat, lon);

  const cached = readStoredForecast(key);
  const isFreshMem = cached && Date.now() - cached.cachedAt < MEMORY_CACHE_TTL_MS;
  if (isFreshMem && cached) {
    const aligned = realignDaysToReferenceDate(cached.days, lat, lon, powerPoints, referenceDate);
    if (aligned) {
      return {
        days: aligned,
        source: "Open-Meteo Live + NASA POWER",
        fetchedAt: new Date(cached.cachedAt).toISOString(),
        timezone: cached.timezone,
      };
    }
    return {
      days: buildBaselineDailyForecast(lat, lon, powerPoints, referenceDate, 8),
      source: "NASA POWER Baseline",
      fetchedAt: new Date().toISOString(),
      timezone: cached.timezone,
    };
  }

  const refTime = parseIsoDateLocal(refIso).getTime();
  const liveTime = parseIsoDateLocal(liveTodayIso).getTime();
  const diffDays = Math.round((refTime - liveTime) / 86_400_000);
  if (diffDays < -1 || diffDays > 6) {
    return {
      days: buildBaselineDailyForecast(lat, lon, powerPoints, referenceDate, 8),
      source: "NASA POWER Baseline",
      fetchedAt: new Date().toISOString(),
      timezone: "auto",
    };
  }

  const fallbackBaseline = buildBaselineDailyForecast(lat, lon, powerPoints, referenceDate, 8);

  const timeoutController = new AbortController();
  const timer = globalThis.setTimeout(() => timeoutController.abort(), 7000);
  const forwardAbort = () => timeoutController.abort();
  options?.signal?.addEventListener("abort", forwardAbort, { once: true });

  try {
    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(lat.toFixed(4))}` +
      `&longitude=${encodeURIComponent(lon.toFixed(4))}` +
      "&daily=temperature_2m_max,temperature_2m_min,relative_humidity_2m_mean,precipitation_sum,wind_speed_10m_max,et0_fao_evapotranspiration" +
      "&timezone=auto&forecast_days=8";

    const response = await fetch(url, { signal: timeoutController.signal });
    if (!response.ok) {
      throw new Error(`Open-Meteo HTTP ${response.status}`);
    }
    const json = (await response.json()) as OpenMeteoDailyRaw;
    const times = json.daily?.time;
    if (!Array.isArray(times) || times.length === 0) {
      throw new Error("Open-Meteo daily payload missing timestamps");
    }

    const parsed: DailyMeteorologyPoint[] = times.slice(0, 8).map((isoDate, idx) => {
      const basePt = fallbackBaseline[idx] ?? fallbackBaseline[0]!;
      const rawMax = json.daily?.temperature_2m_max?.[idx];
      const rawMin = json.daily?.temperature_2m_min?.[idx];
      const rawRh = json.daily?.relative_humidity_2m_mean?.[idx];
      const rawRain = json.daily?.precipitation_sum?.[idx];
      const rawWind = json.daily?.wind_speed_10m_max?.[idx];
      const rawEt0 = json.daily?.et0_fao_evapotranspiration?.[idx];

      const tempMaxC =
        typeof rawMax === "number" && Number.isFinite(rawMax) ? round1(rawMax) : basePt.tempMaxC;
      const tempMinC =
        typeof rawMin === "number" && Number.isFinite(rawMin) ? round1(rawMin) : basePt.tempMinC;
      const tempMeanC = round1((tempMaxC + tempMinC) / 2);
      const humidityMeanPct =
        typeof rawRh === "number" && Number.isFinite(rawRh)
          ? Math.round(clamp(rawRh, 5, 100))
          : basePt.humidityMeanPct;
      const rainMm =
        typeof rawRain === "number" && Number.isFinite(rawRain)
          ? round1(Math.max(0, rawRain))
          : basePt.rainMm;
      const windMaxKmh =
        typeof rawWind === "number" && Number.isFinite(rawWind)
          ? round1(Math.max(0, rawWind))
          : basePt.windMaxKmh;
      const et0Mm =
        typeof rawEt0 === "number" && Number.isFinite(rawEt0)
          ? round1(clamp(rawEt0, 0.5, 12))
          : basePt.et0Mm;

      const labels = formatDayLabels(isoDate, refIso);
      return {
        date: isoDate,
        dayLabel: labels.dayLabel,
        shortDay: labels.shortDay,
        isToday: labels.isToday,
        tempMaxC,
        tempMinC,
        tempMeanC,
        humidityMeanPct,
        rainMm,
        windMaxKmh,
        et0Mm,
      };
    });

    const entry: StoredForecastEntry = {
      cachedAt: Date.now(),
      timezone: json.timezone || "auto",
      days: parsed,
    };
    writeStoredForecast(key, entry);

    const aligned = realignDaysToReferenceDate(parsed, lat, lon, powerPoints, referenceDate);
    return {
      days: aligned ?? parsed,
      source: "Open-Meteo Live + NASA POWER",
      fetchedAt: new Date().toISOString(),
      timezone: entry.timezone,
    };
  } catch {
    if (cached && Date.now() - cached.cachedAt < STORAGE_CACHE_TTL_MS * 24) {
      const aligned = realignDaysToReferenceDate(cached.days, lat, lon, powerPoints, referenceDate);
      if (aligned) {
        return {
          days: aligned,
          source: "Cached Forecast + NASA POWER",
          fetchedAt: new Date(cached.cachedAt).toISOString(),
          timezone: cached.timezone,
        };
      }
    }
    return {
      days: fallbackBaseline,
      source: "NASA POWER Baseline",
      fetchedAt: new Date().toISOString(),
      timezone: "auto",
    };
  } finally {
    globalThis.clearTimeout(timer);
    options?.signal?.removeEventListener("abort", forwardAbort);
  }
}
