import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Camera,
  CheckCircle2,
  Compass,
  Image as ImageIcon,
  Loader2,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import type { AgroTelemetry } from "@/types/agroSpace";
import type { DailyMeteorologyPoint } from "@/services/openMeteoDailyService";
import type { CropSeasonAlignment } from "@/services/cropCareAndSeasonEngine";
import type { DetailedCropCycleInfo } from "@/services/cropAccountsService";
import {
  PHOTO_DIRECTIONS,
  analyzeAndStoreCropPhoto,
  computeOverallCropHealth,
  deleteCropPhoto,
  getCropPhotosForAccount,
  type PhotoDirection,
  type StoredCropPhoto,
} from "@/services/cropPhotoDb";
import { getActiveUserId } from "@/services/userStorage";

interface CropHealthInspectionProps {
  accountId: string;
  userId?: string | null | undefined;
  telemetry: AgroTelemetry;
  todayForecast: DailyMeteorologyPoint | undefined;
  cycle: DetailedCropCycleInfo;
  alignment: CropSeasonAlignment;
}

export function CropHealthInspection({
  accountId,
  userId,
  telemetry,
  todayForecast,
  cycle,
  alignment,
}: CropHealthInspectionProps) {
  const effectiveUserId = userId ?? getActiveUserId();
  const [photos, setPhotos] = useState<StoredCropPhoto[]>([]);
  const [loadingPhotos, setLoadingPhotos] = useState(true);
  const [busyDirection, setBusyDirection] = useState<PhotoDirection | null>(null);
  const [cameraDir, setCameraDir] = useState<PhotoDirection | null>(null);
  const [cameraLoading, setCameraLoading] = useState(false);

  const cameraInputsRef = useRef<Record<string, HTMLInputElement | null>>({});
  const uploadInputsRef = useRef<Record<string, HTMLInputElement | null>>({});
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const stopCameraStream = useCallback(() => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const closeCameraModal = useCallback(() => {
    stopCameraStream();
    setCameraDir(null);
    setCameraLoading(false);
  }, [stopCameraStream]);

  useEffect(() => {
    return () => {
      stopCameraStream();
    };
  }, [stopCameraStream]);

  useEffect(() => {
    if (!cameraDir) return undefined;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeCameraModal();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [cameraDir, closeCameraModal]);

  useEffect(() => {
    let active = true;
    setPhotos([]);
    setLoadingPhotos(true);
    if (!effectiveUserId) {
      setLoadingPhotos(false);
      return () => {
        active = false;
      };
    }
    getCropPhotosForAccount(accountId, effectiveUserId)
      .then((rows) => {
        if (!active) return;
        setPhotos(rows);
        setLoadingPhotos(false);
      })
      .catch(() => {
        if (active) setLoadingPhotos(false);
      });
    return () => {
      active = false;
    };
  }, [accountId, effectiveUserId]);

  const photosByDir = useMemo(() => {
    const map = new Map<PhotoDirection, StoredCropPhoto>();
    for (const p of photos) map.set(p.direction, p);
    return map;
  }, [photos]);

  const health = useMemo(
    () => computeOverallCropHealth(photos, telemetry, todayForecast, cycle, alignment),
    [photos, telemetry, todayForecast, cycle, alignment],
  );

  const sortedGallery = useMemo(
    () =>
      [...photos].sort(
        (a, b) => new Date(b.capturedAt).getTime() - new Date(a.capturedAt).getTime(),
      ),
    [photos],
  );

  const handleFileChosen = async (direction: PhotoDirection, file: File | undefined) => {
    if (!file || !effectiveUserId) return;
    setBusyDirection(direction);
    try {
      const stored = await analyzeAndStoreCropPhoto(accountId, direction, file, effectiveUserId);
      setPhotos((prev) => [...prev.filter((p) => p.direction !== direction), stored]);
      toast.success(
        `${direction} canopy photo analyzed (ExG ${stored.exgScore}/100 · ${stored.statusTag})`,
        { id: "crop-photo-status" },
      );
    } catch {
      toast.error(`Could not process ${direction} image. Try a standard JPEG/PNG photo.`, {
        id: "crop-photo-status",
      });
    } finally {
      setBusyDirection(null);
    }
  };

  const handleOpenCamera = async (direction: PhotoDirection) => {
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== "function"
    ) {
      toast.warning("No live camera API available — opening file picker instead.", {
        id: "camera-fallback",
      });
      uploadInputsRef.current[direction]?.click();
      return;
    }

    stopCameraStream();
    setCameraDir(direction);
    setCameraLoading(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
      });
      streamRef.current = stream;
      const videoEl = videoRef.current;
      if (videoEl) {
        videoEl.srcObject = stream;
        await videoEl.play().catch(() => undefined);
      }
      setCameraLoading(false);
    } catch {
      closeCameraModal();
      toast.warning("Camera unavailable or permission denied — opening file picker instead.", {
        id: "camera-fallback",
      });
      uploadInputsRef.current[direction]?.click();
    }
  };

  const handleCaptureFrame = () => {
    const dir = cameraDir;
    const videoEl = videoRef.current;
    if (!dir || !videoEl || !streamRef.current) return;

    const width = videoEl.videoWidth || 640;
    const height = videoEl.videoHeight || 480;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      closeCameraModal();
      toast.error("Could not capture frame from camera.", { id: "camera-fallback" });
      return;
    }
    ctx.drawImage(videoEl, 0, 0, width, height);
    closeCameraModal();
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          toast.error("Could not encode captured photo.", { id: "camera-fallback" });
          return;
        }
        const file = new File([blob], `${dir.toLowerCase()}-capture-${Date.now()}.jpg`, {
          type: "image/jpeg",
        });
        void handleFileChosen(dir, file);
      },
      "image/jpeg",
      0.92,
    );
  };

  const handleRemovePhoto = async (direction: PhotoDirection) => {
    if (!effectiveUserId) return;
    await deleteCropPhoto(accountId, direction, effectiveUserId);
    setPhotos((prev) => prev.filter((p) => p.direction !== direction));
    toast.info(`Removed ${direction} canopy photo.`, { id: "crop-photo-status" });
  };

  const ringColor =
    health.status === "Healthy"
      ? "var(--status-ok)"
      : health.status === "Caution"
        ? "var(--status-warn)"
        : "var(--status-danger)";

  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const strokeOffset = circumference - (health.overallScore / 100) * circumference;

  return (
    <section
      data-testid="crop-health-inspection"
      aria-label="Crop Health Inspection and 5-Direction Canopy Capture"
      className="rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-glass)] p-4 sm:p-6 shadow-[var(--shadow-hud)] backdrop-blur-xl space-y-5"
    >
      {/* Header + Overall Health Score Ring + Breakdown Meters */}
      <div className="flex flex-col gap-5 border-b border-[var(--border-subtle)] pb-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center min-w-0">
          {/* SVG Score Ring */}
          <div className="relative flex size-28 shrink-0 items-center justify-center">
            <svg className="size-28 -rotate-90" viewBox="0 0 108 108">
              <circle
                cx="54"
                cy="54"
                r={radius}
                fill="none"
                stroke="var(--border-subtle)"
                strokeWidth="8"
              />
              <circle
                cx="54"
                cy="54"
                r={radius}
                fill="none"
                stroke={ringColor}
                strokeWidth="8"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={strokeOffset}
                className="transition-all duration-500"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
              <span
                data-testid="overall-crop-health-score"
                className="font-mono text-2xl font-bold tabular-nums text-[var(--text-primary)]"
              >
                {health.overallScore}
              </span>
              <span className="font-mono text-xs uppercase tracking-wider text-[var(--text-muted)]">
                / 100
              </span>
            </div>
          </div>

          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-bold tracking-tight text-[var(--text-primary)]">
                Crop Health Inspection
              </h2>
              <span
                data-testid="overall-crop-health-badge"
                className="inline-flex items-center gap-1 rounded-[var(--radius-full)] border px-2.5 py-0.5 font-mono text-xs font-semibold"
                style={{
                  borderColor: `color-mix(in srgb, ${ringColor} 48%, transparent)`,
                  backgroundColor: `color-mix(in srgb, ${ringColor} 14%, var(--bg-surface))`,
                  color: ringColor,
                }}
              >
                {health.status === "Healthy" ? (
                  <ShieldCheck className="size-3.5" />
                ) : (
                  <ShieldAlert className="size-3.5" />
                )}
                <span>{health.status}</span>
              </span>
              <span className="rounded-[var(--radius-full)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-0.5 font-mono text-xs text-[var(--text-muted)]">
                {health.photoCount}/5 Directions Captured
              </span>
            </div>
            <p className="max-w-xl text-xs sm:text-sm leading-relaxed text-[var(--text-muted)]">
              {health.summary}
            </p>
          </div>
        </div>

        {/* 3 Breakdown Indicators */}
        <div className="grid w-full grid-cols-1 gap-2.5 sm:grid-cols-3 lg:w-[29rem] shrink-0">
          {[
            {
              label: "Canopy Vitality",
              value: health.canopyVitality,
              sub: health.avgPhotoExg !== null ? `ExG Avg ${health.avgPhotoExg}` : "NDVI Baseline",
              color:
                health.canopyVitality >= 70
                  ? "var(--status-ok)"
                  : health.canopyVitality >= 50
                    ? "var(--status-warn)"
                    : "var(--status-danger)",
            },
            {
              label: "Moisture Balance",
              value: health.moistureBalance,
              sub: "NASA SMAP + ETc",
              color:
                health.moistureBalance >= 70
                  ? "var(--status-ok)"
                  : health.moistureBalance >= 50
                    ? "var(--status-warn)"
                    : "var(--status-danger)",
            },
            {
              label: "Disease / Pest Risk",
              value: health.diseasePestRisk,
              sub: `${health.diseaseRiskLabel} Pressure`,
              color:
                health.diseasePestRisk <= 25
                  ? "var(--status-ok)"
                  : health.diseasePestRisk <= 45
                    ? "var(--status-warn)"
                    : "var(--status-danger)",
            },
          ].map((item) => (
            <div
              key={item.label}
              className="rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 space-y-1.5"
            >
              <div className="flex items-center justify-between gap-1 font-mono text-xs">
                <span className="truncate text-[var(--text-muted)]">{item.label}</span>
                <span className="font-bold tabular-nums" style={{ color: item.color }}>
                  {item.value}%
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-[var(--radius-full)] bg-[var(--bg-canvas)]">
                <div
                  className="h-full rounded-[var(--radius-full)] transition-all duration-500"
                  style={{ width: `${item.value}%`, backgroundColor: item.color }}
                />
              </div>
              <div className="truncate font-mono text-xs text-[var(--text-muted)]">
                {item.sub}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* 5-Direction Guided Capture / Upload Slots */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="size-4 text-[var(--accent)]" />
            <h3 className="font-sans text-sm font-semibold text-[var(--text-primary)]">
              All-Direction Field Capture (IndexedDB Persistent + On-Device ExG RGB Vision)
            </h3>
          </div>
          {loadingPhotos && (
            <span className="inline-flex items-center gap-1.5 font-mono text-xs text-[var(--text-muted)]">
              <Loader2 className="size-3.5 animate-spin text-[var(--accent)]" />
              Loading IndexedDB scans…
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {PHOTO_DIRECTIONS.map((dir) => {
            const photo = photosByDir.get(dir);
            const isBusy = busyDirection === dir;
            const statusColor = !photo
              ? "var(--text-muted)"
              : photo.statusTag === "Healthy Canopy"
                ? "var(--status-ok)"
                : photo.statusTag === "Moderate Vigor"
                  ? "var(--status-warn)"
                  : "var(--status-danger)";

            return (
              <div
                key={dir}
                data-testid={`photo-slot-${dir}`}
                className="flex flex-col justify-between overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-mono text-xs font-bold text-[var(--text-primary)]">
                    <Compass className="size-3.5 text-[var(--accent)]" />
                    {dir}
                  </span>
                  <span
                    className="rounded-[var(--radius-full)] border px-2 py-0.5 font-mono text-xs font-semibold"
                    style={{
                      borderColor: photo
                        ? `color-mix(in srgb, ${statusColor} 45%, transparent)`
                        : "var(--border-subtle)",
                      color: statusColor,
                    }}
                  >
                    {photo ? photo.statusTag : "Pending"}
                  </span>
                </div>

                {/* Preview Frame */}
                <div className="relative flex aspect-[4/3] w-full items-center justify-center overflow-hidden rounded-[var(--radius-md)] border border-dashed border-[var(--border-subtle)] bg-[var(--bg-canvas)]">
                  {isBusy ? (
                    <div className="flex flex-col items-center gap-1 font-mono text-xs text-[var(--accent)]">
                      <Loader2 className="size-5 animate-spin" />
                      <span>Analyzing RGB ExG…</span>
                    </div>
                  ) : photo ? (
                    <>
                      <img
                        src={photo.dataUrl}
                        alt={`${dir} canopy inspection`}
                        className="size-full object-cover"
                      />
                      <button
                        type="button"
                        aria-label={`Delete ${dir} photo`}
                        onClick={() => void handleRemovePhoto(dir)}
                        className="btn-icon absolute right-1.5 top-1.5"
                        title={`Remove ${dir} photo`}
                      >
                        <Trash2 className="size-3.5 text-[var(--status-danger)]" />
                      </button>
                    </>
                  ) : (
                    <div className="flex flex-col items-center gap-1 px-2 text-center font-mono text-xs text-[var(--text-muted)]">
                      <ImageIcon className="size-5 opacity-60" />
                      <span>Capture {dir} leaf angle</span>
                    </div>
                  )}
                </div>

                {/* Readout */}
                {photo ? (
                  <div className="space-y-0.5 font-mono text-xs tabular-nums text-[var(--text-muted)]">
                    <div className="flex justify-between">
                      <span>ExG Score</span>
                      <span className="font-bold text-[var(--text-primary)]">
                        {photo.exgScore}/100
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>Canopy / Chlorosis</span>
                      <span>
                        {photo.canopyCoveragePct}% / {photo.chlorosisPct}%
                      </span>
                    </div>
                    <div className="truncate text-xs">
                      {new Date(photo.capturedAt).toLocaleString()}
                    </div>
                  </div>
                ) : (
                  <p className="font-mono text-xs leading-snug text-[var(--text-muted)]">
                    Auto-computes Excess Greenness & stress alerts on capture.
                  </p>
                )}

                {/* Hidden File Inputs: Camera Capture (mobile) & File Upload (desktop) */}
                <input
                  ref={(el) => {
                    cameraInputsRef.current[dir] = el;
                  }}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  aria-label={`Capture ${dir} camera photo`}
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    void handleFileChosen(dir, file);
                  }}
                />
                <input
                  ref={(el) => {
                    uploadInputsRef.current[dir] = el;
                  }}
                  type="file"
                  accept="image/*"
                  aria-label={`Upload ${dir} image file`}
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    void handleFileChosen(dir, file);
                  }}
                />

                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleOpenCamera(dir)}
                    disabled={isBusy}
                    className="btn-secondary"
                  >
                    <Camera className="size-3.5 shrink-0" />
                    <span>Camera</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => uploadInputsRef.current[dir]?.click()}
                    disabled={isBusy}
                    className="btn-secondary"
                  >
                    <Upload className="size-3.5 shrink-0" />
                    <span>Upload</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Timestamped Inspection Gallery */}
      {sortedGallery.length > 0 && (
        <div
          data-testid="inspection-gallery"
          className="rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 space-y-2.5"
        >
          <div className="flex items-center justify-between">
            <span className="font-mono text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Timestamped Inspection Gallery
            </span>
            <span className="font-mono text-xs text-[var(--status-ok)] inline-flex items-center gap-1">
              <CheckCircle2 className="size-3.5" />
              Saved locally in IndexedDB
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-5">
            {sortedGallery.map((item) => (
              <div
                key={item.id}
                className="overflow-hidden rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)]"
              >
                <img
                  src={item.dataUrl}
                  alt={`${item.direction} gallery thumbnail`}
                  className="aspect-[16/10] w-full object-cover"
                />
                <div className="p-2 font-mono text-xs space-y-0.5">
                  <div className="flex items-center justify-between font-bold text-[var(--text-primary)]">
                    <span>{item.direction}</span>
                    <span className="text-[var(--accent)]">ExG {item.exgScore}</span>
                  </div>
                  <div className="truncate text-[var(--text-muted)]">
                    {new Date(item.capturedAt).toLocaleString()}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
      {/* Live In-Browser Camera Capture Modal */}
      {cameraDir &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Live camera capture for ${cameraDir}`}
            data-testid="live-camera-modal"
            className="fixed inset-0 z-[10020] flex items-center justify-center bg-black/80 p-4 backdrop-blur-md"
            onClick={closeCameraModal}
          >
            <div
              className="w-full max-w-lg rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-hud)] space-y-3 text-[var(--text-primary)]"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-2.5">
                <div className="flex items-center gap-2">
                  <Camera className="size-4 text-[var(--accent)]" />
                  <h3 className="font-sans text-sm font-semibold">
                    Live Canopy Capture — {cameraDir}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={closeCameraModal}
                  aria-label="Close camera modal"
                  className="btn-icon"
                >
                  <X className="size-4" />
                </button>
              </div>

              <div className="relative overflow-hidden rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-black aspect-video">
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className="size-full object-cover"
                />
                {cameraLoading && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/70 font-mono text-xs text-[var(--text-secondary)]">
                    <Loader2 className="size-5 animate-spin text-[var(--accent)]" />
                    <span>Starting camera preview…</span>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                <button type="button" onClick={closeCameraModal} className="btn-secondary">
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={cameraLoading}
                  onClick={handleCaptureFrame}
                  className="btn-primary"
                >
                  <Camera className="size-4" />
                  <span>Capture Photo</span>
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </section>
  );
}
