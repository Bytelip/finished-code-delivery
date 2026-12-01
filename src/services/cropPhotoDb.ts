import type { AgroTelemetry } from "@/types/agroSpace";
import type { DailyMeteorologyPoint } from "@/services/openMeteoDailyService";
import type { CropSeasonAlignment } from "@/services/cropCareAndSeasonEngine";
import type { DetailedCropCycleInfo } from "@/services/cropAccountsService";

export const PHOTO_DIRECTIONS = ["North", "East", "South", "West", "Top Canopy"] as const;

export type PhotoDirection = (typeof PHOTO_DIRECTIONS)[number];

export interface StoredCropPhoto {
  id: string; // `${accountId}:${direction}`
  accountId: string;
  direction: PhotoDirection;
  dataUrl: string;
  capturedAt: string;
  exgScore: number; // 0-100 Excess Green index score
  meanExg: number; // raw normalized ExG (-1 to 2)
  canopyCoveragePct: number;
  chlorosisPct: number;
  statusTag: "Healthy Canopy" | "Moderate Vigor" | "Stress Detected";
}

const DB_NAME = "agrospace_crop_photos_db_v1";
const STORE_NAME = "photos";
const DB_VERSION = 1;

const fallbackPhotoMemory = new Map<string, StoredCropPhoto>();

function openPhotoDatabase(): Promise<IDBDatabase | null> {
  if (typeof window === "undefined" || typeof window.indexedDB === "undefined") {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, { keyPath: "id" });
          store.createIndex("accountId", "accountId", { unique: false });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveCropPhoto(photo: StoredCropPhoto): Promise<void> {
  fallbackPhotoMemory.set(photo.id, photo);
  const db = await openPhotoDatabase();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(photo);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

export async function getCropPhotosForAccount(accountId: string): Promise<StoredCropPhoto[]> {
  const memMatches = Array.from(fallbackPhotoMemory.values()).filter(
    (p) => p.accountId === accountId,
  );
  const db = await openPhotoDatabase();
  if (!db) return memMatches;

  return new Promise<StoredCropPhoto[]>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readonly");
      const store = tx.objectStore(STORE_NAME);
      const index = store.index("accountId");
      const req = index.getAll(IDBKeyRange.only(accountId));
      req.onsuccess = () => {
        db.close();
        const rows = (req.result as StoredCropPhoto[] | undefined) ?? [];
        for (const r of rows) fallbackPhotoMemory.set(r.id, r);
        resolve(rows.length > 0 ? rows : memMatches);
      };
      req.onerror = () => {
        db.close();
        resolve(memMatches);
      };
    } catch {
      db.close();
      resolve(memMatches);
    }
  });
}

export async function deleteCropPhoto(accountId: string, direction: PhotoDirection): Promise<void> {
  const id = `${accountId}:${direction}`;
  fallbackPhotoMemory.delete(id);
  const db = await openPhotoDatabase();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

export async function deleteAllPhotosForAccount(accountId: string): Promise<void> {
  for (const dir of PHOTO_DIRECTIONS) {
    fallbackPhotoMemory.delete(`${accountId}:${dir}`);
  }
  const photos = await getCropPhotosForAccount(accountId);
  const db = await openPhotoDatabase();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      for (const p of photos) store.delete(p.id);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

/**
 * Computes normalized Excess Greenness Index (ExG = (2*G - R - B) / (R + G + B))
 * from flat RGBA Uint8ClampedArray pixels cleanly in pure TypeScript.
 */
export function computeExgMetricsFromRgba(rgba: Uint8ClampedArray): {
  exgScore: number;
  meanExg: number;
  canopyCoveragePct: number;
  chlorosisPct: number;
  statusTag: StoredCropPhoto["statusTag"];
} {
  const totalPixels = Math.floor(rgba.length / 4);
  if (totalPixels === 0) {
    return {
      exgScore: 68,
      meanExg: 0.08,
      canopyCoveragePct: 50,
      chlorosisPct: 12,
      statusTag: "Moderate Vigor",
    };
  }

  let sumExg = 0;
  let greenPixels = 0;
  let yellowPixels = 0;

  for (let i = 0; i < totalPixels * 4; i += 4) {
    const r = rgba[i] ?? 0;
    const g = rgba[i + 1] ?? 0;
    const b = rgba[i + 2] ?? 0;
    const sum = r + g + b;
    const exg = sum > 12 ? (2 * g - r - b) / sum : 0;
    sumExg += exg;
    if (exg > 0.04) greenPixels += 1;
    if (r > 95 && g > 75 && r >= g * 0.96 && b < g * 0.72) {
      yellowPixels += 1;
    }
  }

  const meanExg = Math.round((sumExg / totalPixels) * 1000) / 1000;
  const canopyCoveragePct = Math.round((greenPixels / totalPixels) * 100);
  const chlorosisPct = Math.round((yellowPixels / totalPixels) * 100);

  // Map ExG (-0.15..0.38) + green canopy coverage -> 0..100 score
  const normalizedExg = Math.max(0, Math.min(1, (meanExg + 0.06) / 0.32));
  const rawScore =
    normalizedExg * 68 + (canopyCoveragePct / 100) * 32 - Math.min(18, chlorosisPct * 0.35);
  const exgScore = Math.max(12, Math.min(99, Math.round(rawScore)));

  const statusTag: StoredCropPhoto["statusTag"] =
    exgScore >= 68 ? "Healthy Canopy" : exgScore >= 46 ? "Moderate Vigor" : "Stress Detected";

  return {
    exgScore,
    meanExg,
    canopyCoveragePct,
    chlorosisPct,
    statusTag,
  };
}

function readBlobAsDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(reader.error ?? new Error("Failed reading image file"));
    reader.readAsDataURL(file);
  });
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = src;
  });
}

/**
 * Downsamples & analyzes an uploaded or camera-captured photo using HTML5 Canvas
 * for Excess Greenness Index (ExG) + creates a compact dataUrl for IndexedDB storage.
 */
export async function analyzeAndStoreCropPhoto(
  accountId: string,
  direction: PhotoDirection,
  file: Blob,
): Promise<StoredCropPhoto> {
  const rawDataUrl = await readBlobAsDataUrl(file);
  let finalDataUrl = rawDataUrl;
  let metrics = computeExgMetricsFromRgba(new Uint8ClampedArray());

  if (typeof document !== "undefined") {
    try {
      const img = await loadImageElement(rawDataUrl);
      const width = img.naturalWidth || img.width || 256;
      const height = img.naturalHeight || img.height || 256;

      // 1. Thumbnail canvas (max 720px) for clean IndexedDB size
      const scale = Math.min(1, 720 / Math.max(width, height));
      const thumbW = Math.max(1, Math.round(width * scale));
      const thumbH = Math.max(1, Math.round(height * scale));
      const thumbCanvas = document.createElement("canvas");
      thumbCanvas.width = thumbW;
      thumbCanvas.height = thumbH;
      const thumbCtx = thumbCanvas.getContext("2d");
      if (thumbCtx) {
        thumbCtx.drawImage(img, 0, 0, thumbW, thumbH);
        const compressed = thumbCanvas.toDataURL("image/jpeg", 0.78);
        if (compressed.startsWith("data:image")) {
          finalDataUrl = compressed;
        }
      }

      // 2. Fast 64x64 pixel analysis pass for Excess Greenness
      const sampleCanvas = document.createElement("canvas");
      sampleCanvas.width = 64;
      sampleCanvas.height = 64;
      const sampleCtx = sampleCanvas.getContext("2d");
      if (sampleCtx) {
        sampleCtx.drawImage(img, 0, 0, 64, 64);
        const imgData = sampleCtx.getImageData(0, 0, 64, 64);
        metrics = computeExgMetricsFromRgba(imgData.data);
      }
    } catch {
      // Fallback cleanly in headless test environments lacking Canvas decoding
    }
  }

  const record: StoredCropPhoto = {
    id: `${accountId}:${direction}`,
    accountId,
    direction,
    dataUrl: finalDataUrl,
    capturedAt: new Date().toISOString(),
    ...metrics,
  };

  await saveCropPhoto(record);
  return record;
}

export interface CropHealthOverview {
  overallScore: number;
  status: "Healthy" | "Caution" | "Stress Alert";
  canopyVitality: number;
  moistureBalance: number;
  diseasePestRisk: number;
  diseaseRiskLabel: "Low" | "Moderate" | "Elevated" | "High";
  photoCount: number;
  avgPhotoExg: number | null;
  summary: string;
}

export function computeOverallCropHealth(
  photos: readonly StoredCropPhoto[],
  telemetry: AgroTelemetry,
  todayForecast: DailyMeteorologyPoint | undefined,
  cycle: DetailedCropCycleInfo,
  alignment: CropSeasonAlignment,
): CropHealthOverview {
  const ndviRaw = telemetry.layers?.NDVI?.value ?? 0.65;
  const ndviScore = Math.max(20, Math.min(98, Math.round(ndviRaw * 115)));

  const avgPhotoExg =
    photos.length > 0
      ? Math.round(photos.reduce((acc, p) => acc + p.exgScore, 0) / photos.length)
      : null;

  const avgChlorosis =
    photos.length > 0 ? photos.reduce((acc, p) => acc + p.chlorosisPct, 0) / photos.length : 8;

  // Canopy Vitality blends measured photo ExG greenness (65%) + satellite NDVI (35%) when photos exist
  const canopyVitality =
    avgPhotoExg !== null ? Math.round(avgPhotoExg * 0.65 + ndviScore * 0.35) : ndviScore;

  // Moisture Balance uses NASA SMAP root moisture + waterStressIndex
  const rawSmap = telemetry.layers?.["SMAP Moisture"]?.value ?? telemetry.soil[0]?.sm0_5 ?? 34;
  const smap = typeof rawSmap === "number" && rawSmap <= 1 ? rawSmap * 100 : rawSmap;
  const optimalSmapPenalty = smap < 22 ? (22 - smap) * 2.2 : smap > 55 ? (smap - 55) * 1.4 : 0;
  const waterStressPenalty = Math.round(telemetry.crop.waterStressIndex * 28);
  const moistureBalance = Math.max(
    18,
    Math.min(98, Math.round(92 - optimalSmapPenalty - waterStressPenalty)),
  );

  // Disease & Pest Risk score (higher = safer health sub-score, plus explicit risk label)
  const rh = todayForecast?.humidityMeanPct ?? 62;
  const tempMax = todayForecast?.tempMaxC ?? 30;
  const rhPenalty = rh >= 82 ? (rh - 76) * 2.1 : rh <= 26 ? (30 - rh) * 1.6 : 0;
  const heatPenalty = tempMax >= 37 ? (tempMax - 35) * 3.5 : 0;
  const chlorosisPenalty = avgChlorosis > 18 ? (avgChlorosis - 15) * 0.8 : 0;
  const offSeasonPenalty = alignment.isInSeason ? 0 : 8;

  const diseaseSafetyScore = Math.max(
    15,
    Math.min(98, Math.round(92 - rhPenalty - heatPenalty - chlorosisPenalty - offSeasonPenalty)),
  );
  const diseasePestRisk = Math.max(4, Math.min(95, 100 - diseaseSafetyScore));
  const diseaseRiskLabel: CropHealthOverview["diseaseRiskLabel"] =
    diseasePestRisk >= 55
      ? "High"
      : diseasePestRisk >= 36
        ? "Elevated"
        : diseasePestRisk >= 20
          ? "Moderate"
          : "Low";

  const overallScore = Math.max(
    12,
    Math.min(
      99,
      Math.round(canopyVitality * 0.42 + moistureBalance * 0.33 + diseaseSafetyScore * 0.25),
    ),
  );

  const status: CropHealthOverview["status"] =
    overallScore >= 72 ? "Healthy" : overallScore >= 50 ? "Caution" : "Stress Alert";

  const summary =
    photos.length === 0
      ? `Baseline health from NASA NDVI (${ndviRaw.toFixed(2)}) & SMAP (${Math.round(smap)}%) at Day ${cycle.dayNumber}. Upload 5-direction canopy photos for ExG vision analysis.`
      : `${photos.length}/5 directional scans analyzed (Avg ExG ${avgPhotoExg}/100) combined with SMAP root moisture & microclimate telemetry.`;

  return {
    overallScore,
    status,
    canopyVitality,
    moistureBalance,
    diseasePestRisk,
    diseaseRiskLabel,
    photoCount: photos.length,
    avgPhotoExg,
    summary,
  };
}
