import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CROP_ACCOUNTS_STORAGE_KEY,
  createCropAccount,
  getCropAccountById,
  loadCropAccounts,
} from "@/services/cropAccountsService";
import {
  DEFAULT_MY_CROP_ID,
  MY_CROP_STORAGE_KEY,
  loadMyCropState,
  saveMyCropState,
} from "@/services/cropCareAndSeasonEngine";
import {
  getCropPhotosForAccount,
  resetPhotoMemoryCache,
  saveCropPhoto,
} from "@/services/cropPhotoDb";
import {
  SAVED_LOCATION_KEY,
  getStoredLocation,
  saveStoredLocation,
} from "@/utils/preciseLocation";
import {
  USER_STORAGE_PREFIX,
  readUserStorageRaw,
  setActiveUserId,
  userStorageKey,
  writeUserStorageRaw,
} from "@/services/userStorage";
import { ThemeProvider, useTheme } from "@/context/ThemeContext";
import { HazardAlertCenter } from "@/components/HazardAlertCenter";
import { generateTelemetry } from "@/services/mockNasaTelemetry";

const mockNavigate = vi.fn();
const mockToastInfo = vi.fn();

vi.mock("@tanstack/react-router", async () => {
  const actual =
    await vi.importActual<typeof import("@tanstack/react-router")>("@tanstack/react-router");
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

vi.mock("sonner", () => ({
  toast: {
    info: (...args: unknown[]) => mockToastInfo(...args),
    success: vi.fn(),
    error: vi.fn(),
    warning: vi.fn(),
  },
}));

import { CropAccountWorkspace } from "@/routes/crop.$accountId";

const USER_A = "user-a-uid";
const USER_B = "user-b-uid";

const sampleTelemetry = generateTelemetry({
  lat: 13.1367,
  lon: 78.1292,
  borewellDepth: 60,
  season: "Kharif",
  scenario: "Cat-4 Cyclone",
  irrigation: "Borewell",
});

function ThemeProbe() {
  const { theme, mode, setTheme, setMode, customConfig, updateCustomConfig } = useTheme();
  return (
    <div>
      <span data-testid="theme-id">{theme}</span>
      <span data-testid="theme-mode">{mode}</span>
      <span data-testid="theme-accent">{customConfig?.accent ?? "none"}</span>
      <button type="button" onClick={() => setTheme("solar-harvest")}>
        set-solar
      </button>
      <button type="button" onClick={() => setMode("light")}>
        set-light
      </button>
      <button
        type="button"
        onClick={() => updateCustomConfig({ accent: "#22C55E" })}
      >
        set-accent
      </button>
    </div>
  );
}

beforeEach(() => {
  window.localStorage.clear();
  resetPhotoMemoryCache(true);
  setActiveUserId(null);
  mockNavigate.mockReset();
  mockToastInfo.mockReset();
});

afterEach(() => {
  cleanup();
  setActiveUserId(null);
  resetPhotoMemoryCache(true);
  document.documentElement.style.removeProperty("--accent");
  vi.restoreAllMocks();
});

describe("Strict multi-user account separation and data isolation", () => {
  it("isolates crops, photos, my-crop state, location, settings, checklists, themes, and route access across User A -> Sign Out -> User B -> User A", async () => {
    // 1. Seed legacy un-scoped localStorage keys before any user signs in.
    window.localStorage.setItem(
      CROP_ACCOUNTS_STORAGE_KEY,
      JSON.stringify([
        {
          id: "legacy-crop-1",
          cropId: "wheat",
          lat: 20,
          lon: 78,
          regionLabel: "Legacy Field",
          plantingDateTime: "2026-01-01T07:00",
          acres: 99,
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z",
        },
      ]),
    );
    window.localStorage.setItem(
      MY_CROP_STORAGE_KEY,
      JSON.stringify({ cropId: "wheat", plantingDate: "2026-01-01", growthStage: "Flowering" }),
    );
    window.localStorage.setItem(
      SAVED_LOCATION_KEY,
      JSON.stringify({ lat: 9.99, lon: 9.99, label: "Legacy Location" }),
    );

    // 2. Sign in as User A and populate all user-owned stores.
    setActiveUserId(USER_A);

    const userACrop = createCropAccount({
      cropId: "tomato",
      lat: 13.1367,
      lon: 78.1292,
      regionLabel: "Kolar, Karnataka, India",
      plantingDateTime: "2026-11-10T06:30",
      acres: 2,
    });
    expect(userACrop.userId).toBe(USER_A);
    expect(userStorageKey("crops", USER_A)).toBe(`${USER_STORAGE_PREFIX}${USER_A}:crops`);

    await saveCropPhoto({
      id: `${USER_A}:${userACrop.id}:North`,
      userId: USER_A,
      accountId: userACrop.id,
      direction: "North",
      dataUrl: "data:image/jpeg;base64,user-a-photo",
      capturedAt: "2026-12-01T08:00:00.000Z",
      exgScore: 86,
      meanExg: 0.55,
      canopyCoveragePct: 78,
      chlorosisPct: 4,
      statusTag: "Healthy Canopy",
    });

    saveMyCropState({
      cropId: "tomato",
      plantingDate: "2026-11-10",
      growthStage: "Vegetative",
    });
    saveStoredLocation(13.1367, 78.1292, "Kolar Farm A");
    writeUserStorageRaw("settings", "tour_completed", USER_A);

    const { unmount: unmountHazard } = render(
      <HazardAlertCenter telemetry={sampleTelemetry} variant="full" initialLanguage="en" />,
    );
    const firstStepBtn = screen.getByText(/Dig radial drainage trenches/i).closest("button")!;
    fireEvent.click(firstStepBtn);
    expect(firstStepBtn.className).toContain("line-through");
    unmountHazard();

    const { unmount: unmountTheme } = render(
      <ThemeProvider>
        <ThemeProbe />
      </ThemeProvider>,
    );
    fireEvent.click(screen.getByText("set-solar"));
    fireEvent.click(screen.getByText("set-light"));
    fireEvent.click(screen.getByText("set-accent"));
    expect(screen.getByTestId("theme-id")).toHaveTextContent("solar-harvest");
    expect(screen.getByTestId("theme-mode")).toHaveTextContent("light");

    // 3. Sign out -> reset all in-memory & scoped state cleanly.
    act(() => {
      setActiveUserId(null);
    });
    expect(loadCropAccounts()).toEqual([]);
    expect(await getCropPhotosForAccount(userACrop.id)).toEqual([]);
    expect(loadMyCropState().cropId).toBe(DEFAULT_MY_CROP_ID);
    expect(getStoredLocation()).toBeNull();
    expect(readUserStorageRaw("settings")).toBeNull();
    expect(screen.getByTestId("theme-id")).toHaveTextContent("orbital-emerald");
    expect(screen.getByTestId("theme-mode")).toHaveTextContent("dark");
    expect(document.documentElement.style.getPropertyValue("--accent")).toBe("");
    unmountTheme();

    // 4. Sign in as User B -> confirm clean empty state and zero leakage from User A or legacy keys.
    setActiveUserId(USER_B);
    expect(loadCropAccounts()).toEqual([]);
    expect(await getCropPhotosForAccount(userACrop.id)).toEqual([]);
    expect(getCropAccountById(userACrop.id, USER_B)).toBeNull();
    expect(loadMyCropState()).toEqual({
      cropId: DEFAULT_MY_CROP_ID,
      plantingDate: "",
      growthStage: "Auto",
    });
    expect(getStoredLocation()).toBeNull();
    expect(readUserStorageRaw("settings", USER_B)).toBeNull();

    // Checklist starts empty for User B
    const { unmount: unmountHazardB } = render(
      <HazardAlertCenter telemetry={sampleTelemetry} variant="full" initialLanguage="en" />,
    );
    expect(screen.getByText(/Dig radial drainage trenches/i).closest("button")!.className).not.toContain(
      "line-through",
    );
    unmountHazardB();

    // Route guard blocks User B from opening User A's /crop/:accountId URL
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("Offline test")));
    const { unmount: unmountGuard } = render(
      <CropAccountWorkspace accountId={userACrop.id} userId={USER_B} />,
    );
    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith({ to: "/", replace: true });
    });
    expect(mockToastInfo).toHaveBeenCalledWith(
      "This crop account is unavailable or belongs to another user.",
      { id: "crop-route-guard" },
    );
    expect(screen.queryByTestId("land-acres-input")).not.toBeInTheDocument();
    unmountGuard();

    // 5. User B creates their own crop (Wheat, 5 Acres) + photo.
    const userBCrop = createCropAccount({
      cropId: "wheat",
      lat: 28.6139,
      lon: 77.209,
      regionLabel: "Delhi NCR, India",
      plantingDateTime: "2026-11-20T07:00",
      acres: 5,
    });
    await saveCropPhoto({
      id: `${USER_B}:${userBCrop.id}:North`,
      userId: USER_B,
      accountId: userBCrop.id,
      direction: "North",
      dataUrl: "data:image/jpeg;base64,user-b-photo",
      capturedAt: "2026-12-01T09:00:00.000Z",
      exgScore: 71,
      meanExg: 0.32,
      canopyCoveragePct: 60,
      chlorosisPct: 12,
      statusTag: "Moderate Vigor",
    });

    expect(loadCropAccounts()).toHaveLength(1);
    expect(loadCropAccounts()[0]?.id).toBe(userBCrop.id);

    // 6. Switch back to User A -> User A's data is intact and User B's data is invisible.
    setActiveUserId(USER_A);
    const reloadedA = loadCropAccounts();
    expect(reloadedA).toHaveLength(1);
    expect(reloadedA[0]?.id).toBe(userACrop.id);
    expect(reloadedA[0]?.cropId).toBe("tomato");
    expect(reloadedA[0]?.acres).toBe(2);

    const photosA = await getCropPhotosForAccount(userACrop.id);
    expect(photosA).toHaveLength(1);
    expect(photosA[0]?.userId).toBe(USER_A);
    expect(photosA[0]?.dataUrl).toBe("data:image/jpeg;base64,user-a-photo");
    expect(await getCropPhotosForAccount(userBCrop.id)).toEqual([]);
    expect(getCropAccountById(userBCrop.id, USER_A)).toBeNull();
    expect(getStoredLocation()?.label).toBe("Kolar Farm A");
    expect(readUserStorageRaw("settings", USER_A)).toBe("tour_completed");

    // Verify User A's checklist and theme hydrated back cleanly.
    render(<HazardAlertCenter telemetry={sampleTelemetry} variant="full" initialLanguage="en" />);
    expect(screen.getByText(/Dig radial drainage trenches/i).closest("button")!.className).toContain(
      "line-through",
    );

    render(
      <ThemeProvider>
        <ThemeProbe />
      </ThemeProvider>,
    );
    expect(screen.getByTestId("theme-id")).toHaveTextContent("solar-harvest");
    expect(screen.getByTestId("theme-mode")).toHaveTextContent("light");
  });

  it("drops corrupted cross-user crop records injected into another user's localStorage key", () => {
    setActiveUserId(USER_B);
    const key = userStorageKey("crops", USER_B)!;
    window.localStorage.setItem(
      key,
      JSON.stringify([
        {
          id: "spoofed-a",
          userId: USER_A,
          cropId: "tomato",
          lat: 13.1,
          lon: 78.1,
          regionLabel: "User A Field",
          plantingDateTime: "2026-11-10T06:30",
          acres: 2,
          createdAt: "2026-11-10T00:00:00.000Z",
          updatedAt: "2026-11-10T00:00:00.000Z",
        },
      ]),
    );

    expect(loadCropAccounts(USER_B)).toEqual([]);
  });
});
