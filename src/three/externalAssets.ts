import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import type { CrewRole } from '../game/types';

THREE.Cache.enabled = true;

export const EXTERNAL_GLB_URLS = {
  // Quaternius CC0 Spaceships Pack
  shipCorvette:
    'https://raw.githubusercontent.com/trebeljahr/quaternius-showcase/main/public/glb/spaceships_pack/Challenger.glb',
  shipFrigate:
    'https://raw.githubusercontent.com/trebeljahr/quaternius-showcase/main/public/glb/spaceships_pack/Imperial.glb',
  shipCruiser:
    'https://raw.githubusercontent.com/trebeljahr/quaternius-showcase/main/public/glb/spaceships_pack/Executioner.glb',
  shipRaider:
    'https://raw.githubusercontent.com/trebeljahr/quaternius-showcase/main/public/glb/spaceships_pack/Insurgent.glb',
  shipCutter:
    'https://raw.githubusercontent.com/trebeljahr/quaternius-showcase/main/public/glb/spaceships_pack/Striker.glb',
  shipDrone:
    'https://raw.githubusercontent.com/trebeljahr/quaternius-showcase/main/public/glb/spaceships_pack/Dispatcher.glb',

  // Rigged & Animated CC0 Crew / Cyberpunk Characters
  crewSoldier:
    'https://cdn.jsdelivr.net/gh/mrdoob/three.js@r170/examples/models/gltf/Soldier.glb',
  crewXbot:
    'https://cdn.jsdelivr.net/gh/mrdoob/three.js@r170/examples/models/gltf/Xbot.glb',
  crewRobot:
    'https://cdn.jsdelivr.net/gh/mrdoob/three.js@r170/examples/models/gltf/RobotExpressive/RobotExpressive.glb',
  crewCyberpunk:
    'https://raw.githubusercontent.com/trebeljahr/quaternius-showcase/main/public/glb/cyberpunk_pack/Character.glb',
  enemyTrooper:
    'https://raw.githubusercontent.com/trebeljahr/quaternius-showcase/main/public/glb/cyberpunk_pack/Enemy_2Legs_Gun.glb',
  enemyFlyingDrone:
    'https://raw.githubusercontent.com/trebeljahr/quaternius-showcase/main/public/glb/cyberpunk_pack/Enemy_Flying_Gun.glb',
  enemyHeavyMech:
    'https://raw.githubusercontent.com/trebeljahr/quaternius-showcase/main/public/glb/cyberpunk_pack/Enemy_Large_Gun.glb',

  // Cyberpunk Props & Station Details
  propLootbox:
    'https://raw.githubusercontent.com/trebeljahr/quaternius-showcase/main/public/glb/cyberpunk_pack/Lootbox.glb',
  propConsole:
    'https://raw.githubusercontent.com/trebeljahr/quaternius-showcase/main/public/glb/cyberpunk_pack/Computer_Large.glb',
  propTurret:
    'https://raw.githubusercontent.com/trebeljahr/quaternius-showcase/main/public/glb/cyberpunk_pack/Turret_GunDouble.glb',
} as const;

export interface ExternalAssetSpec {
  url: string;
  yawOffset: number;
  targetSize: number;
  groundMode: 'bottom' | 'center';
}

export function getShipAssetSpec(variant: string): ExternalAssetSpec {
  switch (variant) {
    case 'sovereign_cruiser':
      return {
        url: EXTERNAL_GLB_URLS.shipCruiser,
        yawOffset: 0,
        targetSize: 3.7,
        groundMode: 'center',
      };
    case 'aegis_frigate':
      return {
        url: EXTERNAL_GLB_URLS.shipFrigate,
        yawOffset: 0,
        targetSize: 3.15,
        groundMode: 'center',
      };
    case 'pirate_raider':
      return {
        url: EXTERNAL_GLB_URLS.shipRaider,
        yawOffset: 0,
        targetSize: 2.85,
        groundMode: 'center',
      };
    case 'patrol_cutter':
      return {
        url: EXTERNAL_GLB_URLS.shipCutter,
        yawOffset: 0,
        targetSize: 2.75,
        groundMode: 'center',
      };
    case 'escort_drone':
      return {
        url: EXTERNAL_GLB_URLS.shipDrone,
        yawOffset: 0,
        targetSize: 1.85,
        groundMode: 'center',
      };
    case 'valkyrie_corvette':
    default:
      return {
        url: EXTERNAL_GLB_URLS.shipCorvette,
        yawOffset: 0,
        targetSize: 2.75,
        groundMode: 'center',
      };
  }
}

export function shouldUseExternalCrewGLB(role: CrewRole, isEnemy: boolean): boolean {
  if (isEnemy) return true;
  return (
    role === 'Marine' ||
    role === 'Gunner' ||
    role === 'Captain' ||
    role === 'Quartermaster' ||
    role === 'Diplomat'
  );
}

export function getCrewAssetSpec(role: CrewRole, isEnemy: boolean): ExternalAssetSpec {
  if (isEnemy) {
    if (role === 'Marine' || role === 'Gunner') {
      return {
        url: EXTERNAL_GLB_URLS.enemyHeavyMech,
        yawOffset: 0,
        targetSize: 1.65,
        groundMode: 'bottom',
      };
    }
    return {
      url: EXTERNAL_GLB_URLS.enemyTrooper,
      yawOffset: 0,
      targetSize: 1.55,
      groundMode: 'bottom',
    };
  }

  switch (role) {
    case 'Marine':
    case 'Gunner':
      return {
        url: EXTERNAL_GLB_URLS.crewSoldier,
        yawOffset: Math.PI,
        targetSize: 1.62,
        groundMode: 'bottom',
      };
    case 'Captain':
    case 'Quartermaster':
    case 'Diplomat':
    default:
      return {
        url: EXTERNAL_GLB_URLS.crewCyberpunk,
        yawOffset: 0,
        targetSize: 1.6,
        groundMode: 'bottom',
      };
  }
}

const loader = new GLTFLoader();
loader.setCrossOrigin('anonymous');

const gltfPromiseCache = new Map<string, Promise<GLTF>>();

export function loadCachedGLB(url: string): Promise<GLTF> {
  const existing = gltfPromiseCache.get(url);
  if (existing) return existing;

  const promise = new Promise<GLTF>((resolve, reject) => {
    loader.load(
      url,
      (gltf) => resolve(gltf),
      undefined,
      (err) => {
        gltfPromiseCache.delete(url);
        reject(err);
      }
    );
  });

  gltfPromiseCache.set(url, promise);
  return promise;
}

export interface InstantiatedGLB {
  group: THREE.Group;
  mixer: THREE.AnimationMixer | null;
  clips: THREE.AnimationClip[];
}

export interface InstantiateOptions {
  targetSize: number;
  groundMode: 'bottom' | 'center';
  yawOffset?: number;
  accentColor?: number;
  emissiveTint?: number;
  emissiveStrength?: number;
  scaleMultiplier?: number;
  preferredClips?: string[];
}

export async function instantiateNormalizedGLB(
  url: string,
  options: InstantiateOptions
): Promise<InstantiatedGLB> {
  const gltf = await loadCachedGLB(url);
  const cloned = SkeletonUtils.clone(gltf.scene) as THREE.Group;

  const innerPivot = new THREE.Group();
  innerPivot.add(cloned);
  if (options.yawOffset) {
    cloned.rotation.y = options.yawOffset;
  }

  // Normalize scale based on raw bounding box
  innerPivot.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(innerPivot);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const measureAxis =
    options.groundMode === 'bottom'
      ? Math.max(size.y, 0.01)
      : Math.max(size.x, size.y, size.z, 0.01);

  const finalSize = options.targetSize * (options.scaleMultiplier ?? 1);
  const normScale = finalSize / measureAxis;
  innerPivot.scale.setScalar(normScale);

  // Re-measure after scaling so centering/grounding is exact
  innerPivot.updateMatrixWorld(true);
  const scaledBox = new THREE.Box3().setFromObject(innerPivot);
  const scaledCenter = new THREE.Vector3();
  scaledBox.getCenter(scaledCenter);

  innerPivot.position.x -= scaledCenter.x;
  innerPivot.position.z -= scaledCenter.z;
  if (options.groundMode === 'bottom') {
    innerPivot.position.y -= scaledBox.min.y;
  } else {
    innerPivot.position.y -= scaledCenter.y;
  }

  // Clone materials cleanly and enhance PBR surface contrast + optional accent glow
  innerPivot.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = true;
    mesh.receiveShadow = true;

    const applyMat = (m: THREE.Material): THREE.Material => {
      const clonedMat = m.clone();
      if (clonedMat instanceof THREE.MeshStandardMaterial) {
        clonedMat.envMapIntensity = 1.25;
        if (options.emissiveTint !== undefined && clonedMat.emissiveIntensity < 0.15) {
          const lum =
            clonedMat.color.r * 0.299 +
            clonedMat.color.g * 0.587 +
            clonedMat.color.b * 0.114;
          // Apply subtle rim/trim tint on darker armor plates or bright trim
          if (lum < 0.22) {
            clonedMat.emissive.setHex(options.emissiveTint);
            clonedMat.emissiveIntensity = options.emissiveStrength ?? 0.14;
          }
        }
        if (options.accentColor !== undefined && /visor|glow|neon|engine|light|thruster/i.test(mesh.name + ' ' + clonedMat.name)) {
          clonedMat.color.setHex(options.accentColor);
          clonedMat.emissive.setHex(options.accentColor);
          clonedMat.emissiveIntensity = 1.65;
        }
      }
      return clonedMat;
    };

    if (Array.isArray(mesh.material)) {
      mesh.material = mesh.material.map(applyMat);
    } else if (mesh.material) {
      mesh.material = applyMat(mesh.material);
    }
  });

  const root = new THREE.Group();
  root.add(innerPivot);

  let mixer: THREE.AnimationMixer | null = null;
  const clips = gltf.animations ?? [];
  if (clips.length > 0) {
    mixer = new THREE.AnimationMixer(cloned);
    const prefs = options.preferredClips ?? ['Idle', 'idle', 'Standing', 'Walk', 'Run'];
    let chosen: THREE.AnimationClip | undefined;
    for (const p of prefs) {
      chosen = clips.find((c) => c.name.toLowerCase().includes(p.toLowerCase()));
      if (chosen) break;
    }
    if (!chosen) chosen = clips[0];
    const action = mixer.clipAction(chosen);
    action.play();
  }

  return { group: root, mixer, clips };
}
