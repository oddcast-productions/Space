import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { CrewRole, EconomyType, ShipModelVariant } from '../../game/types';
import {
  EXTERNAL_GLB_URLS,
  getCrewAssetSpec,
  getShipAssetSpec,
  instantiateNormalizedGLB,
} from '../../three/externalAssets';
import {
  ROLE_COLORS,
  createAsteroid3D,
  createBoardingProp3D,
  createCrewModel3D,
  createShipModel3D,
  createStarportModel3D,
  getShipAccentForHullId,
} from '../../three/models';
import { createVolumetricNebulaMaterial } from '../../three/pbrMaterials';
import { createPlanet3D, type PlanetArchetype } from '../../three/planetBuilder';
import { createSculptedTurretCupolaGeometry } from '../../three/proceduralGeometry';
import {
  createAdaptiveComposer,
  createContactShadowPlane,
  createCosmicSkyboxDome,
  createSolarStar3D,
  createStarfieldPoints,
  createStudioRenderer,
  disposeObject3D,
  scheduleSoftwareFrame,
  setupThreePointSoftboxLighting,
  type AdaptiveComposerBundle,
} from '../../three/webglUtils';

export type DebugModelCategory = 'ship' | 'crew' | 'starport' | 'planet' | 'prop';

export interface DebugModelSpec {
  id: string;
  label: string;
  subtitle: string;
  category: DebugModelCategory;
  shipVariant?: ShipModelVariant;
  crewRole?: CrewRole;
  isEnemy?: boolean;
  glbOverrideUrl?: string;
  economy?: EconomyType;
  factionColor?: string;
  planetArchetype?: PlanetArchetype | 'solar_star';
  propKind?: 'asteroid' | 'nebula' | 'bulkhead' | 'reactor' | 'console' | 'turret';
  useExternalGLB?: boolean;
}

export interface DebugModelStats {
  meshes: number;
  triangles: number;
  sourceLabel: string;
}

interface DebugModelViewerCanvasProps {
  spec: DebugModelSpec;
  autoRotate: boolean;
  resetSignal: number;
  onStatsChange?: (stats: DebugModelStats) => void;
}

function measureModelStats(root: THREE.Object3D, sourceLabel: string): DebugModelStats {
  let meshes = 0;
  let triangles = 0;
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    meshes += 1;
    const geo = mesh.geometry;
    if (geo.index) {
      triangles += Math.round(geo.index.count / 3);
    } else {
      const pos = geo.getAttribute('position');
      if (pos) triangles += Math.round(pos.count / 3);
    }
  });
  return { meshes, triangles, sourceLabel };
}

function getCameraPreset(spec: DebugModelSpec): {
  pos: [number, number, number];
  target: [number, number, number];
} {
  if (spec.category === 'ship') {
    if (spec.shipVariant === 'void_leviathan') {
      return { pos: [4.35, 2.45, 5.15], target: [0, 0.12, 0] };
    }
    if (spec.shipVariant === 'sovereign_cruiser') {
      return { pos: [3.9, 2.25, 4.55], target: [0, 0.08, 0] };
    }
    return { pos: [3.15, 1.85, 3.75], target: [0, 0.05, 0] };
  }
  if (spec.category === 'crew') {
    return { pos: [1.65, 1.42, 2.35], target: [0, 0.85, 0] };
  }
  if (spec.category === 'starport') {
    return { pos: [4.8, 3.1, 5.6], target: [0, 0.15, 0] };
  }
  if (spec.category === 'planet') {
    if (spec.planetArchetype === 'solar_star') {
      return { pos: [3.2, 1.35, 3.6], target: [0, 0, 0] };
    }
    return { pos: [3.85, 1.85, 4.45], target: [0, 0, 0] };
  }
  return { pos: [2.15, 1.55, 2.45], target: [0, 0.55, 0] };
}

interface ViewerBundle {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  composer: AdaptiveComposerBundle;
  controls: OrbitControls;
  envMap: THREE.Texture;
  modelSlot: THREE.Group;
  pedestalGroup: THREE.Group;
  gridHelper: THREE.GridHelper;
  nebulaMat: THREE.ShaderMaterial | null;
  solarStarGroup: THREE.Group | null;
  activeMixer: THREE.AnimationMixer | null;
  loadSeq: number;
  isDisposed: boolean;
}

export function DebugModelViewerCanvas({
  spec,
  autoRotate,
  resetSignal,
  onStatsChange,
}: DebugModelViewerCanvasProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const bundleRef = useRef<ViewerBundle | null>(null);
  const autoRotateRef = useRef(autoRotate);
  const onStatsRef = useRef(onStatsChange);

  useEffect(() => {
    autoRotateRef.current = autoRotate;
  }, [autoRotate]);

  useEffect(() => {
    onStatsRef.current = onStatsChange;
  }, [onStatsChange]);

  // Mount single persistent WebGL studio stage
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(
      44,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.1,
      140
    );
    camera.position.set(4.0, 2.4, 4.8);

    const { renderer, isSoftwareGl, envMap } = createStudioRenderer(container, scene);
    setupThreePointSoftboxLighting(scene, isSoftwareGl, {
      fogDensity: 0.012,
      shadowSpan: 8,
      rimColor: 0x4ade80,
      softboxScale: 0.95,
    });

    const composer = createAdaptiveComposer(renderer, scene, camera, isSoftwareGl, {
      threshold: 0.9,
      strength: 0.38,
      radius: 0.34,
    });

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.enablePan = true;
    controls.minDistance = 1.25;
    controls.maxDistance = 14;

    scene.add(createCosmicSkyboxDome(115, 0.88));
    scene.add(createStarfieldPoints(320, 52));

    const gridHelper = new THREE.GridHelper(6.4, 16, 0x4ade80, 0x1b2d2b);
    gridHelper.position.y = -0.02;
    scene.add(gridHelper);

    const pedestalGroup = new THREE.Group();
    const ringMat = new THREE.MeshStandardMaterial({
      color: 0x1e2c2a,
      roughness: 0.35,
      metalness: 0.85,
      emissive: 0x4ade80,
      emissiveIntensity: 0.2,
    });
    const pedRing = new THREE.Mesh(new THREE.TorusGeometry(1.35, 0.035, 10, 48), ringMat);
    pedRing.rotation.x = Math.PI / 2;
    pedestalGroup.add(pedRing);
    pedestalGroup.add(createContactShadowPlane(1.4, 0.45));
    scene.add(pedestalGroup);

    const modelSlot = new THREE.Group();
    scene.add(modelSlot);

    const bundle: ViewerBundle = {
      scene,
      camera,
      renderer,
      composer,
      controls,
      envMap,
      modelSlot,
      pedestalGroup,
      gridHelper,
      nebulaMat: null,
      solarStarGroup: null,
      activeMixer: null,
      loadSeq: 0,
      isDisposed: false,
    };
    bundleRef.current = bundle;

    const onResize = () => {
      if (!container || bundle.isDisposed) return;
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      composer.setSize(w, h);
    };
    const ro = new ResizeObserver(onResize);
    ro.observe(container);

    const clock = new THREE.Clock();
    let frameId = 0;

    const tick = () => {
      if (bundle.isDisposed) return;
      const dt = Math.min(0.1, clock.getDelta());
      const elapsed = clock.getElapsedTime();

      if (bundle.activeMixer) {
        bundle.activeMixer.update(dt);
      }

      if (autoRotateRef.current) {
        modelSlot.rotation.y += dt * 0.45;
      }

      // Animate ship plumes, holo-rings, biomech tentacles, planet moons, nebula & star
      const firstChild = modelSlot.children[0];
      if (firstChild) {
        const plumes = firstChild.userData.plumes as THREE.Mesh[] | undefined;
        if (plumes) {
          const s = 0.86 + Math.sin(elapsed * 14) * 0.22;
          plumes.forEach((p) => {
            p.scale.z = s;
          });
        }
        const holoRings = firstChild.userData.holoRings as THREE.Mesh[] | undefined;
        if (holoRings) {
          holoRings.forEach((hr, idx) => {
            hr.rotation.z = elapsed * (idx % 2 === 0 ? 1.45 : -1.45);
          });
        }
        const tentacles = firstChild.userData.tentacles as THREE.Group[] | undefined;
        if (tentacles) {
          tentacles.forEach((tc, idx) => {
            tc.rotation.x = Math.sin(elapsed * 1.9 + idx * 0.7) * 0.05;
            tc.rotation.y = Math.cos(elapsed * 1.5 + idx * 0.9) * 0.04;
          });
        }
        const cloudMesh = firstChild.userData.cloudMesh as THREE.Mesh | undefined;
        if (cloudMesh) {
          cloudMesh.rotation.y += dt * 0.14;
        }
        const moonPivots = firstChild.userData.moonPivots as
          | { pivot: THREE.Group; speed: number }[]
          | undefined;
        if (moonPivots) {
          moonPivots.forEach((mp) => {
            mp.pivot.rotation.y += dt * mp.speed;
          });
        }
      }

      if (bundle.nebulaMat) {
        bundle.nebulaMat.uniforms.uTime.value = elapsed;
      }
      if (bundle.solarStarGroup) {
        const starMat = bundle.solarStarGroup.userData.starMat as THREE.ShaderMaterial | undefined;
        if (starMat) starMat.uniforms.uTime.value = elapsed;
      }

      controls.update();
      composer.render();

      if (isSoftwareGl) {
        scheduleSoftwareFrame(renderer, tick, (id) => {
          frameId = id;
        });
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    tick();

    return () => {
      bundle.isDisposed = true;
      bundleRef.current = null;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      ro.disconnect();
      if (bundle.activeMixer) {
        bundle.activeMixer.stopAllAction();
      }
      controls.dispose();
      composer.dispose();
      disposeObject3D(scene);
      envMap.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  // Swap inspected 3D model without rebuilding WebGL context
  useEffect(() => {
    const bundle = bundleRef.current;
    if (!bundle || bundle.isDisposed) return;

    bundle.loadSeq += 1;
    const mySeq = bundle.loadSeq;
    const isStale = () => bundle.isDisposed || bundle.loadSeq !== mySeq;

    if (bundle.activeMixer) {
      bundle.activeMixer.stopAllAction();
      bundle.activeMixer = null;
    }
    bundle.nebulaMat = null;
    bundle.solarStarGroup = null;

    disposeObject3D(bundle.modelSlot);
    bundle.modelSlot.clear();
    bundle.modelSlot.rotation.set(0, 0, 0);

    const preset = getCameraPreset(spec);
    bundle.camera.position.set(...preset.pos);
    bundle.controls.target.set(...preset.target);
    bundle.controls.update();

    const showFloor = spec.category === 'crew' || spec.category === 'prop';
    bundle.pedestalGroup.visible = showFloor;
    bundle.gridHelper.visible = spec.category !== 'planet';
    bundle.gridHelper.position.y = showFloor ? -0.02 : -1.1;

    const notifyStats = (label: string) => {
      onStatsRef.current?.(measureModelStats(bundle.modelSlot, label));
    };

    if (spec.category === 'ship') {
      const variant = spec.shipVariant ?? 'void_leviathan';
      const accent = getShipAccentForHullId(variant);
      const ship = createShipModel3D(variant, accent, Boolean(spec.isEnemy));
      bundle.modelSlot.add(ship);
      notifyStats(
        variant === 'void_leviathan' ? 'Procedural Biomech Mesh' : 'Procedural Hull Mesh'
      );

      if (spec.useExternalGLB && variant !== 'void_leviathan') {
        const asset = getShipAssetSpec(variant);
        void instantiateNormalizedGLB(asset.url, {
          targetSize: asset.targetSize,
          groundMode: asset.groundMode,
          yawOffset: asset.yawOffset,
          accentColor: spec.isEnemy ? 0xd946ef : accent,
          emissiveTint: spec.isEnemy ? 0xd946ef : accent,
          emissiveStrength: 0.2,
        })
          .then((loaded) => {
            if (isStale()) {
              disposeObject3D(loaded.group);
              return;
            }
            disposeObject3D(bundle.modelSlot);
            bundle.modelSlot.clear();
            bundle.modelSlot.add(loaded.group);
            bundle.activeMixer = loaded.mixer;
            notifyStats('CC0 GLB Starship');
          })
          .catch(() => {
            // Keep procedural mesh if offline/network unavailable
          });
      }
      return;
    }

    if (spec.category === 'crew') {
      const role = spec.crewRole ?? 'Captain';
      const isEnemy = Boolean(spec.isEnemy);
      const crew = createCrewModel3D(role, isEnemy, 1.0);
      bundle.modelSlot.add(crew);
      notifyStats('Procedural Exo-Suit');

      if (spec.useExternalGLB || spec.glbOverrideUrl) {
        const asset = spec.glbOverrideUrl
          ? {
              url: spec.glbOverrideUrl,
              yawOffset: 0,
              targetSize: 1.62,
              groundMode: 'bottom' as const,
            }
          : getCrewAssetSpec(role, isEnemy);
        const accentColor = isEnemy ? 0xd946ef : ROLE_COLORS[role] ?? 0x4ade80;

        void instantiateNormalizedGLB(asset.url, {
          targetSize: asset.targetSize,
          groundMode: asset.groundMode,
          yawOffset: asset.yawOffset,
          accentColor,
          emissiveTint: accentColor,
          emissiveStrength: isEnemy ? 0.24 : 0.16,
          preferredClips: ['Idle', 'idle', 'Standing', 'Walk', 'Dance'],
        })
          .then((loaded) => {
            if (isStale()) {
              disposeObject3D(loaded.group);
              return;
            }
            disposeObject3D(bundle.modelSlot);
            bundle.modelSlot.clear();
            bundle.modelSlot.add(loaded.group);
            bundle.activeMixer = loaded.mixer;
            notifyStats('Rigged CC0 GLB');
          })
          .catch(() => {
            // Retain procedural model on fallback
          });
      }
      return;
    }

    if (spec.category === 'starport') {
      const station = createStarportModel3D(
        spec.economy ?? 'High-Tech',
        spec.factionColor ?? '#4ade80'
      );
      bundle.modelSlot.add(station);
      notifyStats('Procedural Starport');
      return;
    }

    if (spec.category === 'planet') {
      if (spec.planetArchetype === 'solar_star') {
        const star = createSolarStar3D(1.38);
        bundle.modelSlot.add(star);
        bundle.solarStarGroup = star;
        notifyStats('GLSL Solar Shader');
      } else {
        const archetype = spec.planetArchetype ?? 'terrestrial';
        const planet = createPlanet3D({
          seed: `vault_${archetype}`,
          economy: spec.economy ?? 'Trade Hub',
          factionColor: spec.factionColor ?? '#4ade80',
          size: 1.42,
          detailed: true,
          discovered: true,
          archetypeOverride: archetype,
        });
        bundle.modelSlot.add(planet);
        notifyStats('Procedural PBR Planet');
      }
      return;
    }

    if (spec.category === 'prop') {
      const kind = spec.propKind ?? 'asteroid';
      if (kind === 'asteroid') {
        bundle.modelSlot.add(createAsteroid3D(5));
        notifyStats('Cratered Regolith Mesh');
      } else if (kind === 'nebula') {
        const nebMat = createVolumetricNebulaMaterial(0xd946ef, 0x4ade80);
        bundle.nebulaMat = nebMat;
        const cloud = new THREE.Mesh(new THREE.IcosahedronGeometry(0.92, 3), nebMat);
        cloud.scale.set(1.2, 0.84, 1.2);
        cloud.position.y = 0.72;
        bundle.modelSlot.add(cloud);
        notifyStats('Volumetric GLSL Nebula');
      } else if (kind === 'turret') {
        const turretCupola = new THREE.Mesh(
          createSculptedTurretCupolaGeometry(0.55, 0.48),
          new THREE.MeshStandardMaterial({ color: 0x3b4946, metalness: 0.85, roughness: 0.3 })
        );
        turretCupola.position.y = 0.48;
        bundle.modelSlot.add(turretCupola);
        notifyStats('Procedural Fallback');

        if (spec.useExternalGLB !== false) {
          void instantiateNormalizedGLB(EXTERNAL_GLB_URLS.propTurret, {
            targetSize: 1.35,
            groundMode: 'bottom',
            accentColor: 0x4ade80,
            emissiveTint: 0xd946ef,
            emissiveStrength: 0.2,
          })
            .then((loaded) => {
              if (isStale()) {
                disposeObject3D(loaded.group);
                return;
              }
              disposeObject3D(bundle.modelSlot);
              bundle.modelSlot.clear();
              bundle.modelSlot.add(loaded.group);
              bundle.activeMixer = loaded.mixer;
              notifyStats('CC0 GLB Defense Turret');
            })
            .catch(() => {});
        }
      } else {
        const prop = createBoardingProp3D(kind);
        bundle.modelSlot.add(prop);
        notifyStats('Procedural Boarding Prop');

        if (spec.useExternalGLB && kind !== 'reactor') {
          const url =
            kind === 'console' ? EXTERNAL_GLB_URLS.propConsole : EXTERNAL_GLB_URLS.propLootbox;
          void instantiateNormalizedGLB(url, {
            targetSize: kind === 'console' ? 1.25 : 1.1,
            groundMode: 'bottom',
            emissiveTint: kind === 'console' ? 0xd946ef : 0xf59e0b,
            emissiveStrength: 0.2,
          })
            .then((loaded) => {
              if (isStale()) {
                disposeObject3D(loaded.group);
                return;
              }
              disposeObject3D(bundle.modelSlot);
              bundle.modelSlot.clear();
              bundle.modelSlot.add(loaded.group);
              notifyStats('CC0 GLB Prop');
            })
            .catch(() => {});
        }
      }
    }
  }, [spec]);

  // Lightweight camera reset trigger without destroying renderer
  useEffect(() => {
    if (resetSignal === 0) return;
    const bundle = bundleRef.current;
    if (!bundle || bundle.isDisposed) return;
    const preset = getCameraPreset(spec);
    bundle.camera.position.set(...preset.pos);
    bundle.controls.target.set(...preset.target);
    bundle.modelSlot.rotation.set(0, 0, 0);
    bundle.controls.update();
  }, [resetSignal, spec]);

  return <div ref={mountRef} className="w-full h-full cursor-grab active:cursor-grabbing" />;
}
