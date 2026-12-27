import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import {
  computeDetailedAccountCycle,
  createCropAccount,
  deleteCropAccount,
  loadCropAccounts,
  resolveCleanRegionLabel,
  updateCropAccount,
} from "@/services/cropAccountsService";
import {
  computeCultivationTimeline,
  computePesticideSpraySchedule,
  computeWaterSupplyGuide,
} from "@/services/cropAccountScheduleEngine";
import {
  PHOTO_DIRECTIONS,
  computeExgMetricsFromRgba,
  computeOverallCropHealth,
  deleteAllPhotosForAccount,
  getCropPhotosForAccount,
  resetPhotoMemoryCache,
  saveCropPhoto,
} from "@/services/cropPhotoDb";
import { setActiveUserId } from "@/services/userStorage";
import {
  detectActiveSeason,
  evaluateCropSeasonAlignment,
  getCatalogCropById,
} from "@/services/cropCareAndSeasonEngine";
import { buildBaselineDailyForecast } from "@/services/openMeteoDailyService";
import { generateTelemetry } from "@/services/mockNasaTelemetry";
import { CropAccountsStrip } from "@/components/agro/CropAccountsStrip";
import { CropPickerModal } from "@/components/agro/CropPickerModal";
import { SeasonIndicatorWidget } from "@/components/agro/SeasonIndicatorWidget";

const mockNavigate = vi.fn();

vi.mock("@tanstack/react-router", async () => {
  const actual =
    await vi.importActual<typeof import("@tanstack/react-router")>("@tanstack/react-router");
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

// Import after mocking useNavigate
import { CropAccountWorkspace } from "@/routes/crop.$accountId";

beforeEach(() => {
  window.localStorage.clear();
  resetPhotoMemoryCache(true);
  setActiveUserId("test-user-a");
  mockNavigate.mockReset();
});

afterEach(() => {
  cleanup();
  setActiveUserId(null);
  resetPhotoMemoryCache(true);
  vi.restoreAllMocks();
});

describe("Multi-Crop Account Persistence & Lifecycle", () => {
  it("supports multiple simultaneous crop accounts with datetime-local planting and acreage", () => {
    const first = createCropAccount({
      cropId: "wheat",
      lat: 28.6139,
      lon: 77.209,
      regionLabel: "Delhi NCR, India",
      plantingDateTime: "2026-11-10T06:30",
      acres: 3.5,
    });
    const second = createCropAccount({
      cropId: "finger-millet",
      lat: 12.6622,
      lon: 77.4503,
      regionLabel: "Harohalli, India",
      plantingDateTime: "2026-11-25T07:00",
      acres: 2,
    });

    const loaded = loadCropAccounts();
    expect(loaded).toHaveLength(2);
    expect(loaded[0]?.id).toBe(second.id);
    expect(loaded[1]?.id).toBe(first.id);

    const updated = updateCropAccount(first.id, {
      acres: 4.25,
      plantingDateTime: "2026-11-05T07:00",
    });
    expect(updated?.acres).toBe(4.25);

    const wheat = getCatalogCropById("wheat");
    const cycle = computeDetailedAccountCycle(
      wheat,
      updated!.plantingDateTime,
      new Date(2026, 11, 1, 12, 0),
    );
    expect(cycle.dayNumber).toBe(27);
    expect(cycle.stage).toBe("Vegetative");

    const afterDelete = deleteCropAccount(second.id);
    expect(afterDelete).toHaveLength(1);
    expect(afterDelete[0]?.id).toBe(first.id);
  });
});

describe("Automated 3-Column Water, Pesticide & Cultivation Schedule Engine", () => {
  it("scales water volume in liters per acre and total field liters, finds safe low-wind spray windows, and builds cultivation timeline", () => {
    const wheat = getCatalogCropById("wheat");
    const cycle = computeDetailedAccountCycle(
      wheat,
      "2026-11-01T07:00",
      new Date(2026, 11, 1, 12, 0),
    );

    const forecast = [
      {
        date: "2026-12-01",
        dayLabel: "Today",
        shortDay: "Today",
        isToday: true,
        tempMaxC: 24,
        tempMinC: 11,
        tempMeanC: 17.5,
        humidityMeanPct: 84,
        rainMm: 0,
        windMaxKmh: 8,
        et0Mm: 3.6,
      },
      {
        date: "2026-12-02",
        dayLabel: "Wed 02 Dec",
        shortDay: "Wed",
        isToday: false,
        tempMaxC: 25,
        tempMinC: 12,
        tempMeanC: 18.5,
        humidityMeanPct: 62,
        rainMm: 0,
        windMaxKmh: 19,
        et0Mm: 3.9,
      },
    ];

    const guide1Acre = computeWaterSupplyGuide(wheat, cycle, forecast, 1, {
      soilMoisturePct: 34,
      irrigation: "Borewell",
    });
    const guide3Acres = computeWaterSupplyGuide(wheat, cycle, forecast, 3, {
      soilMoisturePct: 34,
      irrigation: "Borewell",
    });

    expect(guide1Acre.mmPerDay).toBeGreaterThan(0);
    expect(guide3Acres.litersPerAcre).toBe(guide1Acre.litersPerAcre);
    expect(guide3Acres.totalLitersForField).toBeCloseTo(guide1Acre.totalLitersForField * 3, -1);

    const sprays = computePesticideSpraySchedule(wheat, cycle, forecast, 3);
    expect(sprays.some((s) => s.triggerType === "Weather Safeguard")).toBe(true);
    expect(sprays[0]?.recommendedDayLabel).toBe("Today"); // Low 8 km/h wind chosen over 19 km/h day
    expect(sprays[0]?.totalTankLiters).toBe(sprays[0]!.volumePerAcreLiters * 3);

    const timeline = computeCultivationTimeline(wheat, cycle);
    expect(timeline).toHaveLength(6);
    expect(timeline[0]?.dayNumber).toBe(1);
    expect(timeline[0]?.status).toBe("completed");
    expect(timeline[5]?.dateIso).toBe(cycle.targetHarvestDateIso);
  });
});

describe("Excess Greenness (ExG) Photo Analysis & Health Scoring", () => {
  it("computes high greenness score for healthy green leaves and flags yellow chlorosis stress", async () => {
    // Healthy vivid green canopy RGBA block
    const healthyRgba = new Uint8ClampedArray(64 * 4);
    for (let i = 0; i < healthyRgba.length; i += 4) {
      healthyRgba[i] = 35; // R
      healthyRgba[i + 1] = 170; // G
      healthyRgba[i + 2] = 40; // B
      healthyRgba[i + 3] = 255;
    }
    const greenStats = computeExgMetricsFromRgba(healthyRgba);
    expect(greenStats.exgScore).toBeGreaterThanOrEqual(75);
    expect(greenStats.statusTag).toBe("Healthy Canopy");

    // Yellow/brown stressed pixels RGBA block
    const stressedRgba = new Uint8ClampedArray(64 * 4);
    for (let i = 0; i < stressedRgba.length; i += 4) {
      stressedRgba[i] = 185; // R
      stressedRgba[i + 1] = 135; // G
      stressedRgba[i + 2] = 45; // B
      stressedRgba[i + 3] = 255;
    }
    const stressedStats = computeExgMetricsFromRgba(stressedRgba);
    expect(stressedStats.exgScore).toBeLessThan(55);
    expect(stressedStats.chlorosisPct).toBeGreaterThan(50);

    await saveCropPhoto({
      id: "test-user-a:acc-1:North",
      userId: "test-user-a",
      accountId: "acc-1",
      direction: "North",
      dataUrl: "data:image/jpeg;base64,test",
      capturedAt: new Date().toISOString(),
      ...greenStats,
    });
    const fetched = await getCropPhotosForAccount("acc-1");
    expect(fetched).toHaveLength(1);
    expect(fetched[0]?.direction).toBe("North");

    const telemetry = generateTelemetry({
      lat: 12.6622,
      lon: 77.4503,
      borewellDepth: 60,
      season: "Rabi",
      scenario: "Nominal",
      irrigation: "Borewell",
    });
    const wheat = getCatalogCropById("wheat");
    const refDate = new Date(2026, 11, 1);
    const season = detectActiveSeason(12.6622, 77.4503, refDate, "Harohalli, India");
    const cycle = computeDetailedAccountCycle(wheat, "2026-11-10T07:00", refDate);
    const alignment = evaluateCropSeasonAlignment(wheat, season);
    const overview = computeOverallCropHealth(fetched, telemetry, undefined, cycle, alignment);

    expect(overview.overallScore).toBeGreaterThanOrEqual(60);
    expect(overview.photoCount).toBe(1);

    await deleteAllPhotosForAccount("acc-1");
    const empty = await getCropPhotosForAccount("acc-1");
    expect(empty).toHaveLength(0);
  });
});

describe("Dashboard Strip, Picker Modal & Dedicated /crop/:accountId Workspace UI", () => {
  it("renders 15-Zone India Agro-Climatic badge, '+ Choose / Add Crop' CTA, and Picker Modal", () => {
    const telemetry = generateTelemetry({
      lat: 12.6622,
      lon: 77.4503,
      borewellDepth: 60,
      season: "Rabi",
      scenario: "Nominal",
      irrigation: "Borewell",
    });
    const refDate = new Date(2026, 11, 1);
    const season = detectActiveSeason(12.6622, 77.4503, refDate, "Harohalli, India");
    const crop = getCatalogCropById("wheat");
    const acc = createCropAccount({
      cropId: "wheat",
      lat: 12.6622,
      lon: 77.4503,
      regionLabel: "Harohalli, India",
      acres: 2.5,
    });

    const onOpenPicker = vi.fn();
    const onSelectCrop = vi.fn();

    render(
      <div>
        <SeasonIndicatorWidget
          season={season}
          crop={crop}
          cycle={{
            dayNumber: 20,
            isEstimatedDay: false,
            daysUntilPlanting: 0,
            targetDurationDays: 115,
            progressPct: 17,
            derivedStage: "Seedling",
            activeStage: "Seedling",
            stageBadgeLabel: "Day 20 · Seedling",
          }}
          alignment={evaluateCropSeasonAlignment(crop, season)}
          isTimeScrubbed={false}
          gpsMode="gps-locked"
          onSyncGps={() => {}}
        />
        <CropAccountsStrip
          accounts={[acc]}
          detectedSeason={season}
          referenceDate={refDate}
          onOpenPicker={onOpenPicker}
          onOpenAccount={() => {}}
          onDeleteAccount={() => {}}
        />
        <CropPickerModal
          open={true}
          onOpenChange={() => {}}
          telemetry={telemetry}
          detectedSeason={season}
          onSelectCrop={onSelectCrop}
        />
      </div>,
    );

    expect(screen.getByTestId("agro-zone-badge")).toHaveTextContent("Zone 10 (SPH)");
    expect(screen.getByTestId("choose-add-crop-btn")).toHaveTextContent("+ Choose / Add Crop");

    fireEvent.click(screen.getByTestId("choose-add-crop-btn"));
    expect(onOpenPicker).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByTestId("modal-crop-option-wheat"));
    expect(onSelectCrop).toHaveBeenCalled();
  });

  it("renders dedicated /crop/:accountId workspace, scales water by Acres, and renders all 5 directional photo slots", async () => {
    const account = createCropAccount({
      cropId: "wheat",
      lat: 28.6139,
      lon: 77.209,
      regionLabel: "Delhi NCR, India",
      plantingDateTime: "2026-11-10T07:00",
      acres: 2,
    });

    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("Offline test")));

    render(<CropAccountWorkspace accountId={account.id} userId="test-user-a" />);

    expect(await screen.findByTestId("back-to-dashboard-btn")).toBeInTheDocument();
    expect(screen.getByTestId("automated-care-grid")).toBeInTheDocument();

    const litersBefore = screen.getByTestId("water-total-liters").textContent;
    const acresInput = screen.getByTestId("land-acres-input") as HTMLInputElement;
    fireEvent.change(acresInput, { target: { value: "4" } });
    fireEvent.click(screen.getByTestId("save-setup-btn"));

    const litersAfter = screen.getByTestId("water-total-liters").textContent;
    expect(litersBefore).not.toBe(litersAfter);

    for (const dir of PHOTO_DIRECTIONS) {
      expect(screen.getByTestId(`photo-slot-${dir}`)).toBeInTheDocument();
    }
    expect(screen.getByTestId("overall-crop-health-score")).toBeInTheDocument();

    // Land size validation blocks 0.0 acres without saving it.
    fireEvent.change(acresInput, { target: { value: "0" } });
    expect(screen.getByRole("alert")).toHaveTextContent(/greater than 0/i);
    expect(screen.getByTestId("save-setup-btn")).toBeDisabled();
    expect(loadCropAccounts().find((a) => a.id === account.id)?.acres).toBe(4);
  });

  it("sanitizes corrupt region labels such as '0 India'", () => {
    expect(resolveCleanRegionLabel("0 India", 15.3, 75.7)).toBe("Karnataka, India");
    expect(resolveCleanRegionLabel("0", 15.3, 75.7)).toBe("Karnataka, India");
    expect(resolveCleanRegionLabel("Kolar, Karnataka, India", 13.13, 78.13)).toBe(
      "Kolar, Karnataka, India",
    );
  });
});
