import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import {
  DEFAULT_MY_CROP_ID,
  MY_CROP_CATALOG,
  computeCropCycleStatus,
  detectActiveSeason,
  evaluateCropSeasonAlignment,
  evaluateDailyCropSafeguards,
  filterCatalogCrops,
  getCatalogCropById,
  loadMyCropState,
  saveMyCropState,
} from "@/services/cropCareAndSeasonEngine";
import {
  buildBaselineDailyForecast,
  fetchDailyCropForecast,
} from "@/services/openMeteoDailyService";
import { SeasonIndicatorWidget } from "@/components/agro/SeasonIndicatorWidget";
import { MyCropAndCarePanel } from "@/components/agro/MyCropAndCarePanel";
import { generateTelemetry } from "@/services/mockNasaTelemetry";
import { setActiveUserId } from "@/services/userStorage";

class MockResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

beforeEach(() => {
  window.localStorage.clear();
  setActiveUserId("test-user-a");
  vi.stubGlobal("ResizeObserver", MockResizeObserver);
});

afterEach(() => {
  cleanup();
  setActiveUserId(null);
  vi.restoreAllMocks();
});

describe("Automatic Time-Based Season Detection & Crop Alignment", () => {
  it("detects India agricultural seasons (Kharif, Rabi, Zaid / Summer) with days remaining", () => {
    // July 15 in Karnataka (India) -> Kharif (Jun–Oct)
    const kharif = detectActiveSeason(12.6622, 77.4503, new Date(2026, 6, 15));
    expect(kharif.isIndia).toBe(true);
    expect(kharif.id).toBe("Kharif");
    expect(kharif.monthRange).toBe("June–October");
    expect(kharif.daysRemaining).toBe(109); // July 15..Oct 31 inclusive

    // December 1 in India -> Rabi (Nov–Mar 15)
    const rabi = detectActiveSeason(28.6139, 77.209, new Date(2026, 11, 1));
    expect(rabi.isIndia).toBe(true);
    expect(rabi.id).toBe("Rabi");
    expect(rabi.monthRange).toBe("November–March");
    expect(rabi.daysRemaining).toBe(105); // Dec 1 2026 .. Mar 15 2027 inclusive

    // April 10 in India -> Zaid / Summer (Mar 16–May 31)
    const zaid = detectActiveSeason(22.3, 73.2, new Date(2026, 3, 10));
    expect(zaid.isIndia).toBe(true);
    expect(zaid.id).toBe("Zaid");
    expect(zaid.name).toBe("Zaid / Summer");
    expect(zaid.monthRange).toBe("March–May");
    expect(zaid.daysRemaining).toBe(52); // Apr 10..May 31 inclusive
  });

  it("falls back cleanly to meteorological seasons for Northern & Southern hemispheres outside India", () => {
    // July 15 in Iowa, USA (Northern Hemisphere) -> Summer
    const northSummer = detectActiveSeason(41.8, -93.6, new Date(2026, 6, 15), "Des Moines, USA");
    expect(northSummer.isIndia).toBe(false);
    expect(northSummer.hemisphere).toBe("Northern");
    expect(northSummer.name).toBe("Summer");
    expect(northSummer.monthRange).toBe("June–August");
    expect(northSummer.daysRemaining).toBe(48);

    // July 15 in Sydney, Australia (Southern Hemisphere) -> Winter
    const southWinter = detectActiveSeason(
      -33.86,
      151.2,
      new Date(2026, 6, 15),
      "Sydney, Australia",
    );
    expect(southWinter.isIndia).toBe(false);
    expect(southWinter.hemisphere).toBe("Southern");
    expect(southWinter.name).toBe("Winter");
    expect(southWinter.daysRemaining).toBe(48);
  });

  it("marks chosen crop In-Season vs Off-Season — Extra Safeguards Needed", () => {
    const decemberRabi = detectActiveSeason(12.6622, 77.4503, new Date(2026, 11, 1));
    const wheat = getCatalogCropById("wheat"); // Rabi crop
    const pearlMillet = getCatalogCropById("pearl-millet"); // Kharif crop

    const wheatCheck = evaluateCropSeasonAlignment(wheat, decemberRabi);
    expect(wheatCheck.isInSeason).toBe(true);
    expect(wheatCheck.badgeText).toBe("In-Season");

    const milletCheck = evaluateCropSeasonAlignment(pearlMillet, decemberRabi);
    expect(milletCheck.isInSeason).toBe(false);
    expect(milletCheck.badgeText).toBe("Off-Season — Extra Safeguards Needed");
  });
});

describe("Farmer My Crop Catalog, Persistence & Cycle Day X", () => {
  it("computes Day X and derived growth stage from planting date and persists state", () => {
    const crop = getCatalogCropById("finger-millet");
    const refDate = new Date(2026, 11, 1); // Dec 1 2026
    const cycle = computeCropCycleStatus(crop, "2026-11-01", "Auto", refDate);
    expect(cycle.isEstimatedDay).toBe(false);
    expect(cycle.dayNumber).toBe(31);
    expect(cycle.activeStage).toBe("Vegetative");
    expect(cycle.stageBadgeLabel).toContain("Day 31");

    saveMyCropState({
      cropId: "wheat",
      plantingDate: "2026-11-10",
      growthStage: "Flowering",
    });
    const loaded = loadMyCropState();
    expect(loaded).toEqual({
      cropId: "wheat",
      plantingDate: "2026-11-10",
      growthStage: "Flowering",
    });
  });

  it("filters crops cleanly by name, local name, and category", () => {
    expect(MY_CROP_CATALOG.length).toBeGreaterThanOrEqual(42);
    const ragiMatches = filterCatalogCrops("ragi", "ALL", "india");
    expect(ragiMatches.some((c) => c.id === "finger-millet")).toBe(true);

    const pulseMatches = filterCatalogCrops("", "Pulses", "india");
    expect(pulseMatches.length).toBeGreaterThan(0);
    expect(pulseMatches.every((c) => c.category === "Pulses")).toBe(true);
  });
});

describe("Daily Maintenance & Safeguard Engine + Open-Meteo Forecast", () => {
  it("evaluates rain skip, heat/frost safeguards, and humidity fungal/dry alerts accurately", () => {
    const tomato = getCatalogCropById("tomato");
    const mockDays = [
      {
        date: "2026-12-01",
        dayLabel: "Today",
        shortDay: "Today",
        isToday: true,
        tempMaxC: 27,
        tempMinC: 16,
        tempMeanC: 21.5,
        humidityMeanPct: 60,
        rainMm: 14,
        windMaxKmh: 9,
        et0Mm: 3.5,
      },
      {
        date: "2026-12-02",
        dayLabel: "Wed 02 Dec",
        shortDay: "Wed",
        isToday: false,
        tempMaxC: 40,
        tempMinC: 26,
        tempMeanC: 33,
        humidityMeanPct: 22,
        rainMm: 0,
        windMaxKmh: 14,
        et0Mm: 7.4,
      },
      {
        date: "2026-12-03",
        dayLabel: "Thu 03 Dec",
        shortDay: "Thu",
        isToday: false,
        tempMaxC: 22,
        tempMinC: 6,
        tempMeanC: 14,
        humidityMeanPct: 88,
        rainMm: 0,
        windMaxKmh: 7,
        et0Mm: 2.2,
      },
    ];

    const report = evaluateDailyCropSafeguards(tomato, mockDays, {
      stage: "Flowering",
      soilMoisturePct: 35,
      irrigation: "Borewell",
    });

    // Day 0: rain covers demand -> Skip Irrigation & Thermal Safe
    expect(report.days[0]?.water.badge).toBe("Skip Irrigation");
    expect(report.days[0]?.status).toBe("Optimal");

    // Day 1: 40C heat stress + 22% RH desiccation + Boost + Mulch
    expect(report.days[1]?.status).toBe("Safeguard Alert");
    expect(report.days[1]?.water.badge).toBe("Boost + Mulch");
    expect(report.days[1]?.temperature.badge).toBe("Heat Stress Alert");
    expect(report.days[1]?.humidity.badge).toBe("Low-RH Desiccation");

    // Day 2: 6C cold + 88% RH fungal blight
    expect(report.days[2]?.status).toBe("Safeguard Alert");
    expect(report.days[2]?.temperature.badge).toBe("Frost / Cold Alert");
    expect(report.days[2]?.humidity.badge).toBe("Fungal / Blight Risk");
  });

  it("queries Open-Meteo 7-day daily API and falls back to NASA POWER baseline when offline", async () => {
    const telemetry = generateTelemetry({
      lat: 12.6622,
      lon: 77.4503,
      borewellDepth: 60,
      season: "Rabi",
      scenario: "Nominal",
      irrigation: "Borewell",
    });

    const todayDate = new Date();
    const dates = Array.from({ length: 8 }, (_, idx) => {
      const d = new Date(todayDate.getFullYear(), todayDate.getMonth(), todayDate.getDate() + idx);
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, "0");
      const day = String(d.getDate()).padStart(2, "0");
      return `${y}-${m}-${day}`;
    });

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        timezone: "Asia/Kolkata",
        daily: {
          time: dates,
          temperature_2m_max: dates.map(() => 29.5),
          temperature_2m_min: dates.map(() => 18.2),
          relative_humidity_2m_mean: dates.map(() => 64),
          precipitation_sum: dates.map((_, i) => (i === 1 ? 12 : 0)),
          wind_speed_10m_max: dates.map(() => 11.5),
          et0_fao_evapotranspiration: dates.map(() => 4.2),
        },
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const liveRes = await fetchDailyCropForecast(12.6622, 77.4503, {
      powerPoints: telemetry.power,
      referenceDate: todayDate,
    });
    expect(liveRes.source).toBe("Open-Meteo Live + NASA POWER");
    expect(liveRes.days).toHaveLength(8);
    expect(liveRes.days[0]?.isToday).toBe(true);
    expect(liveRes.days[1]?.rainMm).toBe(12);
    expect(liveRes.days[0]?.windMaxKmh).toBe(11.5);

    // Clear storage and simulate network failure -> deterministic NASA POWER baseline fallback
    window.localStorage.clear();
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("Offline")));

    const offlineRes = await fetchDailyCropForecast(28.5, 77.2, {
      powerPoints: telemetry.power,
      referenceDate: todayDate,
    });
    expect(offlineRes.source).toBe("NASA POWER Baseline");
    expect(offlineRes.days).toHaveLength(8);
  });
});

describe("SeasonIndicatorWidget & MyCropAndCarePanel UI", () => {
  it("renders interactive picker, planting date cycle tracker, and Season badge", () => {
    const telemetry = generateTelemetry({
      lat: 12.6622,
      lon: 77.4503,
      borewellDepth: 60,
      season: "Rabi",
      scenario: "Nominal",
      irrigation: "Borewell",
    });
    const refDate = new Date(2026, 11, 1);
    const detectedSeason = detectActiveSeason(12.6622, 77.4503, refDate, "Harohalli, India");
    const forecast = buildBaselineDailyForecast(12.6622, 77.4503, telemetry.power, refDate, 8);
    const crop = getCatalogCropById(DEFAULT_MY_CROP_ID);
    const cycle = computeCropCycleStatus(crop, "2026-11-15", "Auto", refDate);
    const alignment = evaluateCropSeasonAlignment(crop, detectedSeason);

    const onCropChange = vi.fn();

    render(
      <div>
        <SeasonIndicatorWidget
          season={detectedSeason}
          crop={crop}
          cycle={cycle}
          alignment={alignment}
          isTimeScrubbed={false}
        />
        <MyCropAndCarePanel
          telemetry={telemetry}
          cropState={{
            cropId: DEFAULT_MY_CROP_ID,
            plantingDate: "2026-11-15",
            growthStage: "Auto",
          }}
          onCropStateChange={onCropChange}
          detectedSeason={detectedSeason}
          referenceDate={refDate}
          forecast={forecast}
          forecastSource="NASA POWER Baseline"
          forecastLoading={false}
        />
      </div>,
    );

    expect(screen.getByTestId("season-indicator-widget")).toHaveTextContent("Rabi");
    expect(screen.getByTestId("season-alignment-badge")).toHaveTextContent(
      "Off-Season — Extra Safeguards Needed",
    );
    expect(screen.getByTestId("my-crop-cycle-badge")).toHaveTextContent("Day 17");

    // Open searchable picker and choose Wheat
    fireEvent.click(screen.getByTestId("toggle-crop-picker"));
    const searchInput = screen.getByLabelText(/Search crops/i);
    fireEvent.change(searchInput, { target: { value: "Wheat" } });
    fireEvent.click(screen.getByTestId("crop-option-wheat"));

    expect(onCropChange).toHaveBeenCalledWith({
      cropId: "wheat",
      plantingDate: "2026-11-15",
      growthStage: "Auto",
    });

    // Click forecast day card 2 to inspect another day cleanly
    fireEvent.click(screen.getByTestId("daily-care-card-2"));
    expect(screen.getByText(/Daily Maintenance & Safeguards —/i)).toBeInTheDocument();
  });
});
