import * as THREE from 'three';
import type { CrewRole, EconomyType, ShipModelVariant } from '../game/types';
import {
  EXTERNAL_GLB_URLS,
  getCrewAssetSpec,
  instantiateNormalizedGLB,
  shouldUseExternalCrewGLB,
} from './externalAssets';
import {
  createBiomechHullMaterial,
  createBrushedAlloyMaterial,
  createCarbonArmorMaterial,
  createClearcoatCanopyMaterial,
  createEmissivePlasmaMaterial,
  createHullArmorMaterial,
  getRegolithPBRSet,
} from './pbrMaterials';
import {
  createBeveledCanopyGeometry,
  createBeveledTacticalTileGeometry,
  createCrateredRockGeometry,
  createLatheEngineBellGeometry,
  createLatheStationSpireGeometry,
  createLoftedFuselageGeometry,
  createSculptedTurretCupolaGeometry,
  createSplineConduitGeometry,
  createSweptAerofoilGeometry,
  finalizeProceduralGeometry,
} from './proceduralGeometry';
import { disposeObject3D } from './webglUtils';

export type { ShipModelVariant };

export function getShipVariantForHullId(hullId: string): ShipModelVariant {
  switch (hullId) {
    case 'void_leviathan':
      return 'void_leviathan';
    case 'sovereign_cruiser':
      return 'sovereign_cruiser';
    case 'aegis_frigate':
      return 'aegis_frigate';
    case 'pirate_raider':
      return 'pirate_raider';
    case 'patrol_cutter':
      return 'patrol_cutter';
    case 'escort_drone':
      return 'escort_drone';
    case 'valkyrie_corvette':
    default:
      return 'valkyrie_corvette';
  }
}

export function getShipAccentForHullId(hullId: string): number {
  switch (hullId) {
    case 'void_leviathan':
      return 0x4ade80;
    case 'sovereign_cruiser':
      return 0xf59e0b;
    case 'aegis_frigate':
      return 0x38bdf8;
    case 'pirate_raider':
      return 0xd946ef;
    default:
      return 0x4ade80;
  }
}

export const ROLE_COLORS: Record<CrewRole, number> = {
  Captain: 0x06b6d4,
  Pilot: 0x38bdf8,
  Navigator: 0xf59e0b,
  Gunner: 0xf43f5e,
  Engineer: 0xfb923c,
  Quartermaster: 0xeab308,
  Spy: 0xa855f7,
  Medic: 0x10b981,
  Diplomat: 0xc084fc,
  Marine: 0xef4444,
};

function makeMat(
  color: number,
  roughness: number,
  metalness: number,
  emissive = 0x000000,
  emissiveIntensity = 0
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness,
    emissive,
    emissiveIntensity,
  });
}

function addLatheThrusterCluster(
  parent: THREE.Group,
  offsets: [number, number, number][],
  radius: number,
  length: number,
  plumeLength: number,
  thrusterMat: THREE.Material,
  housingMat: THREE.Material
): THREE.Mesh[] {
  const plumes: THREE.Mesh[] = [];
  const bellGeo = createLatheEngineBellGeometry(radius, length, 24);
  const coreRingGeo = new THREE.TorusGeometry(radius * 0.78, radius * 0.12, 8, 20);
  const plumePts: THREE.Vector2[] = [
    new THREE.Vector2(0.001, 0),
    new THREE.Vector2(radius * 0.74, 0),
    new THREE.Vector2(radius * 0.62, plumeLength * 0.28),
    new THREE.Vector2(radius * 0.34, plumeLength * 0.7),
    new THREE.Vector2(0.001, plumeLength),
  ];
  const plumeGeo = new THREE.LatheGeometry(plumePts, 16);
  // Orient exhaust plume along -Z (stem at z=0, tip toward -Z)
  plumeGeo.rotateX(-Math.PI / 2);

  offsets.forEach(([x, y, z]) => {
    const bell = new THREE.Mesh(bellGeo, housingMat);
    bell.position.set(x, y, z);
    bell.castShadow = true;
    bell.receiveShadow = true;
    parent.add(bell);

    const glowRing = new THREE.Mesh(coreRingGeo, thrusterMat);
    glowRing.position.set(x, y, z - length * 0.44);
    parent.add(glowRing);

    const plume = new THREE.Mesh(plumeGeo, thrusterMat);
    plume.position.set(x, y, z - length * 0.42);
    parent.add(plume);
    plumes.push(plume);
  });

  return plumes;
}

function createSculptedTurret(
  radius: number,
  barrels: number,
  barrelLen: number,
  trimMat: THREE.Material,
  armorMat: THREE.Material,
  neonMat: THREE.Material
): THREE.Group {
  const tGroup = new THREE.Group();
  const baseRing = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 1.05, radius * 1.25, radius * 0.38, 16),
    armorMat
  );
  baseRing.position.y = radius * 0.16;
  tGroup.add(baseRing);

  const cupola = new THREE.Mesh(
    createSculptedTurretCupolaGeometry(radius * 0.95, radius * 0.78),
    trimMat
  );
  cupola.position.y = radius * 0.32;
  cupola.castShadow = true;
  tGroup.add(cupola);

  const barrelOffsets = barrels === 2 ? [-radius * 0.32, radius * 0.32] : [0];
  barrelOffsets.forEach((bx) => {
    const sleeve = new THREE.Mesh(
      createLatheEngineBellGeometry(radius * 0.18, barrelLen * 0.32, 12),
      armorMat
    );
    sleeve.position.set(bx, radius * 0.56, radius * 0.85);
    tGroup.add(sleeve);

    const tube = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.1, radius * 0.12, barrelLen, 10),
      trimMat
    );
    tube.rotation.x = Math.PI / 2;
    tube.position.set(bx, radius * 0.56, radius * 0.75 + barrelLen * 0.48);
    tGroup.add(tube);

    const tip = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.11, radius * 0.11, barrelLen * 0.16, 10),
      neonMat
    );
    tip.rotation.x = Math.PI / 2;
    tip.position.set(bx, radius * 0.56, radius * 0.75 + barrelLen * 0.96);
    tGroup.add(tip);
  });

  return tGroup;
}

/**
 * High-realism Procedural Starship Model built from multi-station lofted hulls,
 * swept NACA aerofoil wings, LatheGeometry engine bells, and CatmullRom spline conduits.
 * Faces +Z (forward), centered at Y=0.
 */
export function createShipModel3D(
  variant: ShipModelVariant,
  accentHex = 0x06b6d4,
  isEnemy = false
): THREE.Group {
  const root = new THREE.Group();
  const modelBody = new THREE.Group();
  root.add(modelBody);

  const glowColor = isEnemy
    ? 0xf43f5e
    : variant === 'aegis_frigate'
      ? 0x38bdf8
      : variant === 'sovereign_cruiser'
        ? 0xf59e0b
        : accentHex;
  const glowHexStr = `#${new THREE.Color(glowColor).getHexString()}`;
  const baseHexStr = isEnemy
    ? '#2a1524'
    : variant === 'sovereign_cruiser'
      ? '#262f44'
      : '#1b2b46';
  const trimHexStr = isEnemy
    ? '#4a1b30'
    : variant === 'sovereign_cruiser'
      ? '#434f6b'
      : '#334a6d';

  const hullMat = createHullArmorMaterial(baseHexStr, trimHexStr, glowHexStr, 0.24);
  const armorMat = createBrushedAlloyMaterial(isEnemy ? 0x1a121d : 0x131d2f, 0.46, 0.78);
  const trimMat = createBrushedAlloyMaterial(isEnemy ? 0x62243c : 0x52698a, 0.24, 0.92);
  const canopyMat = createClearcoatCanopyMaterial(glowColor);
  const neonMat = createEmissivePlasmaMaterial(glowColor, 2.35);
  const thrusterMat = createEmissivePlasmaMaterial(glowColor, 2.85, 0.92);

  const plumes: THREE.Mesh[] = [];
  const holoRings: THREE.Mesh[] = [];
  const tentacles: THREE.Group[] = [];

  if (variant === 'void_leviathan') {
    const biomechMat = createBiomechHullMaterial(0.48);
    const carapaceMat = createBrushedAlloyMaterial(isEnemy ? 0x1e1620 : 0x202926, 0.38, 0.85);
    const steelRibMat = createBrushedAlloyMaterial(0x4c5853, 0.24, 0.92);
    const fangMat = createBrushedAlloyMaterial(0xc2cbc4, 0.18, 0.95);
    const emeraldGlow = createEmissivePlasmaMaterial(0x4ade80, 2.75);
    const magentaGlow = createEmissivePlasmaMaterial(0xd946ef, 2.75);
    const emeraldPlume = createEmissivePlasmaMaterial(0x4ade80, 2.95, 0.92);
    const magentaPlume = createEmissivePlasmaMaterial(0xd946ef, 2.95, 0.92);
    const hazardMat = makeMat(0xeab308, 0.44, 0.32, 0xca8a04, 0.22);

    // 1. Main Rear Armored Carapace & Biomech Belly Spine
    const rearCarapace = new THREE.Mesh(
      createLoftedFuselageGeometry(
        [
          { z: -1.92, rx: 0.72, ryTop: 0.48, ryBottom: 0.36, chinePinch: 0.3 },
          { z: -1.15, rx: 0.96, ryTop: 0.56, ryBottom: 0.42, chinePinch: 0.36 },
          { z: -0.25, rx: 0.72, ryTop: 0.44, ryBottom: 0.36, chinePinch: 0.32 },
          { z: 0.92, rx: 0.56, ryTop: 0.36, ryBottom: 0.3, chinePinch: 0.28 },
        ],
        24
      ),
      biomechMat
    );
    rearCarapace.castShadow = true;
    rearCarapace.receiveShadow = true;
    modelBody.add(rearCarapace);

    // Upper stepped dorsal hump (with glowing magenta exhaust vents)
    const dorsalHump = new THREE.Mesh(
      createLoftedFuselageGeometry(
        [
          { z: -1.45, rx: 0.44, ryTop: 0.32, ryBottom: 0.08, chinePinch: 0.34 },
          { z: -0.78, rx: 0.54, ryTop: 0.44, ryBottom: 0.08, chinePinch: 0.32 },
          { z: -0.15, rx: 0.34, ryTop: 0.24, ryBottom: 0.05, chinePinch: 0.24 },
        ],
        18
      ),
      carapaceMat
    );
    dorsalHump.position.y = 0.42;
    dorsalHump.castShadow = true;
    modelBody.add(dorsalHump);

    // Glowing Mid-Ship Exposed Ribbed Biomechanical Core (z = -0.15 to +0.98)
    const bioCore = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.34, 1.12, 16),
      emeraldGlow
    );
    bioCore.rotation.x = Math.PI / 2;
    bioCore.position.set(0, 0.08, 0.42);
    modelBody.add(bioCore);

    for (let r = 0; r < 6; r++) {
      const rz = -0.05 + r * 0.19;
      const ribArch = new THREE.Mesh(
        new THREE.TorusGeometry(0.46, 0.048, 8, 22, Math.PI * 1.42),
        steelRibMat
      );
      ribArch.rotation.z = -Math.PI * 0.21;
      ribArch.position.set(0, 0.06, rz);
      ribArch.castShadow = true;
      modelBody.add(ribArch);

      // Glowing inner pipe ribs alternating emerald & magenta
      const glowPipe = new THREE.Mesh(
        createSplineConduitGeometry(
          [
            [-0.42, -0.06, rz],
            [-0.36, 0.26, rz + 0.04],
            [0.36, 0.26, rz + 0.04],
            [0.42, -0.06, rz],
          ],
          0.022,
          16
        ),
        r % 2 === 0 ? emeraldGlow : magentaGlow
      );
      modelBody.add(glowPipe);
    }

    // 2. Armored Spider-Skull Head Cowl (z = +0.92 to +2.15)
    const skullCowl = new THREE.Mesh(
      createLoftedFuselageGeometry(
        [
          { z: 0.92, rx: 0.62, ryTop: 0.46, ryBottom: 0.22, chinePinch: 0.34 },
          { z: 1.45, rx: 0.68, ryTop: 0.48, ryBottom: 0.18, chinePinch: 0.36 },
          { z: 1.92, rx: 0.46, ryTop: 0.3, ryBottom: 0.1, chinePinch: 0.3 },
          { z: 2.18, rx: 0.22, ryTop: 0.12, ryBottom: 0.05, chinePinch: 0.2 },
        ],
        22
      ),
      biomechMat
    );
    skullCowl.position.y = 0.14;
    skullCowl.castShadow = true;
    modelBody.add(skullCowl);

    // Swept Armored Head Horns & Side Hazard Plates
    ([-1, 1] as const).forEach((side) => {
      const horn = new THREE.Mesh(
        createSweptAerofoilGeometry({
          span: 0.38,
          rootChord: 0.34,
          tipChord: 0.08,
          sweepZ: -0.42,
          dihedralY: 0.24,
          rootThickness: 0.08,
          tipThickness: 0.025,
          side,
          ribs: 4,
        }),
        steelRibMat
      );
      horn.position.set(side * 0.44, 0.46, 1.42);
      modelBody.add(horn);

      const cheekHaz = new THREE.Mesh(
        createBeveledTacticalTileGeometry(0.32, 0.045),
        hazardMat
      );
      cheekHaz.rotation.z = side * 0.35;
      cheekHaz.rotation.y = side * 0.22;
      cheekHaz.position.set(side * 0.54, 0.14, 1.15);
      modelBody.add(cheekHaz);
    });

    // 7 Faceted Glowing Spider-Eyes across Skull Brow (matches art layout)
    const eyeSpecs: { pos: [number, number, number]; scale: [number, number, number]; mat: THREE.Material }[] = [
      // Central large emerald diamond eye
      { pos: [0, 0.45, 1.72], scale: [0.16, 0.12, 0.14], mat: emeraldGlow },
      // Inner emerald brow eyes
      { pos: [-0.24, 0.4, 1.66], scale: [0.11, 0.085, 0.1], mat: emeraldGlow },
      { pos: [0.24, 0.4, 1.66], scale: [0.11, 0.085, 0.1], mat: emeraldGlow },
      // Outer magenta brow eyes
      { pos: [-0.42, 0.34, 1.56], scale: [0.095, 0.075, 0.09], mat: magentaGlow },
      { pos: [0.42, 0.34, 1.56], scale: [0.095, 0.075, 0.09], mat: magentaGlow },
      // Lower bright emerald cheek eyes
      { pos: [-0.18, 0.29, 1.88], scale: [0.1, 0.08, 0.1], mat: emeraldGlow },
      { pos: [0.18, 0.29, 1.88], scale: [0.1, 0.08, 0.1], mat: emeraldGlow },
    ];
    const eyeGeo = new THREE.OctahedronGeometry(1, 0);
    eyeSpecs.forEach(({ pos, scale, mat }) => {
      const eye = new THREE.Mesh(eyeGeo, mat);
      eye.position.set(pos[0], pos[1], pos[2]);
      eye.scale.set(scale[0], scale[1], scale[2]);
      eye.rotation.x = 0.25;
      modelBody.add(eye);
    });

    // 3. Toothed Metallic Jaws + Twin Recessed Maw Plasma Muzzles
    const lowerJaw = new THREE.Mesh(
      createLoftedFuselageGeometry(
        [
          { z: 1.25, rx: 0.42, ryTop: 0.1, ryBottom: 0.14, chinePinch: 0.35 },
          { z: 1.78, rx: 0.34, ryTop: 0.08, ryBottom: 0.12, chinePinch: 0.32 },
          { z: 2.05, rx: 0.18, ryTop: 0.05, ryBottom: 0.07, chinePinch: 0.2 },
        ],
        14
      ),
      carapaceMat
    );
    lowerJaw.position.set(0, -0.18, 0.02);
    lowerJaw.rotation.x = 0.18;
    modelBody.add(lowerJaw);

    const toothGeo = new THREE.ConeGeometry(0.036, 0.17, 4);
    for (let t = 0; t < 7; t++) {
      const angle = ((t - 3) / 3) * 0.85;
      const tx = Math.sin(angle) * 0.29;
      const tz = 1.98 - Math.abs(angle) * 0.16;

      // Upper fang pointing down/forward
      const uFang = new THREE.Mesh(toothGeo, fangMat);
      uFang.position.set(tx, 0.11, tz);
      uFang.rotation.x = Math.PI - 0.22;
      modelBody.add(uFang);

      // Lower fang pointing up/forward
      const lFang = new THREE.Mesh(toothGeo, fangMat);
      lFang.position.set(tx * 0.92, -0.09, tz - 0.04);
      lFang.rotation.x = 0.25;
      modelBody.add(lFang);
    }

    // Twin chin tusks
    [-0.14, 0.14].forEach((tx) => {
      const tusk = new THREE.Mesh(new THREE.ConeGeometry(0.042, 0.24, 5), fangMat);
      tusk.position.set(tx, -0.22, 1.96);
      tusk.rotation.x = Math.PI * 0.72;
      modelBody.add(tusk);
    });

    // Twin Recessed Maw Plasma Barrels
    [-0.14, 0.14].forEach((mx) => {
      const barrel = new THREE.Mesh(
        createLatheEngineBellGeometry(0.075, 0.56, 14),
        steelRibMat
      );
      barrel.position.set(mx, 0.05, 1.85);
      modelBody.add(barrel);

      const muzzleTip = new THREE.Mesh(
        new THREE.CylinderGeometry(0.055, 0.062, 0.14, 12),
        magentaGlow
      );
      muzzleTip.rotation.x = Math.PI / 2;
      muzzleTip.position.set(mx, 0.05, 2.18);
      modelBody.add(muzzleTip);
    });

    // 4. 10 Undulating Segmented Cyber-Tentacles with Collar Rings & Pincer Claws
    const tentacleSpecs: { pts: [number, number, number][]; rad: number; tipMat: THREE.Material }[] = [
      // Port upper & mid jaw tentacles
      { pts: [[-0.48, 0.08, 1.56], [-1.05, 0.2, 2.02], [-1.62, 0.12, 2.38], [-2.05, 0.26, 2.68]], rad: 0.058, tipMat: magentaGlow },
      { pts: [[-0.5, -0.06, 1.48], [-0.98, -0.18, 2.12], [-1.38, -0.28, 2.58], [-1.72, -0.12, 2.86]], rad: 0.052, tipMat: emeraldGlow },
      { pts: [[-0.36, -0.2, 1.54], [-0.62, -0.44, 2.05], [-0.88, -0.58, 2.48], [-1.08, -0.42, 2.75]], rad: 0.048, tipMat: magentaGlow },
      // Starboard upper & mid jaw tentacles
      { pts: [[0.48, 0.08, 1.56], [1.05, 0.2, 2.02], [1.62, 0.12, 2.38], [2.05, 0.26, 2.68]], rad: 0.058, tipMat: magentaGlow },
      { pts: [[0.5, -0.06, 1.48], [0.98, -0.18, 2.12], [1.38, -0.28, 2.58], [1.72, -0.12, 2.86]], rad: 0.052, tipMat: emeraldGlow },
      { pts: [[0.36, -0.2, 1.54], [0.62, -0.44, 2.05], [0.88, -0.58, 2.48], [1.08, -0.42, 2.75]], rad: 0.048, tipMat: emeraldGlow },
      // Mid-hull lateral sweeping tentacles (matching artwork side bays)
      { pts: [[-0.52, -0.14, 0.42], [-1.08, -0.32, 0.15], [-1.62, -0.48, -0.22], [-1.96, -0.34, -0.62]], rad: 0.052, tipMat: emeraldGlow },
      { pts: [[-0.48, -0.2, 0.05], [-0.95, -0.46, -0.32], [-1.42, -0.66, -0.78], [-1.68, -0.54, -1.16]], rad: 0.045, tipMat: magentaGlow },
      { pts: [[0.52, -0.14, 0.42], [1.08, -0.32, 0.15], [1.62, -0.48, -0.22], [1.96, -0.34, -0.62]], rad: 0.052, tipMat: emeraldGlow },
      { pts: [[0.48, -0.2, 0.05], [0.95, -0.46, -0.32], [1.42, -0.66, -0.78], [1.68, -0.54, -1.16]], rad: 0.045, tipMat: magentaGlow },
    ];

    const clawGeo = new THREE.ConeGeometry(0.032, 0.16, 4);
    const collarGeo = new THREE.TorusGeometry(0.068, 0.018, 6, 12);

    tentacleSpecs.forEach(({ pts, rad, tipMat }) => {
      const tGroup = new THREE.Group();
      const curve = new THREE.CatmullRomCurve3(
        pts.map(([x, y, z]) => new THREE.Vector3(x, y, z)),
        false,
        'catmullrom',
        0.45
      );
      const tube = new THREE.Mesh(
        finalizeProceduralGeometry(new THREE.TubeGeometry(curve, 24, rad, 8, false)),
        steelRibMat
      );
      tube.castShadow = true;
      tGroup.add(tube);

      // Segmented collar rings along tentacle curve
      [0.32, 0.62, 0.88].forEach((u) => {
        const p = curve.getPoint(u);
        const tangent = curve.getTangent(u);
        const ring = new THREE.Mesh(collarGeo, carapaceMat);
        ring.position.copy(p);
        ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), tangent);
        ring.scale.setScalar(rad / 0.052);
        tGroup.add(ring);
      });

      // Glowing pincer orb + twin claw prongs at tip
      const endPt = curve.getPoint(1);
      const endTan = curve.getTangent(1);
      const orb = new THREE.Mesh(new THREE.OctahedronGeometry(rad * 1.15, 0), tipMat);
      orb.position.copy(endPt);
      tGroup.add(orb);

      [-1, 1].forEach((cSide) => {
        const prong = new THREE.Mesh(clawGeo, fangMat);
        prong.position.copy(endPt).addScaledVector(endTan, 0.08);
        prong.position.y += cSide * 0.045;
        prong.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), endTan);
        prong.rotateZ(cSide * 0.35);
        tGroup.add(prong);
      });

      modelBody.add(tGroup);
      tentacles.push(tGroup);
    });

    // 5. 4 Swept Dorsal Razor Fins + Floating Rotating Emerald Holo-Rings
    const finSpecs = [
      { x: -0.34, y: 0.72, z: -0.68, span: 0.88, chord: 0.56, tiltZ: 0.24, hasRing: true },
      { x: 0.34, y: 0.72, z: -0.68, span: 0.88, chord: 0.56, tiltZ: -0.24, hasRing: true },
      { x: -0.26, y: 0.62, z: -1.38, span: 0.68, chord: 0.44, tiltZ: 0.28, hasRing: false },
      { x: 0.26, y: 0.62, z: -1.38, span: 0.68, chord: 0.44, tiltZ: -0.28, hasRing: false },
    ];
    finSpecs.forEach(({ x, y, z, span, chord, tiltZ, hasRing }) => {
      const fin = new THREE.Mesh(
        createSweptAerofoilGeometry({
          span,
          rootChord: chord,
          tipChord: 0.14,
          sweepZ: -0.45,
          dihedralY: 0,
          rootThickness: 0.09,
          tipThickness: 0.025,
          side: 1,
          ribs: 4,
        }),
        carapaceMat
      );
      fin.rotation.z = Math.PI / 2 + tiltZ;
      fin.position.set(x, y, z);
      fin.castShadow = true;
      modelBody.add(fin);

      // Glowing magenta slit along fin ridge
      const slit = new THREE.Mesh(
        createSplineConduitGeometry(
          [
            [x, y + 0.14, z - 0.06],
            [x - Math.sin(tiltZ) * span * 0.55, y + span * 0.58, z - 0.28],
          ],
          0.024,
          10
        ),
        magentaGlow
      );
      modelBody.add(slit);

      if (hasRing) {
        const holoRing = new THREE.Mesh(
          new THREE.TorusGeometry(0.24, 0.014, 8, 28),
          emeraldGlow
        );
        holoRing.rotation.x = Math.PI / 2 - 0.2;
        holoRing.position.set(x - Math.sin(tiltZ) * span * 0.85, y + span * 0.86, z - 0.42);
        modelBody.add(holoRing);
        holoRings.push(holoRing);
      }
    });

    // 6. Swept Armored Gunwings + Wingtip Winglets + Dual Railgun Barrels + Ventral Fin
    ([-1, 1] as const).forEach((side) => {
      const wing = new THREE.Mesh(
        createSweptAerofoilGeometry({
          span: 1.56,
          rootChord: 1.08,
          tipChord: 0.36,
          sweepZ: -0.52,
          dihedralY: -0.09,
          rootThickness: 0.14,
          tipThickness: 0.05,
          side,
          ribs: 6,
        }),
        biomechMat
      );
      wing.position.set(side * 0.72, 0.02, -0.78);
      wing.castShadow = true;
      wing.receiveShadow = true;
      modelBody.add(wing);

      // Shoulder intake sponson + hazard chevron & glowing intake grill
      const sponson = new THREE.Mesh(
        createLoftedFuselageGeometry(
          [
            { z: -1.78, rx: 0.26, ryTop: 0.22, ryBottom: 0.18, chinePinch: 0.34 },
            { z: -0.95, rx: 0.3, ryTop: 0.24, ryBottom: 0.2, chinePinch: 0.36 },
            { z: -0.35, rx: 0.2, ryTop: 0.18, ryBottom: 0.14, chinePinch: 0.3 },
          ],
          14
        ),
        carapaceMat
      );
      sponson.position.set(side * 0.96, 0.16, 0);
      sponson.castShadow = true;
      modelBody.add(sponson);

      const intakeGlow = new THREE.Mesh(
        createBeveledTacticalTileGeometry(0.28, 0.14),
        magentaGlow
      );
      intakeGlow.position.set(side * 0.96, 0.16, -0.36);
      modelBody.add(intakeGlow);

      // Wingtip vertical fin + dual barrels
      const winglet = new THREE.Mesh(
        createSweptAerofoilGeometry({
          span: 0.36,
          rootChord: 0.34,
          tipChord: 0.12,
          sweepZ: -0.18,
          dihedralY: 0,
          rootThickness: 0.045,
          tipThickness: 0.02,
          side: 1,
          ribs: 3,
        }),
        steelRibMat
      );
      winglet.rotation.z = Math.PI / 2;
      winglet.position.set(side * 2.24, -0.08, -1.28);
      modelBody.add(winglet);

      [-0.08, 0.08].forEach((bz) => {
        const gunBarrel = new THREE.Mesh(
          new THREE.CylinderGeometry(0.022, 0.026, 0.62, 8),
          steelRibMat
        );
        gunBarrel.rotation.x = Math.PI / 2;
        gunBarrel.position.set(side * 1.92 + bz * 0.5, -0.07, -0.82);
        modelBody.add(gunBarrel);
      });
    });

    // Ventral Fin
    const ventralFin = new THREE.Mesh(
      createSweptAerofoilGeometry({
        span: 0.56,
        rootChord: 0.72,
        tipChord: 0.2,
        sweepZ: -0.38,
        dihedralY: 0,
        rootThickness: 0.07,
        tipThickness: 0.025,
        side: 1,
        ribs: 4,
      }),
      carapaceMat
    );
    ventralFin.rotation.z = -Math.PI / 2;
    ventralFin.position.set(0, -0.44, -0.88);
    modelBody.add(ventralFin);

    // 7. Quad Rear Engine Bells Alternating Neon Magenta (Upper/Outer) & Venom Green (Lower)
    plumes.push(
      ...addLatheThrusterCluster(
        modelBody,
        [
          [-0.96, 0.16, -1.82],
          [0.96, 0.16, -1.82],
          [0, 0.22, -1.96],
        ],
        0.22,
        0.58,
        0.86,
        magentaPlume,
        carapaceMat
      ),
      ...addLatheThrusterCluster(
        modelBody,
        [
          [-0.64, -0.18, -1.86],
          [0.64, -0.18, -1.86],
        ],
        0.18,
        0.52,
        0.74,
        emeraldPlume,
        carapaceMat
      )
    );
    root.scale.setScalar(1.18);
  } else if (variant === 'sovereign_cruiser') {
    // 1. Multi-station Dreadnought Lofted Fuselage
    const fuselageGeo = createLoftedFuselageGeometry(
      [
        { z: -1.75, rx: 0.56, ryTop: 0.34, ryBottom: 0.24, chinePinch: 0.22 },
        { z: -1.15, rx: 0.96, ryTop: 0.44, ryBottom: 0.32, chinePinch: 0.32 },
        { z: -0.25, rx: 1.02, ryTop: 0.48, ryBottom: 0.36, chinePinch: 0.35 },
        { z: 0.65, rx: 0.78, ryTop: 0.4, ryBottom: 0.3, chinePinch: 0.32 },
        { z: 1.38, rx: 0.54, ryTop: 0.28, ryBottom: 0.22, chinePinch: 0.28 },
        { z: 1.92, rx: 0.22, ryTop: 0.14, ryBottom: 0.12, chinePinch: 0.15 },
      ],
      22
    );
    const hull = new THREE.Mesh(fuselageGeo, hullMat);
    hull.castShadow = true;
    hull.receiveShadow = true;
    modelBody.add(hull);

    // 2. Twin Armored Prow Mandibles (Lofted prongs + spline cooling conduits)
    [-0.4, 0.4].forEach((px) => {
      const prongGeo = createLoftedFuselageGeometry(
        [
          { z: 0.65, rx: 0.16, ryTop: 0.18, ryBottom: 0.15, chinePinch: 0.3 },
          { z: 1.45, rx: 0.13, ryTop: 0.16, ryBottom: 0.13, chinePinch: 0.32 },
          { z: 2.02, rx: 0.05, ryTop: 0.09, ryBottom: 0.08, chinePinch: 0.25 },
        ],
        12
      );
      const prong = new THREE.Mesh(prongGeo, trimMat);
      prong.position.set(px, 0.02, 0);
      prong.castShadow = true;
      modelBody.add(prong);

      const conduit = new THREE.Mesh(
        createSplineConduitGeometry(
          [
            [px * 0.9, 0.22, -0.4],
            [px * 1.05, 0.26, 0.55],
            [px, 0.16, 1.55],
          ],
          0.028
        ),
        neonMat
      );
      modelBody.add(conduit);
    });

    // 3. Tiered Citadel Superstructure + Clearcoat Command Bridge
    const dorsalDeck = new THREE.Mesh(
      createLoftedFuselageGeometry(
        [
          { z: -1.25, rx: 0.44, ryTop: 0.32, ryBottom: 0.06, chinePinch: 0.3 },
          { z: -0.55, rx: 0.52, ryTop: 0.44, ryBottom: 0.08, chinePinch: 0.28 },
          { z: 0.35, rx: 0.36, ryTop: 0.26, ryBottom: 0.06, chinePinch: 0.24 },
          { z: 0.85, rx: 0.16, ryTop: 0.12, ryBottom: 0.04, chinePinch: 0.15 },
        ],
        16
      ),
      armorMat
    );
    dorsalDeck.position.y = 0.36;
    dorsalDeck.castShadow = true;
    modelBody.add(dorsalDeck);

    const bridgeCanopy = new THREE.Mesh(createBeveledCanopyGeometry(0.46, 0.22, 0.62), canopyMat);
    bridgeCanopy.position.set(0, 0.72, -0.25);
    modelBody.add(bridgeCanopy);

    // Twin Comms Spires (Turned Lathe)
    [-0.18, 0.18].forEach((sx) => {
      const spire = new THREE.Mesh(createLatheStationSpireGeometry(0.11, 14), trimMat);
      spire.position.set(sx, 1.0, -0.62);
      modelBody.add(spire);
    });

    // 4. Swept NACA Aerofoil Wings + Broadside Sponsons
    ([-1, 1] as const).forEach((side) => {
      const wing = new THREE.Mesh(
        createSweptAerofoilGeometry({
          span: 1.48,
          rootChord: 1.18,
          tipChord: 0.46,
          sweepZ: -0.45,
          dihedralY: 0.08,
          rootThickness: 0.14,
          tipThickness: 0.05,
          side,
          ribs: 6,
        }),
        hullMat
      );
      wing.position.set(side * 0.72, 0.02, -0.48);
      wing.castShadow = true;
      wing.receiveShadow = true;
      modelBody.add(wing);

      const pod = new THREE.Mesh(
        createLoftedFuselageGeometry(
          [
            { z: -0.78, rx: 0.22, ryTop: 0.17, ryBottom: 0.14, chinePinch: 0.35 },
            { z: 0, rx: 0.26, ryTop: 0.2, ryBottom: 0.16, chinePinch: 0.35 },
            { z: 0.68, rx: 0.14, ryTop: 0.12, ryBottom: 0.1, chinePinch: 0.25 },
          ],
          14
        ),
        armorMat
      );
      pod.position.set(side * 1.18, 0.04, -0.35);
      pod.castShadow = true;
      modelBody.add(pod);

      const wingStrut = new THREE.Mesh(
        createSplineConduitGeometry(
          [
            [side * 0.85, 0.16, -0.15],
            [side * 1.35, 0.14, -0.45],
            [side * 1.98, 0.1, -0.75],
          ],
          0.026
        ),
        neonMat
      );
      modelBody.add(wingStrut);
    });

    // 5. Broadside + Dorsal Sculpted Turrets
    [
      [-0.64, 0.28, 0.52],
      [0.64, 0.28, 0.52],
      [0, 0.54, 0.35],
    ].forEach(([tx, ty, tz], idx) => {
      const turret = createSculptedTurret(0.16, 2, 0.44, trimMat, armorMat, neonMat);
      turret.position.set(tx, ty, tz);
      modelBody.add(turret);
      if (idx === 2) root.userData.turret = turret;
    });

    plumes.push(
      ...addLatheThrusterCluster(
        modelBody,
        [
          [-0.56, 0.04, -1.78],
          [0, 0.08, -1.84],
          [0.56, 0.04, -1.78],
        ],
        0.22,
        0.58,
        0.78,
        thrusterMat,
        armorMat
      )
    );
    root.scale.setScalar(1.16);
  } else if (variant === 'aegis_frigate') {
    // 1. Twin-Hull Armored Catamaran Frigate
    const coreHull = new THREE.Mesh(
      createLoftedFuselageGeometry(
        [
          { z: -1.45, rx: 0.46, ryTop: 0.28, ryBottom: 0.2, chinePinch: 0.28 },
          { z: -0.65, rx: 0.68, ryTop: 0.34, ryBottom: 0.26, chinePinch: 0.34 },
          { z: 0.45, rx: 0.54, ryTop: 0.3, ryBottom: 0.22, chinePinch: 0.32 },
          { z: 1.55, rx: 0.18, ryTop: 0.12, ryBottom: 0.1, chinePinch: 0.18 },
        ],
        20
      ),
      hullMat
    );
    coreHull.castShadow = true;
    coreHull.receiveShadow = true;
    modelBody.add(coreHull);

    // Twin Outrigger Catamaran Prows + Spline Plasma Rails
    [-0.46, 0.46].forEach((px) => {
      const outrigger = new THREE.Mesh(
        createLoftedFuselageGeometry(
          [
            { z: -0.35, rx: 0.16, ryTop: 0.16, ryBottom: 0.14, chinePinch: 0.3 },
            { z: 0.85, rx: 0.17, ryTop: 0.16, ryBottom: 0.14, chinePinch: 0.32 },
            { z: 1.72, rx: 0.05, ryTop: 0.08, ryBottom: 0.07, chinePinch: 0.2 },
          ],
          14
        ),
        trimMat
      );
      outrigger.position.set(px, 0.02, 0);
      outrigger.castShadow = true;
      modelBody.add(outrigger);

      const rail = new THREE.Mesh(
        createSplineConduitGeometry(
          [
            [px, 0.18, -0.2],
            [px, 0.18, 0.75],
            [px * 0.96, 0.11, 1.58],
          ],
          0.026
        ),
        neonMat
      );
      modelBody.add(rail);
    });

    // Raised Dorsal Spine + Clearcoat Command Canopy
    const bridge = new THREE.Mesh(createBeveledCanopyGeometry(0.38, 0.22, 0.72), canopyMat);
    bridge.position.set(0, 0.38, -0.1);
    modelBody.add(bridge);

    // Swept Missile Aerofoils + Pod Nacelles
    ([-1, 1] as const).forEach((side) => {
      const wing = new THREE.Mesh(
        createSweptAerofoilGeometry({
          span: 1.24,
          rootChord: 0.94,
          tipChord: 0.4,
          sweepZ: -0.38,
          dihedralY: 0.12,
          rootThickness: 0.11,
          tipThickness: 0.045,
          side,
          ribs: 5,
        }),
        hullMat
      );
      wing.position.set(side * 0.56, 0.02, -0.35);
      wing.castShadow = true;
      modelBody.add(wing);

      const pod = new THREE.Mesh(
        createLoftedFuselageGeometry(
          [
            { z: -0.45, rx: 0.15, ryTop: 0.14, ryBottom: 0.12, chinePinch: 0.3 },
            { z: 0.05, rx: 0.18, ryTop: 0.16, ryBottom: 0.14, chinePinch: 0.3 },
            { z: 0.45, rx: 0.08, ryTop: 0.09, ryBottom: 0.08, chinePinch: 0.2 },
          ],
          12
        ),
        armorMat
      );
      pod.position.set(side * 1.28, 0.12, -0.45);
      modelBody.add(pod);
    });

    const turret = createSculptedTurret(0.17, 2, 0.46, trimMat, armorMat, neonMat);
    turret.position.set(0, 0.34, 0.52);
    modelBody.add(turret);
    root.userData.turret = turret;

    plumes.push(
      ...addLatheThrusterCluster(
        modelBody,
        [
          [-0.44, 0.04, -1.48],
          [-0.16, 0.12, -1.5],
          [0.16, 0.12, -1.5],
          [0.44, 0.04, -1.48],
        ],
        0.13,
        0.48,
        0.58,
        thrusterMat,
        armorMat
      )
    );
    root.scale.setScalar(1.06);
  } else if (variant === 'pirate_raider') {
    // Aggressive Forward-Swept Corsair Hull
    const hull = new THREE.Mesh(
      createLoftedFuselageGeometry(
        [
          { z: -1.35, rx: 0.42, ryTop: 0.24, ryBottom: 0.18, chinePinch: 0.32 },
          { z: -0.45, rx: 0.68, ryTop: 0.3, ryBottom: 0.22, chinePinch: 0.4 },
          { z: 0.55, rx: 0.4, ryTop: 0.24, ryBottom: 0.16, chinePinch: 0.34 },
          { z: 1.62, rx: 0.1, ryTop: 0.08, ryBottom: 0.06, chinePinch: 0.2 },
        ],
        18
      ),
      hullMat
    );
    hull.castShadow = true;
    modelBody.add(hull);

    // Forward Corsair Boarding Mandibles
    [-0.32, 0.32].forEach((px) => {
      const mandible = new THREE.Mesh(
        createLoftedFuselageGeometry(
          [
            { z: 0.45, rx: 0.1, ryTop: 0.11, ryBottom: 0.09, chinePinch: 0.4 },
            { z: 1.25, rx: 0.08, ryTop: 0.09, ryBottom: 0.07, chinePinch: 0.4 },
            { z: 1.95, rx: 0.02, ryTop: 0.03, ryBottom: 0.03, chinePinch: 0.2 },
          ],
          10
        ),
        trimMat
      );
      mandible.position.set(px, 0.01, 0);
      modelBody.add(mandible);
    });

    // Forward-Swept Scythe Aerofoil Wings
    ([-1, 1] as const).forEach((side) => {
      const wing = new THREE.Mesh(
        createSweptAerofoilGeometry({
          span: 1.26,
          rootChord: 0.72,
          tipChord: 0.26,
          sweepZ: 0.58, // Forward-swept scythe!
          dihedralY: -0.14,
          rootThickness: 0.1,
          tipThickness: 0.04,
          side,
          ribs: 5,
        }),
        armorMat
      );
      wing.position.set(side * 0.52, 0.04, -0.2);
      wing.castShadow = true;
      modelBody.add(wing);

      const bladeEdge = new THREE.Mesh(
        createSplineConduitGeometry(
          [
            [side * 0.55, 0.06, 0.12],
            [side * 1.15, -0.02, 0.38],
            [side * 1.72, -0.1, 0.72],
          ],
          0.026
        ),
        neonMat
      );
      modelBody.add(bladeEdge);
    });

    const canopy = new THREE.Mesh(createBeveledCanopyGeometry(0.32, 0.2, 0.58), canopyMat);
    canopy.position.set(0, 0.28, 0.18);
    modelBody.add(canopy);

    // Swept Dorsal Stabilizer Fin
    const fin = new THREE.Mesh(
      createSweptAerofoilGeometry({
        span: 0.56,
        rootChord: 0.65,
        tipChord: 0.22,
        sweepZ: -0.35,
        dihedralY: 0,
        rootThickness: 0.06,
        tipThickness: 0.025,
        side: 1,
        ribs: 4,
      }),
      neonMat
    );
    fin.rotation.z = Math.PI / 2;
    fin.position.set(0, 0.24, -0.75);
    modelBody.add(fin);

    const turret = createSculptedTurret(0.14, 1, 0.45, trimMat, armorMat, neonMat);
    turret.position.set(0, 0.28, 0.55);
    modelBody.add(turret);
    root.userData.turret = turret;

    plumes.push(
      ...addLatheThrusterCluster(
        modelBody,
        [
          [-0.36, 0.04, -1.36],
          [0.36, 0.04, -1.36],
        ],
        0.16,
        0.5,
        0.64,
        thrusterMat,
        armorMat
      )
    );
  } else if (variant === 'escort_drone') {
    // Sleek Sculpted Autonomous Interceptor Drone
    const core = new THREE.Mesh(
      createLoftedFuselageGeometry(
        [
          { z: -0.68, rx: 0.26, ryTop: 0.16, ryBottom: 0.14, chinePinch: 0.35 },
          { z: 0.0, rx: 0.44, ryTop: 0.24, ryBottom: 0.2, chinePinch: 0.42 },
          { z: 0.65, rx: 0.14, ryTop: 0.12, ryBottom: 0.1, chinePinch: 0.25 },
        ],
        16
      ),
      hullMat
    );
    core.castShadow = true;
    modelBody.add(core);

    const sensorEye = new THREE.Mesh(
      createSculptedTurretCupolaGeometry(0.14, 0.14),
      neonMat
    );
    sensorEye.rotation.x = Math.PI / 2;
    sensorEye.position.set(0, 0.06, 0.54);
    modelBody.add(sensorEye);

    ([-1, 1] as const).forEach((side) => {
      const fin = new THREE.Mesh(
        createSweptAerofoilGeometry({
          span: 0.66,
          rootChord: 0.42,
          tipChord: 0.18,
          sweepZ: -0.22,
          dihedralY: 0.16,
          rootThickness: 0.07,
          tipThickness: 0.03,
          side,
          ribs: 4,
        }),
        trimMat
      );
      fin.position.set(side * 0.35, 0.02, -0.08);
      modelBody.add(fin);

      const barrel = new THREE.Mesh(
        new THREE.CylinderGeometry(0.028, 0.034, 0.68, 10),
        armorMat
      );
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(side * 0.72, 0.02, 0.16);
      modelBody.add(barrel);
    });

    plumes.push(
      ...addLatheThrusterCluster(
        modelBody,
        [[0, 0, -0.68]],
        0.15,
        0.38,
        0.52,
        thrusterMat,
        armorMat
      )
    );
    root.scale.setScalar(0.86);
  } else {
    // Valkyrie Corvette & Patrol Cutter (Sleek Aero-Chined Interceptor)
    const hull = new THREE.Mesh(
      createLoftedFuselageGeometry(
        [
          { z: -1.32, rx: 0.38, ryTop: 0.24, ryBottom: 0.18, chinePinch: 0.3 },
          { z: -0.52, rx: 0.58, ryTop: 0.29, ryBottom: 0.22, chinePinch: 0.38 },
          { z: 0.48, rx: 0.36, ryTop: 0.22, ryBottom: 0.17, chinePinch: 0.34 },
          { z: 1.32, rx: 0.18, ryTop: 0.13, ryBottom: 0.1, chinePinch: 0.25 },
          { z: 1.88, rx: 0.04, ryTop: 0.05, ryBottom: 0.04, chinePinch: 0.15 },
        ],
        20
      ),
      hullMat
    );
    hull.castShadow = true;
    hull.receiveShadow = true;
    modelBody.add(hull);

    // Clearcoat Armored Fighter Canopy
    const canopy = new THREE.Mesh(createBeveledCanopyGeometry(0.32, 0.21, 0.76), canopyMat);
    canopy.position.set(0, 0.25, 0.22);
    modelBody.add(canopy);

    // Dorsal Intake & Spine Conduits
    [-0.14, 0.14].forEach((cx) => {
      const conduit = new THREE.Mesh(
        createSplineConduitGeometry(
          [
            [cx, 0.22, -1.1],
            [cx * 1.15, 0.26, -0.35],
            [cx * 0.9, 0.18, 0.75],
          ],
          0.025
        ),
        trimMat
      );
      modelBody.add(conduit);
    });

    // Swept Gull Aerofoil Wings + Wingtip Railguns
    ([-1, 1] as const).forEach((side) => {
      const innerWing = new THREE.Mesh(
        createSweptAerofoilGeometry({
          span: 0.74,
          rootChord: 0.94,
          tipChord: 0.58,
          sweepZ: -0.25,
          dihedralY: -0.06,
          rootThickness: 0.11,
          tipThickness: 0.06,
          side,
          ribs: 4,
        }),
        hullMat
      );
      innerWing.position.set(side * 0.44, 0.02, -0.28);
      innerWing.castShadow = true;
      modelBody.add(innerWing);

      const outerWing = new THREE.Mesh(
        createSweptAerofoilGeometry({
          span: 0.64,
          rootChord: 0.56,
          tipChord: 0.24,
          sweepZ: -0.32,
          dihedralY: 0.18,
          rootThickness: 0.06,
          tipThickness: 0.03,
          side,
          ribs: 4,
        }),
        trimMat
      );
      outerWing.position.set(side * 1.16, -0.04, -0.52);
      outerWing.castShadow = true;
      modelBody.add(outerWing);

      const neonEdge = new THREE.Mesh(
        createSplineConduitGeometry(
          [
            [side * 0.48, 0.06, 0.08],
            [side * 1.16, 0.0, -0.24],
            [side * 1.76, 0.14, -0.62],
          ],
          0.02
        ),
        neonMat
      );
      modelBody.add(neonEdge);

      const railPod = new THREE.Mesh(
        createLatheEngineBellGeometry(0.065, 0.54, 14),
        armorMat
      );
      railPod.position.set(side * 1.14, 0.04, 0.02);
      modelBody.add(railPod);

      const muzzle = new THREE.Mesh(
        new THREE.CylinderGeometry(0.024, 0.026, 0.36, 10),
        neonMat
      );
      muzzle.rotation.x = Math.PI / 2;
      muzzle.position.set(side * 1.14, 0.04, 0.42);
      modelBody.add(muzzle);
    });

    const turret = createSculptedTurret(0.14, 2, 0.4, trimMat, armorMat, neonMat);
    turret.position.set(0, 0.27, -0.35);
    modelBody.add(turret);
    root.userData.turret = turret;

    plumes.push(
      ...addLatheThrusterCluster(
        modelBody,
        [
          [-0.32, 0.04, -1.34],
          [0.32, 0.04, -1.34],
        ],
        0.16,
        0.48,
        0.64,
        thrusterMat,
        armorMat
      )
    );
  }

  root.userData.plumes = plumes;
  root.userData.holoRings = holoRings;
  root.userData.tentacles = tentacles;
  root.userData.bodyGroup = modelBody;
  return root;
}

/**
 * High-Detail Cyberpunk Tactical Exo-Suit / Cyber-Samurai 3D Character Model
 * Built with carbon-weave PBR armor, sculpted helmet + V-visor, thoracic neon conduits,
 * and role-specific weapons. Pivot sits at bottom-center (Y=0).
 */
export function createCrewModel3D(
  role: CrewRole,
  isEnemy = false,
  scale = 1
): THREE.Group {
  const root = new THREE.Group();
  const accentColor = isEnemy ? 0xf43f5e : ROLE_COLORS[role] ?? 0x06b6d4;
  const accentHexStr = `#${new THREE.Color(accentColor).getHexString()}`;

  const carbonMat = createCarbonArmorMaterial(
    isEnemy ? '#1d1019' : '#141926',
    accentHexStr,
    0.45
  );
  const plateMat = createBrushedAlloyMaterial(isEnemy ? 0x3b1828 : 0x2f3b52, 0.24, 0.92);
  const darkTrimMat = createBrushedAlloyMaterial(0x0b101b, 0.38, 0.8);
  const visorMat = createEmissivePlasmaMaterial(accentColor, 2.8);
  const canopyDark = createClearcoatCanopyMaterial(accentColor);

  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  // 1. Armored Cyber-Boots, Tapered Greaves, Knee Guards & Muscular Thigh Plates
  const bootGeo = createLoftedFuselageGeometry(
    [
      { z: -0.11, rx: 0.072, ryTop: 0.068, ryBottom: 0.045, chinePinch: 0.28 },
      { z: 0.04, rx: 0.082, ryTop: 0.075, ryBottom: 0.05, chinePinch: 0.3 },
      { z: 0.16, rx: 0.052, ryTop: 0.042, ryBottom: 0.036, chinePinch: 0.22 },
    ],
    14
  );

  const thighGeo = createLoftedFuselageGeometry(
    [
      { z: -0.07, rx: 0.085, ryTop: 0.16, ryBottom: 0.14, chinePinch: 0.25 },
      { z: 0, rx: 0.095, ryTop: 0.18, ryBottom: 0.16, chinePinch: 0.3 },
      { z: 0.08, rx: 0.082, ryTop: 0.14, ryBottom: 0.12, chinePinch: 0.25 },
    ],
    14
  );

  [-0.135, 0.135].forEach((lx, idx) => {
    const side = idx === 0 ? -1 : 1;
    const boot = new THREE.Mesh(bootGeo, darkTrimMat);
    boot.position.set(lx, 0.05, 0.03);
    boot.castShadow = true;
    bodyPivot.add(boot);

    const shin = new THREE.Mesh(createLatheEngineBellGeometry(0.068, 0.3, 14), plateMat);
    shin.rotation.x = Math.PI / 2;
    shin.position.set(lx, 0.27, 0.01);
    shin.castShadow = true;
    bodyPivot.add(shin);

    const shinStrip = new THREE.Mesh(
      createSplineConduitGeometry(
        [
          [lx + side * 0.02, 0.12, 0.06],
          [lx + side * 0.03, 0.28, 0.075],
          [lx, 0.42, 0.085],
        ],
        0.012
      ),
      visorMat
    );
    bodyPivot.add(shinStrip);

    const kneePad = new THREE.Mesh(createBeveledCanopyGeometry(0.11, 0.09, 0.09), plateMat);
    kneePad.position.set(lx, 0.41, 0.075);
    bodyPivot.add(kneePad);

    const thigh = new THREE.Mesh(thighGeo, carbonMat);
    thigh.position.set(lx, 0.56, 0);
    thigh.castShadow = true;
    bodyPivot.add(thigh);

    const thighArmor = new THREE.Mesh(createBeveledCanopyGeometry(0.07, 0.2, 0.12), plateMat);
    thighArmor.position.set(lx + side * 0.05, 0.57, 0.01);
    bodyPivot.add(thighArmor);
  });

  // 2. Tactical Belt & Armored Pelvis Plate
  const pelvis = new THREE.Mesh(
    createLoftedFuselageGeometry(
      [
        { z: -0.12, rx: 0.19, ryTop: 0.11, ryBottom: 0.1, chinePinch: 0.3 },
        { z: 0.12, rx: 0.17, ryTop: 0.1, ryBottom: 0.09, chinePinch: 0.28 },
      ],
      14
    ),
    darkTrimMat
  );
  pelvis.position.set(0, 0.7, 0);
  bodyPivot.add(pelvis);

  const beltBuckle = new THREE.Mesh(createBeveledCanopyGeometry(0.12, 0.06, 0.06), visorMat);
  beltBuckle.position.set(0, 0.72, 0.13);
  bodyPivot.add(beltBuckle);

  // 3. Segmented Thoracic & Abdominal Exo-Armor + Neon Chest Conduits
  const abdomen = new THREE.Mesh(
    createLoftedFuselageGeometry(
      [
        { z: -0.13, rx: 0.16, ryTop: 0.13, ryBottom: 0.1, chinePinch: 0.3 },
        { z: 0, rx: 0.19, ryTop: 0.15, ryBottom: 0.12, chinePinch: 0.34 },
        { z: 0.13, rx: 0.15, ryTop: 0.12, ryBottom: 0.1, chinePinch: 0.28 },
      ],
      14
    ),
    carbonMat
  );
  abdomen.position.set(0, 0.85, 0);
  bodyPivot.add(abdomen);

  const chest = new THREE.Mesh(
    createLoftedFuselageGeometry(
      [
        { z: -0.17, rx: 0.2, ryTop: 0.17, ryBottom: 0.13, chinePinch: 0.34 },
        { z: 0.0, rx: 0.27, ryTop: 0.21, ryBottom: 0.16, chinePinch: 0.42 },
        { z: 0.17, rx: 0.21, ryTop: 0.17, ryBottom: 0.13, chinePinch: 0.32 },
      ],
      16
    ),
    plateMat
  );
  chest.position.set(0, 1.04, 0);
  chest.castShadow = true;
  bodyPivot.add(chest);

  // Glowing Cyberpunk V-Rib Conduits across Chestplate (Image 2 signature)
  [-1, 1].forEach((side) => {
    const chestConduit = new THREE.Mesh(
      createSplineConduitGeometry(
        [
          [side * 0.03, 0.94, 0.17],
          [side * 0.12, 1.05, 0.18],
          [side * 0.22, 1.16, 0.08],
        ],
        0.015
      ),
      visorMat
    );
    bodyPivot.add(chestConduit);
  });

  const sternumCore = new THREE.Mesh(createBeveledCanopyGeometry(0.11, 0.14, 0.07), visorMat);
  sternumCore.position.set(0, 1.07, 0.16);
  bodyPivot.add(sternumCore);

  // High Armored Tactical Collar
  const collar = new THREE.Mesh(
    createLatheEngineBellGeometry(0.16, 0.16, 16),
    darkTrimMat
  );
  collar.rotation.x = -Math.PI / 2;
  collar.position.set(0, 1.24, -0.02);
  bodyPivot.add(collar);

  // 4. Layered Angular Shoulder Pauldrons
  [-0.31, 0.31].forEach((sx, idx) => {
    const side = idx === 0 ? -1 : 1;
    const pauldron = new THREE.Mesh(
      createBeveledCanopyGeometry(0.22, 0.16, 0.28),
      plateMat
    );
    pauldron.position.set(sx, 1.15, 0);
    pauldron.rotation.z = side * -0.34;
    pauldron.castShadow = true;
    bodyPivot.add(pauldron);

    const trim = new THREE.Mesh(
      createSplineConduitGeometry(
        [
          [sx - side * 0.05, 1.21, -0.11],
          [sx + side * 0.06, 1.18, 0],
          [sx - side * 0.04, 1.16, 0.11],
        ],
        0.014
      ),
      visorMat
    );
    bodyPivot.add(trim);
  });

  // 5. Sculpted Cyberpunk Helmet + Armored Respirator Jaw + Glowing V-Visor Slit
  const helmetCranium = new THREE.Mesh(
    createLoftedFuselageGeometry(
      [
        { z: -0.18, rx: 0.13, ryTop: 0.16, ryBottom: 0.13, chinePinch: 0.32 },
        { z: -0.02, rx: 0.155, ryTop: 0.18, ryBottom: 0.14, chinePinch: 0.38 },
        { z: 0.14, rx: 0.125, ryTop: 0.13, ryBottom: 0.11, chinePinch: 0.34 },
        { z: 0.2, rx: 0.06, ryTop: 0.06, ryBottom: 0.07, chinePinch: 0.25 },
      ],
      16
    ),
    plateMat
  );
  helmetCranium.position.set(0, 1.41, 0);
  helmetCranium.castShadow = true;
  bodyPivot.add(helmetCranium);

  const faceplate = new THREE.Mesh(createBeveledCanopyGeometry(0.22, 0.14, 0.18), canopyDark);
  faceplate.position.set(0, 1.39, 0.1);
  bodyPivot.add(faceplate);

  // Sharp V-Slit Glowing Neon Cyber-Visor
  [-1, 1].forEach((side) => {
    const visorSlit = new THREE.Mesh(
      createSplineConduitGeometry(
        [
          [0, 1.39, 0.195],
          [side * 0.07, 1.415, 0.165],
          [side * 0.135, 1.43, 0.07],
        ],
        0.015
      ),
      visorMat
    );
    bodyPivot.add(visorSlit);
  });

  // 6. Spine Rig & Role Signature Loadout (Cyber-Katanas / Tactical Cape / Pulse Rifle)
  const spinePack = new THREE.Mesh(createBeveledCanopyGeometry(0.22, 0.32, 0.16), darkTrimMat);
  spinePack.position.set(0, 1.03, -0.18);
  bodyPivot.add(spinePack);

  if (role === 'Spy' || role === 'Navigator' || role === 'Pilot') {
    // Dual Diagonal Back-Mounted Cyber-Katanas (Cyberpunk Samurai reference)
    [-1, 1].forEach((side) => {
      const bladeGroup = new THREE.Group();
      bladeGroup.position.set(side * 0.08, 1.08, -0.24);
      bladeGroup.rotation.z = side * 0.42;

      const scabbard = new THREE.Mesh(
        new THREE.BoxGeometry(0.032, 0.96, 0.055),
        darkTrimMat
      );
      bladeGroup.add(scabbard);

      const edgeGlow = new THREE.Mesh(
        new THREE.BoxGeometry(0.014, 0.88, 0.062),
        visorMat
      );
      edgeGlow.position.x = side * 0.012;
      bladeGroup.add(edgeGlow);
      bodyPivot.add(bladeGroup);
    });
  } else if (role === 'Captain' || role === 'Diplomat' || role === 'Quartermaster') {
    // Swept Tactical Armored Coat / Half-Cape
    const cape = new THREE.Mesh(
      createSweptAerofoilGeometry({
        span: 0.72,
        rootChord: 0.48,
        tipChord: 0.62,
        sweepZ: -0.18,
        dihedralY: -0.22,
        rootThickness: 0.02,
        tipThickness: 0.015,
        side: 1,
        ribs: 4,
      }),
      carbonMat
    );
    cape.rotation.z = -Math.PI / 2;
    cape.rotation.y = Math.PI / 2;
    cape.position.set(0, 1.15, -0.18);
    bodyPivot.add(cape);
  }

  // 7. Articulated Armored Arms & Gauntlets
  const leftUpper = new THREE.Mesh(new THREE.CapsuleGeometry(0.062, 0.25, 6, 10), carbonMat);
  leftUpper.position.set(-0.33, 0.94, 0.04);
  leftUpper.rotation.z = 0.18;
  leftUpper.rotation.x = -0.24;
  bodyPivot.add(leftUpper);

  const leftGauntlet = new THREE.Mesh(createBeveledCanopyGeometry(0.11, 0.24, 0.12), plateMat);
  leftGauntlet.position.set(-0.36, 0.73, 0.14);
  leftGauntlet.rotation.x = -0.38;
  bodyPivot.add(leftGauntlet);

  const rightArmGroup = new THREE.Group();
  rightArmGroup.position.set(0.33, 1.05, 0);
  const rightUpper = new THREE.Mesh(new THREE.CapsuleGeometry(0.062, 0.24, 6, 10), carbonMat);
  rightUpper.position.set(0, -0.14, 0.1);
  rightUpper.rotation.x = -0.7;
  rightArmGroup.add(rightUpper);

  const rightGauntlet = new THREE.Mesh(createBeveledCanopyGeometry(0.11, 0.22, 0.12), plateMat);
  rightGauntlet.position.set(0, -0.24, 0.22);
  rightGauntlet.rotation.x = -1.15;
  rightArmGroup.add(rightGauntlet);

  if (role === 'Marine' || role === 'Gunner' || isEnemy) {
    const rifleBody = new THREE.Mesh(
      createLoftedFuselageGeometry(
        [
          { z: -0.22, rx: 0.042, ryTop: 0.065, ryBottom: 0.052, chinePinch: 0.35 },
          { z: 0.24, rx: 0.048, ryTop: 0.072, ryBottom: 0.055, chinePinch: 0.35 },
          { z: 0.52, rx: 0.025, ryTop: 0.032, ryBottom: 0.03, chinePinch: 0.25 },
        ],
        12
      ),
      plateMat
    );
    rifleBody.position.set(0, -0.22, 0.42);
    rightArmGroup.add(rifleBody);

    const muzzle = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.16, 10), visorMat);
    muzzle.rotation.x = Math.PI / 2;
    muzzle.position.set(0, -0.22, 0.94);
    rightArmGroup.add(muzzle);
  } else if (role === 'Spy' || role === 'Navigator') {
    const wristBlade = new THREE.Mesh(
      createLoftedFuselageGeometry(
        [
          { z: 0.15, rx: 0.015, ryTop: 0.04, ryBottom: 0.02, chinePinch: 0.4 },
          { z: 0.55, rx: 0.012, ryTop: 0.032, ryBottom: 0.015, chinePinch: 0.45 },
          { z: 0.85, rx: 0.004, ryTop: 0.01, ryBottom: 0.005, chinePinch: 0.3 },
        ],
        8
      ),
      visorMat
    );
    wristBlade.position.set(0.04, -0.25, 0.2);
    rightArmGroup.add(wristBlade);
  } else {
    const holopad = new THREE.Mesh(createBeveledTacticalTileGeometry(0.24, 0.03), visorMat);
    holopad.position.set(-0.08, -0.23, 0.34);
    holopad.rotation.x = 0.42;
    rightArmGroup.add(holopad);
  }

  bodyPivot.add(rightArmGroup);
  root.scale.setScalar(scale);
  root.userData.bodyPivot = bodyPivot;
  root.userData.rightArm = rightArmGroup;
  return root;
}

/**
 * Asynchronously upgrades tactical/captain crew roles with rigged & animated CC0 GLB characters
 * while keeping procedural cyberpunk exo-suit armor for specialized roles.
 */
export async function upgradeCrewWithExternalGLB(
  targetRoot: THREE.Group,
  role: CrewRole,
  isEnemy: boolean,
  isDisposed: () => boolean
): Promise<THREE.AnimationMixer | null> {
  if (!shouldUseExternalCrewGLB(role, isEnemy)) {
    return null;
  }
  try {
    const spec = getCrewAssetSpec(role, isEnemy);
    const accentColor = isEnemy ? 0xf43f5e : ROLE_COLORS[role] ?? 0x06b6d4;
    const loaded = await instantiateNormalizedGLB(spec.url, {
      targetSize: spec.targetSize,
      groundMode: spec.groundMode,
      yawOffset: spec.yawOffset,
      accentColor,
      emissiveTint: accentColor,
      emissiveStrength: isEnemy ? 0.24 : 0.16,
      preferredClips: ['Idle', 'idle', 'Standing', 'Walk'],
    });

    if (isDisposed()) {
      disposeObject3D(loaded.group);
      return null;
    }

    const oldPivot = targetRoot.userData.bodyPivot as THREE.Object3D | undefined;
    if (oldPivot) {
      targetRoot.remove(oldPivot);
      disposeObject3D(oldPivot);
    }
    targetRoot.add(loaded.group);
    targetRoot.userData.bodyPivot = loaded.group;
    return loaded.mixer;
  } catch {
    return null;
  }
}

/**
 * Multi-part Procedural 3D Orbital Starport Model using turned Lathe spires,
 * cratered asteroid cores, spline docking trusses, and beveled landing decks.
 */
export function createStarportModel3D(
  economy: EconomyType,
  factionColorHex: string
): THREE.Group {
  const root = new THREE.Group();
  const accent = new THREE.Color(factionColorHex).getHex();
  const accentStr = `#${new THREE.Color(accent).getHexString()}`;

  const metalDark = createHullArmorMaterial('#141f33', '#23334e', accentStr, 0.22);
  const metalLight = createBrushedAlloyMaterial(0x52647e, 0.26, 0.88);
  const neonMat = createEmissivePlasmaMaterial(accent, 2.4);
  const warmWindowMat = createEmissivePlasmaMaterial(0xf59e0b, 2.2);

  const station = new THREE.Group();

  if (economy === 'Mining' || economy === 'Refinery' || economy === 'Smuggler Haven') {
    const regolith = getRegolithPBRSet(economy.length + 3);
    const rockGeo = createCrateredRockGeometry(2.55, 7, 3, 0.72);
    const asteroid = new THREE.Mesh(
      rockGeo,
      new THREE.MeshStandardMaterial({
        map: regolith.map,
        normalMap: regolith.normalMap,
        roughnessMap: regolith.roughnessMap,
        roughness: 1.0,
        metalnessMap: regolith.metalnessMap,
        metalness: 1.0,
        color: 0x64748b,
      })
    );
    asteroid.castShadow = true;
    asteroid.receiveShadow = true;
    station.add(asteroid);

    const dockDeck = new THREE.Mesh(createBeveledTacticalTileGeometry(3.2, 0.26), metalDark);
    dockDeck.scale.set(1, 1, 0.72);
    dockDeck.position.set(0, -0.75, 1.85);
    station.add(dockDeck);

    const padGlow = new THREE.Mesh(createBeveledTacticalTileGeometry(2.5, 0.06), neonMat);
    padGlow.scale.set(1, 1, 0.62);
    padGlow.position.set(0, -0.58, 1.85);
    station.add(padGlow);

    const tower = new THREE.Mesh(createLatheStationSpireGeometry(0.68, 20), metalLight);
    tower.position.set(-0.95, 1.15, 0.35);
    station.add(tower);

    const conduitArc = new THREE.Mesh(
      createSplineConduitGeometry(
        [
          [-2.2, 0.2, 0.8],
          [-1.2, 1.25, 1.4],
          [1.2, 0.8, 1.65],
          [2.1, -0.35, 0.9],
        ],
        0.075,
        36
      ),
      warmWindowMat
    );
    station.add(conduitArc);
  } else {
    const spire = new THREE.Mesh(createLatheStationSpireGeometry(1.0, 28), metalLight);
    spire.castShadow = true;
    spire.receiveShadow = true;
    station.add(spire);

    const coreRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.02, 0.14, 12, 32),
      warmWindowMat
    );
    coreRing.rotation.x = Math.PI / 2;
    station.add(coreRing);

    const outerRing = new THREE.Mesh(new THREE.TorusGeometry(3.25, 0.22, 14, 56), metalDark);
    outerRing.rotation.x = Math.PI / 2;
    outerRing.castShadow = true;
    station.add(outerRing);

    const holoRing = new THREE.Mesh(new THREE.TorusGeometry(2.68, 0.055, 10, 56), neonMat);
    holoRing.rotation.x = Math.PI / 2;
    station.add(holoRing);

    for (let i = 0; i < 4; i++) {
      const angle = (i * Math.PI) / 2;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);

      const spoke = new THREE.Mesh(
        createSplineConduitGeometry(
          [
            [cos * 0.85, 0.22, sin * 0.85],
            [cos * 2.05, 0.08, sin * 2.05],
            [cos * 3.2, 0, sin * 3.2],
          ],
          0.11,
          16
        ),
        metalLight
      );
      station.add(spoke);

      const gantry = new THREE.Mesh(
        createLatheEngineBellGeometry(0.18, 0.45, 14),
        neonMat
      );
      gantry.rotation.x = -Math.PI / 2;
      gantry.position.set(cos * 3.42, 0.24, sin * 3.42);
      station.add(gantry);
    }
  }

  root.add(station);
  root.userData.station = station;
  return root;
}

/**
 * Cratered PBR Asteroid Obstacle for Space Combat Grid
 */
export function createAsteroid3D(seed = 1): THREE.Group {
  const group = new THREE.Group();
  const regolith = getRegolithPBRSet(seed);
  const geo = createCrateredRockGeometry(0.66, seed, 3, 0.84);
  const rock = new THREE.Mesh(
    geo,
    new THREE.MeshStandardMaterial({
      map: regolith.map,
      normalMap: regolith.normalMap,
      roughnessMap: regolith.roughnessMap,
      roughness: 1.0,
      metalnessMap: regolith.metalnessMap,
      metalness: 1.0,
      color: 0x94a3b8,
    })
  );
  rock.castShadow = true;
  rock.receiveShadow = true;
  rock.position.y = 0.56;
  group.add(rock);

  const vein = new THREE.Mesh(
    createCrateredRockGeometry(0.18, seed + 19, 2, 1.3),
    createEmissivePlasmaMaterial(0xf59e0b, 1.85)
  );
  vein.position.set(0.32, 0.72, 0.18);
  group.add(vein);

  return group;
}

/**
 * Sculpted Starship Deck Bulkhead Cover / Reactor Core / Holo Console for Boarding Combat
 */
export function createBoardingProp3D(kind: 'bulkhead' | 'reactor' | 'console'): THREE.Group {
  const group = new THREE.Group();
  const frameMat = createBrushedAlloyMaterial(0x475569, 0.34, 0.86);
  const darkMat = createHullArmorMaterial('#111a2d', '#1e293b', '#06b6d4', 0.16);

  if (kind === 'bulkhead') {
    const wall = new THREE.Mesh(
      createLoftedFuselageGeometry(
        [
          { z: -0.2, rx: 0.62, ryTop: 0.45, ryBottom: 0.45, chinePinch: 0.25 },
          { z: 0.2, rx: 0.58, ryTop: 0.42, ryBottom: 0.42, chinePinch: 0.25 },
        ],
        12
      ),
      frameMat
    );
    wall.position.y = 0.45;
    wall.castShadow = true;
    wall.receiveShadow = true;
    group.add(wall);

    const rail = new THREE.Mesh(
      createSplineConduitGeometry(
        [
          [-0.58, 0.82, 0],
          [0, 0.88, 0],
          [0.58, 0.82, 0],
        ],
        0.045
      ),
      createEmissivePlasmaMaterial(0xf59e0b, 2.1)
    );
    group.add(rail);
  } else if (kind === 'reactor') {
    const base = new THREE.Mesh(createLatheEngineBellGeometry(0.46, 0.32, 18), darkMat);
    base.rotation.x = -Math.PI / 2;
    base.position.y = 0.16;
    base.castShadow = true;
    group.add(base);

    const core = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.24, 0.96, 16),
      createEmissivePlasmaMaterial(0x06b6d4, 2.55)
    );
    core.position.y = 0.72;
    group.add(core);

    const cap = new THREE.Mesh(createSculptedTurretCupolaGeometry(0.42, 0.22), frameMat);
    cap.position.y = 1.18;
    group.add(cap);
  } else {
    const desk = new THREE.Mesh(createBeveledTacticalTileGeometry(0.95, 0.64), darkMat);
    desk.scale.set(1, 1, 0.52);
    desk.position.y = 0.34;
    desk.castShadow = true;
    group.add(desk);

    const screen = new THREE.Mesh(
      createBeveledCanopyGeometry(0.76, 0.38, 0.12),
      createEmissivePlasmaMaterial(0xa855f7, 2.1)
    );
    screen.position.set(0, 0.88, -0.04);
    screen.rotation.x = -0.25;
    group.add(screen);
  }

  return group;
}

export async function upgradeBoardingPropWithExternalGLB(
  group: THREE.Group,
  kind: 'bulkhead' | 'reactor' | 'console',
  isDisposed: () => boolean
): Promise<void> {
  if (kind === 'reactor') return;
  try {
    const url =
      kind === 'console' ? EXTERNAL_GLB_URLS.propConsole : EXTERNAL_GLB_URLS.propLootbox;
    const loaded = await instantiateNormalizedGLB(url, {
      targetSize: kind === 'console' ? 1.15 : 1.05,
      groundMode: 'bottom',
      emissiveTint: kind === 'console' ? 0xa855f7 : 0xf59e0b,
      emissiveStrength: 0.18,
    });
    if (isDisposed()) {
      disposeObject3D(loaded.group);
      return;
    }
    disposeObject3D(group);
    group.clear();
    group.add(loaded.group);
  } catch {
    // Keep procedural fallback prop
  }
}

export { finalizeProceduralGeometry };
