import * as THREE from 'three';
import type { EconomyType } from '../game/types';
import { getRegolithPBRSet, heightfieldToNormalTexture } from './pbrMaterials';
import { createCrateredRockGeometry } from './proceduralGeometry';

export type PlanetArchetype = 'terrestrial' | 'gas_jupiter' | 'ice_saturn' | 'volcanic';

export interface PlanetBuildOptions {
  seed: string;
  economy: EconomyType;
  factionColor: string;
  size: number;
  detailed?: boolean;
  discovered?: boolean;
  archetypeOverride?: PlanetArchetype;
}

function hashStr(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function noise2D(x: number, y: number, seedNum: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;

  const h = (ix: number, iy: number) => {
    let n = (ix * 374761393 + iy * 668265263 + seedNum * 1442695041) | 0;
    n = (n ^ (n >>> 13)) * 1274126177;
    return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
  };

  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = h(xi, yi);
  const b = h(xi + 1, yi);
  const c = h(xi, yi + 1);
  const d = h(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function fbm(x: number, y: number, seedNum: number, octaves = 4): number {
  let val = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    val += amp * noise2D(x * freq, y * freq, seedNum + i * 97);
    freq *= 2.05;
    amp *= 0.5;
  }
  return val;
}

function selectArchetype(economy: EconomyType, seedNum: number): PlanetArchetype {
  switch (economy) {
    case 'Agricultural':
      return 'terrestrial';
    case 'Refinery':
      return 'gas_jupiter';
    case 'Industrial':
      return seedNum % 2 === 0 ? 'volcanic' : 'gas_jupiter';
    case 'Mining':
    case 'Frontier':
    case 'Smuggler Haven':
      return seedNum % 3 === 0 ? 'gas_jupiter' : 'volcanic';
    case 'Trade Hub':
      return seedNum % 2 === 0 ? 'ice_saturn' : 'terrestrial';
    case 'High-Tech':
    default:
      return seedNum % 3 === 0 ? 'ice_saturn' : 'terrestrial';
  }
}

function createPlanetTextures(
  seedNum: number,
  archetype: PlanetArchetype,
  factionColor: THREE.Color,
  detailed: boolean
) {
  const width = detailed ? 512 : 256;
  const height = detailed ? 256 : 128;

  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = width;
  albedoCanvas.height = height;
  const aCtx = albedoCanvas.getContext('2d')!;
  const aImg = aCtx.createImageData(width, height);

  const emissiveCanvas = document.createElement('canvas');
  emissiveCanvas.width = width;
  emissiveCanvas.height = height;
  const eCtx = emissiveCanvas.getContext('2d')!;
  const eImg = eCtx.createImageData(width, height);

  const heights = new Float32Array(width * height);
  const roughBytes = new Uint8Array(width * height * 4);

  const isCyanIce = archetype === 'ice_saturn' && seedNum % 2 === 0;
  const atmoColor =
    archetype === 'terrestrial'
      ? new THREE.Color(0x38bdf8)
      : archetype === 'gas_jupiter'
        ? new THREE.Color(0xf59e0b)
        : archetype === 'ice_saturn'
          ? new THREE.Color(isCyanIce ? 0x22d3ee : 0xfde68a)
          : factionColor.clone().lerp(new THREE.Color(0xf97316), 0.5);

  const stormU = 0.34;
  const stormV = 0.61;

  for (let py = 0; py < height; py++) {
    const v = py / height;
    const lat = Math.abs(v - 0.5) * 2;

    for (let px = 0; px < width; px++) {
      const u = px / width;
      const angle = u * Math.PI * 2;
      const nx = Math.cos(angle) * 2.4 + 4.0;
      const nz = Math.sin(angle) * 2.4 + 4.0;
      const ny = v * 4.8;

      const cellIdx = py * width + px;
      const idx = cellIdx * 4;

      let r = 20;
      let g = 40;
      let b = 80;
      let er = 0;
      let eg = 0;
      let eb = 0;
      let hVal = 0.5;
      let roughVal = 0.72;

      if (archetype === 'gas_jupiter' || archetype === 'ice_saturn') {
        // Turbulent latitudinal cloud belts + swirling eddies + Great Storm Eye
        const warp = fbm(nx * 1.4, ny * 2.1 + nz * 0.5, seedNum, detailed ? 4 : 3) - 0.5;
        const bandCoord = v * 15.0 + warp * 2.6;
        const belt = Math.sin(bandCoord * Math.PI) * 0.5 + 0.5;
        const fine = Math.cos(bandCoord * Math.PI * 2.3 + warp * 4.0) * 0.5 + 0.5;

        // Great Storm Vortex
        const du = Math.min(Math.abs(u - stormU), 1 - Math.abs(u - stormU)) * 2.1;
        const dv = (v - stormV) * 3.4;
        const stormDist = Math.hypot(du, dv);
        const stormFactor = stormDist < 0.28 ? Math.pow(1 - stormDist / 0.28, 1.5) : 0;

        if (archetype === 'gas_jupiter') {
          // Rich ochre, cream, rust, and burnt sienna bands
          r = Math.round(92 + belt * 136 + fine * 22);
          g = Math.round(52 + belt * 116 + fine * 26);
          b = Math.round(38 + belt * 82 + fine * 24);
          if (stormFactor > 0.05) {
            r = Math.round(r * (1 - stormFactor) + 235 * stormFactor);
            g = Math.round(g * (1 - stormFactor) + 102 * stormFactor);
            b = Math.round(b * (1 - stormFactor) + 46 * stormFactor);
          }
        } else if (isCyanIce) {
          // Deep cyan / aquamarine ice-giant bands
          r = Math.round(18 + belt * 64 + fine * 28);
          g = Math.round(98 + belt * 108 + fine * 34);
          b = Math.round(156 + belt * 84 + fine * 14);
        } else {
          // Golden-ivory Saturn bands
          r = Math.round(145 + belt * 92 + fine * 16);
          g = Math.round(118 + belt * 86 + fine * 18);
          b = Math.round(74 + belt * 72 + fine * 22);
        }
        hVal = 0.4 + belt * 0.35 + stormFactor * 0.22;
        roughVal = 0.54 + (1 - belt) * 0.24;
      } else if (archetype === 'volcanic') {
        const elev = fbm(nx + ny * 0.25, ny * 2.0 + nz * 0.4, seedNum, detailed ? 4 : 3);
        const crack = Math.abs(fbm(nx * 2.8, ny * 2.8 + nz * 1.4, seedNum + 303, 3) - 0.5);
        if (crack < 0.032) {
          // Glowing magma fissures
          r = 252;
          g = 115;
          b = 28;
          er = 255;
          eg = 128;
          eb = 32;
          hVal = 0.2;
          roughVal = 0.32;
        } else if (elev < 0.48) {
          r = 62;
          g = 36;
          b = 34;
          hVal = 0.36;
          roughVal = 0.88;
        } else if (elev < 0.72) {
          r = 166;
          g = 78;
          b = 42;
          hVal = 0.65;
          roughVal = 0.84;
        } else {
          r = 212;
          g = 124;
          b = 76;
          hVal = 0.9;
          roughVal = 0.72;
        }
      } else {
        // Terrestrial Earth-like world: deep sapphire oceans, emerald/ochre continents, city lights
        const elev = fbm(nx + nz * 0.48, ny + Math.sin(angle) * 0.35, seedNum, detailed ? 4 : 3);
        const cityNoise = noise2D(nx * 6.8, ny * 6.8 + nz * 4.2, seedNum + 555);
        if (lat > 0.85 - elev * 0.08) {
          r = 224;
          g = 240;
          b = 252;
          hVal = 0.76;
          roughVal = 0.36;
        } else if (elev < 0.48) {
          const depth = elev / 0.48;
          r = Math.round(8 + depth * 14);
          g = Math.round(38 + depth * 46);
          b = Math.round(98 + depth * 72);
          hVal = 0.22;
          roughVal = 0.16; // Specular liquid oceans!
        } else if (elev < 0.61) {
          r = 34;
          g = 118;
          b = 76;
          hVal = 0.48 + (elev - 0.48) * 1.6;
          roughVal = 0.82;
          if (cityNoise > 0.7) {
            er = 253;
            eg = 214;
            eb = 98;
          }
        } else if (elev < 0.75) {
          r = 114;
          g = 142;
          b = 84;
          hVal = 0.72 + (elev - 0.61) * 1.2;
          roughVal = 0.88;
          if (cityNoise > 0.66) {
            er = 56;
            eg = 224;
            eb = 248;
          }
        } else {
          r = 204;
          g = 222;
          b = 228;
          hVal = 0.94;
          roughVal = 0.64;
        }
      }

      heights[cellIdx] = hVal;
      const rByte = Math.round(roughVal * 255);
      roughBytes[idx] = rByte;
      roughBytes[idx + 1] = rByte;
      roughBytes[idx + 2] = rByte;
      roughBytes[idx + 3] = 255;

      aImg.data[idx] = Math.max(0, Math.min(255, r));
      aImg.data[idx + 1] = Math.max(0, Math.min(255, g));
      aImg.data[idx + 2] = Math.max(0, Math.min(255, b));
      aImg.data[idx + 3] = 255;

      eImg.data[idx] = er;
      eImg.data[idx + 1] = eg;
      eImg.data[idx + 2] = eb;
      eImg.data[idx + 3] = 255;
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  eCtx.putImageData(eImg, 0, 0);

  const albedoMap = new THREE.CanvasTexture(albedoCanvas);
  albedoMap.colorSpace = THREE.SRGBColorSpace;
  albedoMap.wrapS = THREE.RepeatWrapping;

  const emissiveMap = new THREE.CanvasTexture(emissiveCanvas);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  emissiveMap.wrapS = THREE.RepeatWrapping;

  const normalBytes = new Uint8Array(width * height * 4);
  const sampleH = (x: number, y: number) => {
    const sx = ((x % width) + width) % width;
    const sy = Math.max(0, Math.min(height - 1, y));
    return heights[sy * width + sx];
  };
  const strength = detailed ? 3.2 : 2.2;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const tl = sampleH(x - 1, y - 1);
      const t = sampleH(x, y - 1);
      const tr = sampleH(x + 1, y - 1);
      const l = sampleH(x - 1, y);
      const r = sampleH(x + 1, y);
      const bl = sampleH(x - 1, y + 1);
      const b = sampleH(x, y + 1);
      const br = sampleH(x + 1, y + 1);
      const dX = tr + 2 * r + br - (tl + 2 * l + bl);
      const dY = bl + 2 * b + br - (tl + 2 * t + tr);
      let nx = -dX * strength;
      let ny = -dY * strength;
      let nz = 1;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len;
      ny /= len;
      nz /= len;
      const idx = (y * width + x) * 4;
      normalBytes[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      normalBytes[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      normalBytes[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      normalBytes[idx + 3] = 255;
    }
  }
  const normalMap = new THREE.DataTexture(normalBytes, width, height, THREE.RGBAFormat);
  normalMap.colorSpace = THREE.NoColorSpace;
  normalMap.wrapS = THREE.RepeatWrapping;
  normalMap.needsUpdate = true;

  const roughnessMap = new THREE.DataTexture(roughBytes, width, height, THREE.RGBAFormat);
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.needsUpdate = true;

  let cloudMap: THREE.CanvasTexture | null = null;
  if (detailed && archetype === 'terrestrial') {
    const cloudCanvas = document.createElement('canvas');
    cloudCanvas.width = 256;
    cloudCanvas.height = 128;
    const cCtx = cloudCanvas.getContext('2d')!;
    const cImg = cCtx.createImageData(256, 128);
    for (let y = 0; y < 128; y++) {
      for (let x = 0; x < 256; x++) {
        const ang = (x / 256) * Math.PI * 2;
        const n = fbm(
          Math.cos(ang) * 2.4 + 5,
          (y / 128) * 3.8 + Math.sin(ang) * 1.6,
          seedNum + 999,
          3
        );
        const alpha = n > 0.52 ? Math.min(230, Math.round((n - 0.52) * 530)) : 0;
        const i = (y * 256 + x) * 4;
        cImg.data[i] = 236;
        cImg.data[i + 1] = 246;
        cImg.data[i + 2] = 255;
        cImg.data[i + 3] = alpha;
      }
    }
    cCtx.putImageData(cImg, 0, 0);
    cloudMap = new THREE.CanvasTexture(cloudCanvas);
    cloudMap.colorSpace = THREE.SRGBColorSpace;
    cloudMap.wrapS = THREE.RepeatWrapping;
  }

  return {
    albedoMap,
    normalMap,
    roughnessMap,
    emissiveMap,
    cloudMap,
    atmoColor,
  };
}

function createRingTexture(accentHex: THREE.Color, warmGold: boolean): {
  map: THREE.CanvasTexture;
  normalMap: THREE.DataTexture;
} {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const half = size / 2;
  const heights = new Float32Array(size * size);

  ctx.clearRect(0, 0, size, size);
  const rBase = warmGold ? 245 : Math.round(accentHex.r * 255);
  const gBase = warmGold ? 205 : Math.round(accentHex.g * 255);
  const bBase = warmGold ? 132 : Math.round(accentHex.b * 255);

  for (let r = 54; r < half - 4; r += 2) {
    const t = (r - 54) / (half - 58);
    const band = Math.sin(t * 32) * 0.5 + 0.5;
    if ((t > 0.42 && t < 0.49) || (t > 0.74 && t < 0.78)) continue; // Multi-gap Cassini divisions
    const alpha = (0.22 + band * 0.54) * (1 - Math.abs(t - 0.5) * 0.72);
    ctx.strokeStyle =
      r % 6 === 0
        ? `rgba(${rBase}, ${gBase}, ${bBase}, ${alpha.toFixed(2)})`
        : `rgba(226, 232, 240, ${(alpha * 0.9).toFixed(2)})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(half, half, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dist = Math.hypot(x - half, y - half);
      const t = (dist - 54) / (half - 58);
      if (t >= 0 && t <= 1 && !(t > 0.42 && t < 0.49)) {
        heights[y * size + x] = 0.5 + 0.42 * Math.sin(t * 32);
      }
    }
  }

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const normalMap = heightfieldToNormalTexture(heights, size, 1.5, 1);
  return { map, normalMap };
}

function createAtmosphereShaderMaterial(color: THREE.Color, intensity = 1.35): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: color },
      uIntensity: { value: intensity },
      uSunDir: { value: new THREE.Vector3(0.6, 0.7, 0.4).normalize() },
    },
    vertexShader: `
      varying vec3 vNormal;
      varying vec3 vWorldNormal;
      varying vec3 vViewPos;
      void main() {
        vNormal = normalize(normalMatrix * normal);
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mvPosition.xyz;
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uIntensity;
      uniform vec3 uSunDir;
      varying vec3 vNormal;
      varying vec3 vWorldNormal;
      varying vec3 vViewPos;
      void main() {
        vec3 viewDir = normalize(vViewPos);
        float rim = clamp(0.68 - dot(-vNormal, viewDir), 0.0, 1.0);
        float sunWrap = clamp(dot(vWorldNormal, uSunDir) * 0.5 + 0.65, 0.25, 1.2);
        float glow = pow(rim, 2.6) * uIntensity * sunWrap;
        gl_FragColor = vec4(uColor, glow);
      }
    `,
    side: THREE.BackSide,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
  });
}

export interface MoonPivotHandle {
  pivot: THREE.Group;
  speed: number;
}

export function createPlanet3D(options: PlanetBuildOptions): THREE.Group {
  const {
    seed,
    economy,
    factionColor,
    size,
    detailed = false,
    discovered = true,
    archetypeOverride,
  } = options;

  const root = new THREE.Group();
  const seedNum = hashStr(seed);
  const fColor = new THREE.Color(discovered ? factionColor : '#475569');
  const archetype = archetypeOverride ?? selectArchetype(economy, seedNum);
  const disposables: THREE.Texture[] = [];

  const { albedoMap, normalMap, roughnessMap, emissiveMap, cloudMap, atmoColor } =
    createPlanetTextures(seedNum, archetype, fColor, detailed);
  disposables.push(albedoMap, normalMap, roughnessMap, emissiveMap);
  if (cloudMap) disposables.push(cloudMap);

  const segs = detailed ? 48 : 24;

  const planetMat = new THREE.MeshStandardMaterial({
    map: albedoMap,
    normalMap,
    normalScale: new THREE.Vector2(detailed ? 1.15 : 0.75, detailed ? 1.15 : 0.75),
    roughnessMap,
    roughness: 1.0,
    metalness: 0.14,
    emissive: new THREE.Color(0xffffff),
    emissiveMap,
    emissiveIntensity: discovered ? (detailed ? 1.45 : 0.9) : 0.15,
    envMapIntensity: 1.25,
  });
  const planetMesh = new THREE.Mesh(new THREE.SphereGeometry(size, segs, segs), planetMat);
  planetMesh.rotation.z = ((seedNum % 20) - 10) * 0.025;
  root.add(planetMesh);
  root.userData.planetMesh = planetMesh;

  if (cloudMap) {
    const cloudMat = new THREE.MeshStandardMaterial({
      map: cloudMap,
      transparent: true,
      opacity: 0.84,
      depthWrite: false,
      roughness: 0.9,
    });
    const cloudMesh = new THREE.Mesh(new THREE.SphereGeometry(size * 1.028, segs, segs), cloudMat);
    root.add(cloudMesh);
    root.userData.cloudMesh = cloudMesh;
  }

  const atmoMat = createAtmosphereShaderMaterial(
    discovered ? atmoColor : new THREE.Color(0x64748b),
    detailed ? 1.4 : 0.98
  );
  const atmoMesh = new THREE.Mesh(new THREE.SphereGeometry(size * 1.16, segs, segs), atmoMat);
  root.add(atmoMesh);

  const hasRings = archetype === 'ice_saturn' || detailed || seedNum % 3 === 0;
  if (hasRings && discovered) {
    const ringTex = createRingTexture(fColor, archetype === 'gas_jupiter' || (archetype === 'ice_saturn' && seedNum % 2 === 1));
    disposables.push(ringTex.map, ringTex.normalMap);
    const ringMat = new THREE.MeshStandardMaterial({
      map: ringTex.map,
      normalMap: ringTex.normalMap,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: detailed ? 0.92 : 0.74,
      roughness: 0.55,
      metalness: 0.3,
      depthWrite: false,
    });
    const ringMesh = new THREE.Mesh(
      new THREE.RingGeometry(size * 1.35, size * 2.22, detailed ? 72 : 40),
      ringMat
    );
    ringMesh.rotation.x = Math.PI * 0.43;
    ringMesh.rotation.y = ((seedNum % 7) - 3) * 0.12;
    root.add(ringMesh);
  }

  const moonCount = detailed ? 2 : discovered && seedNum % 2 === 0 ? 1 : 0;
  const moonPivots: MoonPivotHandle[] = [];
  const regolith = getRegolithPBRSet(seedNum % 4);

  for (let m = 0; m < moonCount; m++) {
    const pivot = new THREE.Group();
    pivot.rotation.y = (seedNum % 6) + m * 2.4;
    pivot.rotation.z = m === 0 ? 0.14 : -0.18;

    const moonSize = size * (m === 0 ? 0.17 : 0.115);
    const moonDist = size * (m === 0 ? 1.72 : 2.38);
    const moonGeo = createCrateredRockGeometry(moonSize, seedNum + m * 13, detailed ? 3 : 2, 0.94);

    const moonMesh = new THREE.Mesh(
      moonGeo,
      new THREE.MeshStandardMaterial({
        map: regolith.map,
        normalMap: regolith.normalMap,
        roughnessMap: regolith.roughnessMap,
        roughness: 1.0,
        metalness: 0.15,
        color: m === 0 ? 0xcbd5e1 : 0x94a3b8,
        emissive: fColor,
        emissiveIntensity: 0.08,
      })
    );
    moonMesh.position.set(moonDist, 0, 0);
    pivot.add(moonMesh);

    root.add(pivot);
    moonPivots.push({
      pivot,
      speed: m === 0 ? 0.28 : -0.19,
    });
  }

  root.userData.moonPivots = moonPivots;
  root.userData.disposables = disposables;
  return root;
}
