import * as THREE from "three";
import maplibregl, {
  type CustomLayerInterface,
  type CustomRenderMethodInput,
  type Map as MapLibreMap,
} from "maplibre-gl";

export interface FieldTerrainConfig {
  lat: number;
  lon: number;
  acres: number;
  cropName: string;
  healthScore: number;
  basemapStyle: string;
}

const FIELD_LAYER_ID = "agrospace-field-terrain";
const WORLD_METERS = 40_075_016.686;
const ESRI_IMAGERY_TILE =
  "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile";
const ESRI_TERRAIN_TILE =
  "https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile";

function tileForLocation(lat: number, lon: number, targetMeters: number, basemapStyle: string) {
  const latitude = THREE.MathUtils.clamp(lat, -85, 85);
  const latitudeRadians = THREE.MathUtils.degToRad(latitude);
  const zoom = THREE.MathUtils.clamp(
    Math.round(Math.log2((WORLD_METERS * Math.cos(latitudeRadians)) / Math.max(targetMeters, 1))),
    8,
    18,
  );
  const count = 2 ** zoom;
  const x = Math.floor(((lon + 180) / 360) * count);
  const y = Math.floor(
    ((1 - Math.asinh(Math.tan(latitudeRadians)) / Math.PI) / 2) * count,
  );
  const tileService = basemapStyle === "terrain" ? ESRI_TERRAIN_TILE : ESRI_IMAGERY_TILE;
  return `${tileService}/${zoom}/${y}/${x}`;
}

function createSurface(width: number, depth: number, health: number) {
  const segments = 40;
  const geometry = new THREE.BufferGeometry();
  const positions: number[] = [];
  const uvs: number[] = [];
  const healthColors: number[] = [];
  const indices: number[] = [];
  const low = new THREE.Color("#e87936");
  const mid = new THREE.Color("#eabf45");
  const high = new THREE.Color("#37d39a");

  for (let row = 0; row <= segments; row += 1) {
    const v = row / segments;
    const y = (v - 0.5) * depth;
    for (let column = 0; column <= segments; column += 1) {
      const u = column / segments;
      const x = (u - 0.5) * width;
      const rolling =
        Math.sin(u * Math.PI * 2.1) * Math.sin(v * Math.PI * 1.8) * 2.7 +
        Math.sin(u * Math.PI * 4.3 + v * 1.1) * 0.8;
      positions.push(x, y, rolling);
      uvs.push(u, v);

      const localStress = Math.sin(u * 9.1 + v * 3.3) * 0.08 + Math.cos(v * 8.2) * 0.045;
      const score = THREE.MathUtils.clamp(health + localStress, 0, 100);
      const color =
        score < 50
          ? low.clone().lerp(mid, score / 50)
          : mid.clone().lerp(high, (score - 50) / 50);
      healthColors.push(color.r, color.g, color.b);
    }
  }

  for (let row = 0; row < segments; row += 1) {
    for (let column = 0; column < segments; column += 1) {
      const topLeft = row * (segments + 1) + column;
      const topRight = topLeft + 1;
      const bottomLeft = topLeft + segments + 1;
      const bottomRight = bottomLeft + 1;
      indices.push(topLeft, bottomLeft, topRight, topRight, bottomLeft, bottomRight);
    }
  }

  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(healthColors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function createSideWalls(width: number, depth: number) {
  const geometry = new THREE.BufferGeometry();
  const halfWidth = width / 2;
  const halfDepth = depth / 2;
  const bottom = -Math.max(12, Math.min(50, Math.sqrt(width * depth) * 0.16));
  const corners: Array<[number, number, number, number]> = [
    [-halfWidth, -halfDepth, halfWidth, -halfDepth],
    [halfWidth, -halfDepth, halfWidth, halfDepth],
    [halfWidth, halfDepth, -halfWidth, halfDepth],
    [-halfWidth, halfDepth, -halfWidth, -halfDepth],
  ];
  const positions: number[] = [];
  const indices: number[] = [];

  for (const [x1, y1, x2, y2] of corners) {
    const start = positions.length / 3;
    positions.push(x1, y1, 0, x2, y2, 0, x2, y2, bottom, x1, y1, bottom);
    indices.push(start, start + 1, start + 2, start, start + 2, start + 3);
  }

  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function configureTexture(texture: THREE.Texture) {
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
}

export function createFieldTerrainLayer(config: FieldTerrainConfig): CustomLayerInterface {
  let map: MapLibreMap | null = null;
  let renderer: THREE.WebGLRenderer | null = null;
  let scene: THREE.Scene | null = null;
  let camera: THREE.Camera | null = null;
  let surfaceGeometry: THREE.BufferGeometry | null = null;
  let sideGeometry: THREE.BufferGeometry | null = null;
  let imagery: THREE.Texture | null = null;
  let disposed = false;
  let widthMeters = 0;
  let depthMeters = 0;
  let anchor = new THREE.Matrix4();
  let latestConfig = config;

  return {
    id: FIELD_LAYER_ID,
    type: "custom",
    renderingMode: "3d",
    onAdd(nextMap, gl) {
      map = nextMap;
      const acres = THREE.MathUtils.clamp(latestConfig.acres || 1, 0.05, 100_000);
      const fieldSideMeters = Math.sqrt(acres * 4046.8564224);
      widthMeters = fieldSideMeters * 1.22;
      depthMeters = fieldSideMeters / 1.22;
      const mercator = maplibregl.MercatorCoordinate.fromLngLat(
        { lng: latestConfig.lon, lat: latestConfig.lat },
        0,
      );
      const mercatorScale = mercator.meterInMercatorCoordinateUnits();
      anchor = new THREE.Matrix4()
        .makeTranslation(mercator.x, mercator.y, mercator.z)
        .multiply(new THREE.Matrix4().makeScale(mercatorScale, -mercatorScale, mercatorScale));

      renderer = new THREE.WebGLRenderer({
        canvas: map.getCanvas(),
        context: gl,
        alpha: true,
        antialias: false,
        powerPreference: "low-power",
      });
      renderer.autoClear = false;
      renderer.setPixelRatio(1);

      scene = new THREE.Scene();
      camera = new THREE.Camera();
      surfaceGeometry = createSurface(widthMeters, depthMeters, latestConfig.healthScore);
      sideGeometry = createSideWalls(widthMeters, depthMeters);

      const ground = new THREE.MeshBasicMaterial({ color: "#50644d", side: THREE.DoubleSide });
      const health = new THREE.MeshBasicMaterial({
        color: "#ffffff",
        vertexColors: true,
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        side: THREE.DoubleSide,
      });
      const sideMaterial = new THREE.MeshBasicMaterial({ color: "#20332e", side: THREE.DoubleSide });
      const plot = new THREE.Mesh(surfaceGeometry, ground);
      plot.name = `Field terrain for ${latestConfig.cropName}`;
      plot.position.z = 0.16;
      const healthOverlay = new THREE.Mesh(surfaceGeometry, health);
      healthOverlay.position.z = 0.34;
      const sides = new THREE.Mesh(sideGeometry, sideMaterial);
      sides.position.z = -0.2;
      scene.add(plot, healthOverlay, sides);

      const outlinePoints = [
        new THREE.Vector3(-widthMeters / 2, -depthMeters / 2, 0.45),
        new THREE.Vector3(widthMeters / 2, -depthMeters / 2, 0.45),
        new THREE.Vector3(widthMeters / 2, depthMeters / 2, 0.45),
        new THREE.Vector3(-widthMeters / 2, depthMeters / 2, 0.45),
      ];
      const outlineGeometry = new THREE.BufferGeometry().setFromPoints(outlinePoints);
      const outlineMaterial = new THREE.LineBasicMaterial({ color: "#d6fff0", linewidth: 1 });
      const outline = new THREE.LineLoop(outlineGeometry, outlineMaterial);
      outline.name = "Crop plot boundary";
      scene.add(outline);

      const targetSize = Math.max(widthMeters, depthMeters) * 1.4;
      const loader = new THREE.TextureLoader();
      loader.setCrossOrigin("anonymous");
      loader.load(
        tileForLocation(
          latestConfig.lat,
          latestConfig.lon,
          targetSize,
          latestConfig.basemapStyle,
        ),
        (texture) => {
          if (disposed) {
            texture.dispose();
            return;
          }
          imagery = texture;
          configureTexture(texture);
          ground.map = texture;
          ground.color.set("#ffffff");
          ground.needsUpdate = true;
          map?.triggerRepaint();
        },
        undefined,
        () => {
          // The Esri basemap remains visible below this mesh if a tile is unavailable.
        },
      );
    },
    render(gl, options: CustomRenderMethodInput) {
      if (!renderer || !scene || !camera) return;
      const projection = new THREE.Matrix4().fromArray(
        options.modelViewProjectionMatrix as unknown as number[],
      );
      camera.projectionMatrix.copy(projection.multiply(anchor));
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
      renderer.resetState();
      renderer.render(scene, camera);
      renderer.resetState();
      void gl;
    },
    onRemove() {
      disposed = true;
      scene?.traverse((object) => {
        if (object instanceof THREE.Mesh || object instanceof THREE.LineLoop) {
          object.geometry.dispose();
          const materials = Array.isArray(object.material) ? object.material : [object.material];
          materials.forEach((material) => material.dispose());
        }
      });
      surfaceGeometry?.dispose();
      sideGeometry?.dispose();
      imagery?.dispose();
      renderer?.dispose();
      scene = null;
      camera = null;
      renderer = null;
      map = null;
      surfaceGeometry = null;
      sideGeometry = null;
      imagery = null;
    },
  };
}
