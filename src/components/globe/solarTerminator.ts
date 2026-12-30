const DEG_TO_RAD = Math.PI / 180;

function julianDay(date: Date): number {
  return date.getTime() / 86_400_000 + 2_440_587.5;
}

/** Approximate geocentric subsolar point for the supplied UTC instant. */
export function subsolarPoint(date: Date): { lat: number; lon: number } {
  const jd = julianDay(date);
  const days = jd - 2_451_545;
  const meanLongitude = (280.46 + 0.9856474 * days) % 360;
  const meanAnomaly = (357.528 + 0.9856003 * days) * DEG_TO_RAD;
  const eclipticLongitude =
    (meanLongitude + 1.915 * Math.sin(meanAnomaly) + 0.02 * Math.sin(2 * meanAnomaly)) *
    DEG_TO_RAD;
  const obliquity = (23.439 - 0.0000004 * days) * DEG_TO_RAD;
  const rightAscension = Math.atan2(
    Math.cos(obliquity) * Math.sin(eclipticLongitude),
    Math.cos(eclipticLongitude),
  );
  const declination = Math.asin(Math.sin(obliquity) * Math.sin(eclipticLongitude));
  const siderealAngle =
    (280.46061837 + 360.98564736629 * days) * DEG_TO_RAD;
  const longitude = ((rightAscension - siderealAngle) / DEG_TO_RAD + 540) % 360 - 180;

  return { lat: declination / DEG_TO_RAD, lon: longitude };
}

/** Paints a transparent, softly feathered night side onto an equirectangular canvas. */
export function paintNightSide(canvas: HTMLCanvasElement, date: Date): void {
  const width = canvas.width;
  const height = canvas.height;
  const context = canvas.getContext("2d");
  if (!context || width < 1 || height < 1) return;

  const sun = subsolarPoint(date);
  const sunLat = sun.lat * DEG_TO_RAD;
  const sunLon = sun.lon * DEG_TO_RAD;
  const sinSunLat = Math.sin(sunLat);
  const cosSunLat = Math.cos(sunLat);
  const pixels = context.createImageData(width, height);

  for (let y = 0; y < height; y += 1) {
    const lat = (90 - (y / (height - 1)) * 180) * DEG_TO_RAD;
    const sinLat = Math.sin(lat);
    const cosLat = Math.cos(lat);
    for (let x = 0; x < width; x += 1) {
      const lon = ((x / (width - 1)) * 360 - 180) * DEG_TO_RAD;
      const daylight =
        sinLat * sinSunLat + cosLat * cosSunLat * Math.cos(lon - sunLon);
      const night = Math.max(0, Math.min(1, (0.08 - daylight) / 0.17));
      const index = (y * width + x) * 4;
      pixels.data[index] = 4;
      pixels.data[index + 1] = 9;
      pixels.data[index + 2] = 24;
      pixels.data[index + 3] = Math.round(night * 104);
    }
  }

  context.putImageData(pixels, 0, 0);
}
