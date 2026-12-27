import { describe, expect, it } from "vitest";
import {
  REGION_LABELS,
  filterRegionLabelsForZoom,
  findNearestRegion,
  labelToneForBasemap,
} from "@/lib/regionLabels";

describe("regionLabels dataset and LOD helpers", () => {
  it("bundles all 28 Indian states and 8 union territories plus world countries", () => {
    const indiaStatesAndUts = REGION_LABELS.filter(
      (r) => r.tier === "state" && r.country === "India",
    );
    expect(indiaStatesAndUts.length).toBe(36);

    const names = new Set(indiaStatesAndUts.map((r) => r.name));
    expect(names.has("Karnataka")).toBe(true);
    expect(names.has("Maharashtra")).toBe(true);
    expect(names.has("Tamil Nadu")).toBe(true);
    expect(names.has("Kerala")).toBe(true);
    expect(names.has("Andhra Pradesh")).toBe(true);
    expect(names.has("Telangana")).toBe(true);
    expect(names.has("Delhi")).toBe(true);
    expect(names.has("Ladakh")).toBe(true);

    const countries = REGION_LABELS.filter((r) => r.tier === "country");
    expect(countries.length).toBeGreaterThan(40);
    expect(countries.some((c) => c.name === "India")).toBe(true);
  });

  it("filters labels by zoom/altitude tier (countries -> states+countries -> subtle states)", () => {
    const far = filterRegionLabelsForZoom(2.6);
    expect(far.every((r) => r.tier === "country")).toBe(true);
    expect(far.some((r) => r.name === "India")).toBe(true);
    expect(far.some((r) => r.name === "Karnataka")).toBe(false);

    const regional = filterRegionLabelsForZoom(5.5);
    expect(regional.some((r) => r.name === "Karnataka" && !r.subtle)).toBe(true);
    expect(regional.some((r) => r.name === "Maharashtra" && !r.subtle)).toBe(true);
    expect(regional.some((r) => r.name === "India" && r.subtle)).toBe(true);

    const close = filterRegionLabelsForZoom(12);
    expect(close.every((r) => r.tier === "state")).toBe(true);
    expect(close.some((r) => r.name === "Karnataka" && r.subtle)).toBe(true);
  });

  it("resolves nearest Indian state centroid for offline reverse-geocode fallback", () => {
    const karnataka = findNearestRegion(15.3, 75.7);
    expect(karnataka?.state).toBe("Karnataka");
    expect(karnataka?.country).toBe("India");
    expect(karnataka?.label).toBe("Karnataka, India");

    const maharashtra = findNearestRegion(19.75, 75.71);
    expect(maharashtra?.label).toBe("Maharashtra, India");

    const midOcean = findNearestRegion(0, -160);
    expect(midOcean).toBeNull();
  });

  it("chooses high-contrast label tone per basemap brightness", () => {
    expect(labelToneForBasemap("satellite")).toBe("light");
    expect(labelToneForBasemap("dark")).toBe("light");
    expect(labelToneForBasemap("wind")).toBe("light");
    expect(labelToneForBasemap("terrain")).toBe("dark");
    expect(labelToneForBasemap("default")).toBe("dark");
    expect(labelToneForBasemap("pressure")).toBe("dark");
  });
});
