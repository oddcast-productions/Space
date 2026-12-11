import * as THREE from 'three';

export interface PBRTextureBundle {
  map: THREE.CanvasTexture;
  normalMap: THREE.DataTexture;
  roughnessMap: THREE.DataTexture;
  metalnessMap: THREE.DataTexture;
  emissiveMap?: THREE.CanvasTexture;
}

const pbrCache = new Map<string, PBRTextureBundle>();

/**
 * Converts a scalar heightfield [0..1] of dimensions (size x size)
 * into a seamless tangent-space normal map via Sobel gradient.
 */
export function heightfieldToNormalTexture(
  heights: Float32Array,
  size: number,
  strength = 2.8,
  repeat = 1
): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  const sample = (x: number, y: number) => {
    const sx = ((x % size) + size) % size;
    const sy = ((y % size) + size) % size;
    return heights[sy * size + sx];
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dX = tr + 2 * r + br - (tl + 2 * l + bl);
      const dY = bl + 2 * b + br - (tl + 2 * t + tr);

      let nx = -dX * strength;
      let ny = -dY * strength;
      let nz = 1.0;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len;
      ny /= len;
      nz /= len;

      const idx = (y * size + x) * 4;
      data[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.needsUpdate = true;
  return tex;
}

function makeScalarDataTexture(
  values: Float32Array,
  size: number,
  repeat = 1
): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const v = Math.max(0, Math.min(255, Math.round(values[i] * 255)));
    const idx = i * 4;
    data[idx] = v;
    data[idx + 1] = v;
    data[idx + 2] = v;
    data[idx + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.needsUpdate = true;
  return tex;
}

function hash2D(x: number, y: number, seed: number): number {
  let n = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

/**
 * Generates paired multi-channel PBR maps for spacecraft armor plating:
 * - Albedo (SRGB): paneled alloy plates, brushed streaks, beveled seams, rivets
 * - NormalMap (Linear): Sobel-derived normal relief
 * - RoughnessMap (Linear): >=0.45 dynamic range between brushed trim, matte plates, and seam wear
 * - MetalnessMap (Linear): bare titanium bevels vs painted composite armor
 * - EmissiveMap (SRGB): recessed micro-conduit accent strip
 */
export function getHullPlatePBRSet(
  baseHex: string,
  trimHex: string,
  glowHex: string,
  anisotropy = 4
): PBRTextureBundle {
  const key = `hull_${baseHex}_${trimHex}_${glowHex}`;
  const cached = pbrCache.get(key);
  if (cached) return cached;

  const size = 256;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d')!;

  const emissiveCanvas = document.createElement('canvas');
  emissiveCanvas.width = size;
  emissiveCanvas.height = size;
  const ectx = emissiveCanvas.getContext('2d')!;
  ectx.fillStyle = '#000000';
  ectx.fillRect(0, 0, size, size);

  const heights = new Float32Array(size * size);
  const rough = new Float32Array(size * size);
  const metal = new Float32Array(size * size);

  heights.fill(0.55);
  rough.fill(0.46);
  metal.fill(0.74);

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);

  // Staggered modular aerospace plates
  const plates: [number, number, number, number][] = [
    [6, 6, 114, 74],
    [126, 6, 124, 74],
    [6, 86, 76, 78],
    [88, 86, 80, 78],
    [174, 86, 76, 78],
    [6, 170, 118, 80],
    [130, 170, 120, 80],
  ];

  plates.forEach(([px, py, pw, ph], idx) => {
    const isTrim = idx % 2 === 1;
    ctx.fillStyle = isTrim ? trimHex : baseHex;
    ctx.fillRect(px, py, pw, ph);

    // Subtle brushed metal highlight gradient across plate
    const grad = ctx.createLinearGradient(px, py, px + pw, py + ph);
    grad.addColorStop(0, 'rgba(255,255,255,0.06)');
    grad.addColorStop(0.5, 'rgba(255,255,255,0.0)');
    grad.addColorStop(1, 'rgba(0,0,0,0.14)');
    ctx.fillStyle = grad;
    ctx.fillRect(px, py, pw, ph);

    // Recessed panel groove border
    ctx.strokeStyle = '#050811';
    ctx.lineWidth = 3;
    ctx.strokeRect(px, py, pw, ph);

    // Inner chamfer highlight
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.14)';
    ctx.lineWidth = 1;
    ctx.strokeRect(px + 2.5, py + 2.5, pw - 5, ph - 5);

    const plateH = isTrim ? 0.68 : 0.56;
    const plateR = isTrim ? 0.28 : 0.48;
    const plateM = isTrim ? 0.9 : 0.68;

    for (let y = py; y < py + ph; y++) {
      for (let x = px; x < px + pw; x++) {
        const edgeDist = Math.min(x - px, px + pw - 1 - x, y - py, py + ph - 1 - y);
        const i = y * size + x;
        const streak = (hash2D(Math.floor(x / 4), y, 17) - 0.5) * 0.06;
        if (edgeDist <= 1) {
          heights[i] = 0.14;
          rough[i] = 0.78;
          metal[i] = 0.35;
        } else if (edgeDist <= 3) {
          heights[i] = plateH - 0.12;
          rough[i] = 0.24; // Exposed chamfered edge catches light
          metal[i] = 0.92;
        } else {
          heights[i] = plateH + streak * 0.4;
          rough[i] = Math.max(0.18, Math.min(0.88, plateR + streak));
          metal[i] = plateM;
        }
      }
    }

    // Corner rivets
    const rivets: [number, number][] = [
      [px + 7, py + 7],
      [px + pw - 8, py + 7],
      [px + 7, py + ph - 8],
      [px + pw - 8, py + ph - 8],
    ];
    rivets.forEach(([rx, ry]) => {
      ctx.fillStyle = 'rgba(226, 232, 240, 0.28)';
      ctx.fillRect(rx - 1, ry - 1, 3, 3);
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const rIdx = (ry + dy) * size + (rx + dx);
          if (rIdx >= 0 && rIdx < heights.length) {
            heights[rIdx] = 0.88;
            rough[rIdx] = 0.22;
            metal[rIdx] = 0.95;
          }
        }
      }
    });
  });

  // Recessed micro-conduit emissive seam + hazard ticks
  ectx.fillStyle = glowHex;
  ectx.fillRect(10, 123, size - 20, 4);
  ctx.fillStyle = glowHex;
  ctx.globalAlpha = 0.75;
  ctx.fillRect(10, 123, size - 20, 4);
  ctx.globalAlpha = 0.32;
  for (let x = 14; x < size - 20; x += 18) {
    ctx.fillRect(x, 178, 9, 4);
  }
  ctx.globalAlpha = 1;

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = anisotropy;

  const emissiveMap = new THREE.CanvasTexture(emissiveCanvas);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  emissiveMap.wrapS = THREE.RepeatWrapping;
  emissiveMap.wrapT = THREE.RepeatWrapping;
  emissiveMap.anisotropy = anisotropy;

  const normalMap = heightfieldToNormalTexture(heights, size, 3.2, 1);
  normalMap.anisotropy = anisotropy;
  const roughnessMap = makeScalarDataTexture(rough, size, 1);
  roughnessMap.anisotropy = anisotropy;
  const metalnessMap = makeScalarDataTexture(metal, size, 1);
  metalnessMap.anisotropy = anisotropy;

  const bundle: PBRTextureBundle = {
    map,
    normalMap,
    roughnessMap,
    metalnessMap,
    emissiveMap,
  };
  pbrCache.set(key, bundle);
  return bundle;
}

/**
 * Generates paired multi-channel PBR maps for boarding deck plates & grating.
 */
export function getDeckGratingPBRSet(accentHex: string, anisotropy = 4): PBRTextureBundle {
  const key = `deck_${accentHex}`;
  const cached = pbrCache.get(key);
  if (cached) return cached;

  const size = 256;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d')!;

  const heights = new Float32Array(size * size);
  const rough = new Float32Array(size * size);
  const metal = new Float32Array(size * size);

  ctx.fillStyle = '#0e172a';
  ctx.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const border = x < 10 || x >= size - 10 || y < 10 || y >= size - 10;
      const innerGrid = x > 44 && x < size - 44 && y > 44 && y < size - 44;
      const slot = innerGrid && ((x % 16 < 6 && y % 16 < 12));

      if (border) {
        heights[i] = 0.72;
        rough[i] = 0.3;
        metal[i] = 0.88;
      } else if (slot) {
        heights[i] = 0.12;
        rough[i] = 0.85;
        metal[i] = 0.25;
        ctx.fillStyle = '#050811';
        ctx.fillRect(x, y, 1, 1);
      } else {
        const tread = ((x + y) % 12 < 3) ? 0.1 : 0;
        heights[i] = 0.55 + tread;
        rough[i] = tread > 0 ? 0.28 : 0.52;
        metal[i] = 0.72;
      }
    }
  }

  ctx.strokeStyle = 'rgba(148, 163, 184, 0.26)';
  ctx.lineWidth = 3;
  ctx.strokeRect(5, 5, size - 10, size - 10);

  ctx.strokeStyle = accentHex;
  ctx.globalAlpha = 0.32;
  ctx.lineWidth = 2;
  ctx.strokeRect(20, 20, size - 40, size - 40);
  ctx.globalAlpha = 1;

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = anisotropy;

  const normalMap = heightfieldToNormalTexture(heights, size, 3.0, 1);
  normalMap.anisotropy = anisotropy;
  const roughnessMap = makeScalarDataTexture(rough, size, 1);
  roughnessMap.anisotropy = anisotropy;
  const metalnessMap = makeScalarDataTexture(metal, size, 1);
  metalnessMap.anisotropy = anisotropy;

  const bundle: PBRTextureBundle = { map, normalMap, roughnessMap, metalnessMap };
  pbrCache.set(key, bundle);
  return bundle;
}

/**
 * Generates paired multi-channel PBR maps for mineral-veined asteroids and moons.
 */
export function getRegolithPBRSet(seed = 1, anisotropy = 4): PBRTextureBundle {
  const key = `regolith_${seed % 4}`;
  const cached = pbrCache.get(key);
  if (cached) return cached;

  const size = 256;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);

  const heights = new Float32Array(size * size);
  const rough = new Float32Array(size * size);
  const metal = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const angX = (x / size) * Math.PI * 2;
      const angY = (y / size) * Math.PI * 2;
      const h1 = Math.sin(angX * 3 + seed) * Math.cos(angY * 3 - seed) * 0.5 + 0.5;
      const h2 = Math.sin(angX * 9 + angY * 7) * 0.25 + 0.25;
      const grain = hash2D(x, y, seed + 41) * 0.18;
      const h = Math.max(0, Math.min(1, h1 * 0.55 + h2 * 0.3 + grain));

      const i = y * size + x;
      heights[i] = h;
      // Dusty craters rough (~0.92), exposed silicate ridges semi-gloss (~0.56)
      rough[i] = 0.94 - h * 0.36;
      metal[i] = h > 0.72 ? 0.45 : 0.14;

      const shade = Math.round(34 + h * 58);
      const px = i * 4;
      img.data[px] = shade + (h > 0.76 ? 18 : 0);
      img.data[px + 1] = shade + 2;
      img.data[px + 2] = shade + 10;
      img.data[px + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = anisotropy;

  const normalMap = heightfieldToNormalTexture(heights, size, 3.6, 1);
  normalMap.anisotropy = anisotropy;
  const roughnessMap = makeScalarDataTexture(rough, size, 1);
  roughnessMap.anisotropy = anisotropy;
  const metalnessMap = makeScalarDataTexture(metal, size, 1);
  metalnessMap.anisotropy = anisotropy;

  const bundle: PBRTextureBundle = { map, normalMap, roughnessMap, metalnessMap };
  pbrCache.set(key, bundle);
  return bundle;
}

/**
 * High-realism Physical armor hull material with directional anisotropy and PBR maps.
 */
export function createHullArmorMaterial(
  baseHex: string,
  trimHex: string,
  glowHex: string,
  emissiveGlow = 0.22
): THREE.MeshPhysicalMaterial {
  const pbr = getHullPlatePBRSet(baseHex, trimHex, glowHex);
  return new THREE.MeshPhysicalMaterial({
    map: pbr.map,
    normalMap: pbr.normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: pbr.roughnessMap,
    roughness: 1.0,
    metalnessMap: pbr.metalnessMap,
    metalness: 1.0,
    emissive: new THREE.Color(glowHex),
    emissiveMap: pbr.emissiveMap,
    emissiveIntensity: emissiveGlow,
    anisotropy: 0.72,
    anisotropyRotation: 0.35,
    clearcoat: 0.18,
    clearcoatRoughness: 0.32,
    envMapIntensity: 1.35,
  });
}

/**
 * Generates weathered biomechanical gunmetal PBR maps modeled after the Void Leviathan artwork:
 * dark olive-iron plates, brushed rivets, hazard yellow-black chevrons, and dual emerald/magenta seams.
 */
export function getBiomechHullPBRSet(anisotropy = 4): PBRTextureBundle {
  const key = 'biomech_leviathan_v1';
  const cached = pbrCache.get(key);
  if (cached) return cached;

  const size = 256;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d')!;

  const emissiveCanvas = document.createElement('canvas');
  emissiveCanvas.width = size;
  emissiveCanvas.height = size;
  const ectx = emissiveCanvas.getContext('2d')!;
  ectx.fillStyle = '#000000';
  ectx.fillRect(0, 0, size, size);

  const heights = new Float32Array(size * size);
  const rough = new Float32Array(size * size);
  const metal = new Float32Array(size * size);

  heights.fill(0.5);
  rough.fill(0.54);
  metal.fill(0.76);

  ctx.fillStyle = '#1b2220';
  ctx.fillRect(0, 0, size, size);

  const plates: [number, number, number, number][] = [
    [6, 6, 116, 70],
    [128, 6, 122, 70],
    [6, 82, 78, 84],
    [90, 82, 76, 84],
    [172, 82, 78, 84],
    [6, 172, 118, 78],
    [130, 172, 120, 78],
  ];

  plates.forEach(([px, py, pw, ph], idx) => {
    const isTrim = idx % 2 === 1;
    ctx.fillStyle = isTrim ? '#39443f' : '#26302c';
    ctx.fillRect(px, py, pw, ph);

    const grad = ctx.createLinearGradient(px, py, px + pw, py + ph);
    grad.addColorStop(0, 'rgba(134, 239, 172, 0.05)');
    grad.addColorStop(0.5, 'rgba(0,0,0,0)');
    grad.addColorStop(1, 'rgba(12, 14, 16, 0.28)');
    ctx.fillStyle = grad;
    ctx.fillRect(px, py, pw, ph);

    ctx.strokeStyle = '#060809';
    ctx.lineWidth = 3;
    ctx.strokeRect(px, py, pw, ph);

    ctx.strokeStyle = 'rgba(203, 213, 225, 0.16)';
    ctx.lineWidth = 1;
    ctx.strokeRect(px + 2.5, py + 2.5, pw - 5, ph - 5);

    for (let y = py; y < py + ph; y++) {
      for (let x = px; x < px + pw; x++) {
        const edgeDist = Math.min(x - px, px + pw - 1 - x, y - py, py + ph - 1 - y);
        const i = y * size + x;
        const grain = (hash2D(Math.floor(x / 3), y, 31) - 0.5) * 0.08;
        if (edgeDist <= 1) {
          heights[i] = 0.12;
          rough[i] = 0.82;
          metal[i] = 0.35;
        } else if (edgeDist <= 3) {
          heights[i] = 0.72;
          rough[i] = 0.24;
          metal[i] = 0.94;
        } else {
          heights[i] = (isTrim ? 0.66 : 0.54) + grain * 0.5;
          rough[i] = Math.max(0.2, Math.min(0.88, (isTrim ? 0.32 : 0.52) + grain));
          metal[i] = isTrim ? 0.88 : 0.72;
        }
      }
    }

    // Rivets
    const rivets: [number, number][] = [
      [px + 7, py + 7],
      [px + pw - 8, py + 7],
      [px + 7, py + ph - 8],
      [px + pw - 8, py + ph - 8],
    ];
    rivets.forEach(([rx, ry]) => {
      ctx.fillStyle = 'rgba(226, 232, 240, 0.32)';
      ctx.fillRect(rx - 1, ry - 1, 3, 3);
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const rIdx = (ry + dy) * size + (rx + dx);
          if (rIdx >= 0 && rIdx < heights.length) {
            heights[rIdx] = 0.9;
            rough[rIdx] = 0.2;
            metal[rIdx] = 0.95;
          }
        }
      }
    });
  });

  // Industrial hazard warning chevron band (amber/black)
  ctx.save();
  ctx.beginPath();
  ctx.rect(92, 16, 68, 12);
  ctx.clip();
  ctx.fillStyle = '#eab308';
  ctx.fillRect(92, 16, 68, 12);
  ctx.fillStyle = '#111615';
  for (let hx = 80; hx < 176; hx += 14) {
    ctx.beginPath();
    ctx.moveTo(hx, 16);
    ctx.lineTo(hx + 7, 16);
    ctx.lineTo(hx + 1, 28);
    ctx.lineTo(hx - 6, 28);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Dual bio-cyber glowing seams (venom emerald + neon magenta)
  ectx.fillStyle = '#4ade80';
  ectx.fillRect(10, 121, size - 20, 3);
  ctx.fillStyle = '#4ade80';
  ctx.globalAlpha = 0.68;
  ctx.fillRect(10, 121, size - 20, 3);

  ectx.fillStyle = '#d946ef';
  ectx.fillRect(14, 198, size - 28, 3);
  ctx.fillStyle = '#d946ef';
  ctx.globalAlpha = 0.62;
  ctx.fillRect(14, 198, size - 28, 3);
  ctx.globalAlpha = 1;

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = anisotropy;

  const emissiveMap = new THREE.CanvasTexture(emissiveCanvas);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  emissiveMap.wrapS = THREE.RepeatWrapping;
  emissiveMap.wrapT = THREE.RepeatWrapping;
  emissiveMap.anisotropy = anisotropy;

  const normalMap = heightfieldToNormalTexture(heights, size, 3.3, 1);
  normalMap.anisotropy = anisotropy;
  const roughnessMap = makeScalarDataTexture(rough, size, 1);
  roughnessMap.anisotropy = anisotropy;
  const metalnessMap = makeScalarDataTexture(metal, size, 1);
  metalnessMap.anisotropy = anisotropy;

  const bundle: PBRTextureBundle = {
    map,
    normalMap,
    roughnessMap,
    metalnessMap,
    emissiveMap,
  };
  pbrCache.set(key, bundle);
  return bundle;
}

export function createBiomechHullMaterial(emissiveGlow = 0.45): THREE.MeshPhysicalMaterial {
  const pbr = getBiomechHullPBRSet();
  return new THREE.MeshPhysicalMaterial({
    map: pbr.map,
    normalMap: pbr.normalMap,
    normalScale: new THREE.Vector2(0.95, 0.95),
    roughnessMap: pbr.roughnessMap,
    roughness: 1.0,
    metalnessMap: pbr.metalnessMap,
    metalness: 1.0,
    emissive: new THREE.Color(0xffffff),
    emissiveMap: pbr.emissiveMap,
    emissiveIntensity: emissiveGlow,
    anisotropy: 0.78,
    anisotropyRotation: 0.32,
    clearcoat: 0.22,
    clearcoatRoughness: 0.28,
    envMapIntensity: 1.4,
  });
}

/**
 * Brushed bare titanium / gunmetal trim using MeshPhysicalMaterial anisotropy.
 */
export function createBrushedAlloyMaterial(
  colorHex: number,
  roughness = 0.28,
  metalness = 0.9
): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    color: colorHex,
    roughness,
    metalness,
    anisotropy: 0.85,
    anisotropyRotation: Math.PI * 0.25,
    clearcoat: 0.25,
    clearcoatRoughness: 0.22,
    envMapIntensity: 1.45,
  });
}

/**
 * Armored glass cockpit canopy with crisp physical clearcoat reflections.
 */
export function createClearcoatCanopyMaterial(glowColor: number): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    color: 0x061428,
    roughness: 0.06,
    metalness: 0.92,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    ior: 1.52,
    reflectivity: 0.95,
    emissive: glowColor,
    emissiveIntensity: 0.42,
    envMapIntensity: 1.75,
  });
}

/**
 * Calibrated emissive plasma / trim material intended to trigger selective bloom.
 */
export function createEmissivePlasmaMaterial(
  colorHex: number,
  intensity = 2.6,
  opacity = 1
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: colorHex,
    emissive: colorHex,
    emissiveIntensity: intensity,
    roughness: 0.18,
    metalness: 0.1,
    transparent: opacity < 1,
    opacity,
    toneMapped: intensity >= 2.2 ? false : true,
  });
}

/**
 * Volumetric nebula gas cloud shader with soft Fresnel edges and swirling FBM eddies.
 */
export function createVolumetricNebulaMaterial(
  colorHex = 0xa855f7,
  coreHex = 0x38bdf8
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uColorA: { value: new THREE.Color(colorHex) },
      uColorB: { value: new THREE.Color(coreHex) },
    },
    vertexShader: `
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      varying vec3 vLocalPos;
      void main() {
        vLocalPos = position;
        vNormalView = normalize(normalMatrix * normal);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mv.xyz;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uColorA;
      uniform vec3 uColorB;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      varying vec3 vLocalPos;

      float gyroid(vec3 p) {
        return dot(sin(p), cos(p.yzx));
      }

      void main() {
        vec3 viewDir = normalize(vViewPos);
        float ndotv = abs(dot(vNormalView, viewDir));
        float softCore = pow(ndotv, 1.45);
        vec3 samplePos = vLocalPos * 3.4 + vec3(uTime * 0.45, -uTime * 0.28, uTime * 0.35);
        float eddy = gyroid(samplePos) * 0.5 + 0.5;
        float fine = gyroid(samplePos * 2.3 - uTime * 0.5) * 0.5 + 0.5;
        float density = mix(0.22, 0.92, eddy * 0.68 + fine * 0.32) * softCore;
        vec3 col = mix(uColorA, uColorB, fine * 0.55);
        gl_FragColor = vec4(col * 1.45, density * 0.62);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}

/**
 * Generates woven carbon-fiber & hexagonal ballistic micro-armor PBR maps
 * matching dark cyberpunk exo-suits.
 */
export function getCarbonArmorPBRSet(
  baseHex = '#181e2c',
  accentHex = '#06b6d4',
  anisotropy = 4
): PBRTextureBundle {
  const key = `carbon_${baseHex}_${accentHex}`;
  const cached = pbrCache.get(key);
  if (cached) return cached;

  const size = 256;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d')!;

  const emissiveCanvas = document.createElement('canvas');
  emissiveCanvas.width = size;
  emissiveCanvas.height = size;
  const ectx = emissiveCanvas.getContext('2d')!;
  ectx.fillStyle = '#000000';
  ectx.fillRect(0, 0, size, size);

  const heights = new Float32Array(size * size);
  const rough = new Float32Array(size * size);
  const metal = new Float32Array(size * size);

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      // Diagonal carbon twill weave pattern
      const diag = ((x + y) >> 2) & 1;
      const cellX = x % 8;
      const cellY = y % 8;
      const weave = diag === 0 ? Math.sin((cellX / 8) * Math.PI) : Math.sin((cellY / 8) * Math.PI);
      const seam = x % 64 < 2 || y % 64 < 2;

      if (seam) {
        heights[i] = 0.12;
        rough[i] = 0.72;
        metal[i] = 0.32;
        ctx.fillStyle = '#070a12';
        ctx.fillRect(x, y, 1, 1);
      } else {
        heights[i] = 0.42 + weave * 0.34;
        rough[i] = 0.22 + (1 - weave) * 0.34;
        metal[i] = 0.65 + weave * 0.25;
        if (diag === 0 && cellX === 3) {
          ctx.fillStyle = 'rgba(255,255,255,0.04)';
          ctx.fillRect(x, y, 1, 1);
        }
      }
    }
  }

  // Fine neon micro-circuit seam line
  ectx.fillStyle = accentHex;
  ectx.fillRect(0, 126, size, 3);

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = anisotropy;

  const emissiveMap = new THREE.CanvasTexture(emissiveCanvas);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  emissiveMap.wrapS = THREE.RepeatWrapping;
  emissiveMap.wrapT = THREE.RepeatWrapping;

  const normalMap = heightfieldToNormalTexture(heights, size, 2.9, 1);
  normalMap.anisotropy = anisotropy;
  const roughnessMap = makeScalarDataTexture(rough, size, 1);
  roughnessMap.anisotropy = anisotropy;
  const metalnessMap = makeScalarDataTexture(metal, size, 1);
  metalnessMap.anisotropy = anisotropy;

  const bundle: PBRTextureBundle = {
    map,
    normalMap,
    roughnessMap,
    metalnessMap,
    emissiveMap,
  };
  pbrCache.set(key, bundle);
  return bundle;
}

export function createCarbonArmorMaterial(
  baseHex = '#181e2c',
  accentHex = '#06b6d4',
  emissiveGlow = 0.38
): THREE.MeshPhysicalMaterial {
  const pbr = getCarbonArmorPBRSet(baseHex, accentHex);
  return new THREE.MeshPhysicalMaterial({
    map: pbr.map,
    normalMap: pbr.normalMap,
    normalScale: new THREE.Vector2(1.05, 1.05),
    roughnessMap: pbr.roughnessMap,
    roughness: 1.0,
    metalnessMap: pbr.metalnessMap,
    metalness: 1.0,
    emissive: new THREE.Color(accentHex),
    emissiveMap: pbr.emissiveMap,
    emissiveIntensity: emissiveGlow,
    clearcoat: 0.42,
    clearcoatRoughness: 0.2,
    anisotropy: 0.68,
    envMapIntensity: 1.5,
  });
}

/**
 * Procedural GLSL Cosmic Nebula, Distant Spiral Galaxy & Multi-Scale Starfield Skybox Dome.
 */
export function createCosmicSkyboxMaterial(intensity = 1.0): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: intensity },
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uIntensity;
      varying vec3 vDir;

      float hash3(vec3 p) {
        p = fract(p * vec3(443.897, 441.423, 437.195));
        p += dot(p, p.yzx + 19.19);
        return fract((p.x + p.y) * p.z);
      }

      float noise3(vec3 p) {
        vec3 i = floor(p);
        vec3 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float n000 = hash3(i);
        float n100 = hash3(i + vec3(1.0, 0.0, 0.0));
        float n010 = hash3(i + vec3(0.0, 1.0, 0.0));
        float n110 = hash3(i + vec3(1.0, 1.0, 0.0));
        float n001 = hash3(i + vec3(0.0, 0.0, 1.0));
        float n101 = hash3(i + vec3(1.0, 0.0, 1.0));
        float n011 = hash3(i + vec3(0.0, 1.0, 1.0));
        float n111 = hash3(i + vec3(1.0, 1.0, 1.0));
        return mix(
          mix(mix(n000, n100, f.x), mix(n010, n110, f.x), f.y),
          mix(mix(n001, n101, f.x), mix(n011, n111, f.x), f.y),
          f.z
        );
      }

      float fbm3(vec3 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 4; i++) {
          v += a * noise3(p);
          p = p * 2.07 + vec3(1.7, -2.3, 1.1);
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 d = normalize(vDir);

        // Deep smoky obsidian-slate backdrop matching Void Leviathan art
        vec3 col = mix(vec3(0.012, 0.019, 0.022), vec3(0.026, 0.038, 0.044), d.y * 0.5 + 0.5);

        // Diagonal galactic mist ribbon across sky
        float band = exp(-pow((d.y * 0.85 - d.x * 0.45 + 0.08) * 2.5, 2.0));
        float n1 = fbm3(d * 3.1 + vec3(uTime * 0.01, 0.0, 0.0));
        float n2 = fbm3(d * 6.4 - vec3(0.0, uTime * 0.012, 0.0));
        float dust = smoothstep(0.34, 0.84, n1 * 0.65 + n2 * 0.35) * (0.24 + 0.88 * band);

        vec3 magNeb = vec3(0.72, 0.14, 0.84);
        vec3 emeraldNeb = vec3(0.14, 0.68, 0.44);
        vec3 amberNeb = vec3(0.88, 0.58, 0.16);

        col += mix(emeraldNeb, magNeb, smoothstep(0.36, 0.74, n2)) * dust * 0.44;
        col += amberNeb * pow(max(0.0, n1 * n2 * 1.45 - 0.22), 2.2) * (0.4 + band) * 0.58;

        // Distant tilted spiral galaxy in upper sky
        vec3 gAxis = normalize(vec3(0.56, 0.52, -0.64));
        float gCos = dot(d, gAxis);
        if (gCos > 0.88) {
          vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), gAxis));
          vec3 up = cross(gAxis, right);
          vec2 gp = vec2(dot(d, right), dot(d, up) * 2.1);
          float r = length(gp) * 3.2;
          float ang = atan(gp.y, gp.x);
          float spiral = sin(ang * 2.0 - r * 7.5) * 0.5 + 0.5;
          float core = exp(-r * r * 14.0);
          float disk = exp(-r * 2.6) * (0.35 + 0.65 * spiral);
          col += vec3(0.95, 0.85, 0.55) * core * 1.25;
          col += mix(vec3(0.74, 0.24, 0.88), vec3(0.28, 0.86, 0.56), spiral) * disk * 0.62;
        }

        // Sharp starfield layers
        vec3 sCell1 = floor(d * 185.0);
        float sVal1 = hash3(sCell1);
        if (sVal1 > 0.985) {
          float b = pow((sVal1 - 0.985) / 0.015, 2.0);
          vec3 tint = mix(vec3(0.65, 0.96, 0.78), vec3(0.96, 0.76, 0.98), hash3(sCell1 + 7.1));
          col += tint * b * 1.35;
        }

        gl_FragColor = vec4(col * uIntensity, 1.0);
      }
    `,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
}

/**
 * Animated boiling convection plasma shader for central system stars.
 */
export function createSolarStarMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
    },
    vertexShader: `
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      varying vec3 vPos;
      void main() {
        vPos = position;
        vNormalView = normalize(normalMatrix * normal);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mv.xyz;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      varying vec3 vPos;

      float cell(vec3 p) {
        return abs(sin(p.x) * cos(p.y) + sin(p.y * 1.3) * cos(p.z) + sin(p.z * 1.1) * cos(p.x));
      }

      void main() {
        vec3 p = normalize(vPos) * 5.5 + vec3(uTime * 0.25, -uTime * 0.18, uTime * 0.22);
        float g1 = cell(p) * 0.55 + cell(p * 2.4 - uTime * 0.35) * 0.35;
        float heat = clamp(g1 * 0.52, 0.0, 1.0);
        float fresnel = pow(1.0 - max(0.0, dot(vNormalView, normalize(vViewPos))), 2.0);
        vec3 deep = vec3(0.95, 0.32, 0.05);
        vec3 mid = vec3(1.15, 0.72, 0.12);
        vec3 hot = vec3(1.45, 1.32, 0.85);
        vec3 col = mix(deep, mid, smoothstep(0.15, 0.65, heat));
        col = mix(col, hot, smoothstep(0.6, 0.98, heat));
        col += vec3(1.2, 0.65, 0.15) * fresnel * 0.7;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
    toneMapped: false,
  });
}

export function createSolarCoronaMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(0xfbbf24) },
    },
    vertexShader: `
      varying vec3 vNormal;
      varying vec3 vViewPos;
      void main() {
        vNormal = normalize(normalMatrix * normal);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mv.xyz;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      varying vec3 vNormal;
      varying vec3 vViewPos;
      void main() {
        float rim = clamp(0.72 - dot(-vNormal, normalize(vViewPos)), 0.0, 1.0);
        float glow = pow(rim, 2.4) * 1.55;
        gl_FragColor = vec4(uColor * 1.4, glow);
      }
    `,
    side: THREE.BackSide,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  });
}
