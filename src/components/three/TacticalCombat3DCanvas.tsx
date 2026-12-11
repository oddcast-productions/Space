import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { CombatState, TacticalFacing, TacticalUnit } from '../../game/types';
import {
  createAsteroid3D,
  createBoardingProp3D,
  createCrewModel3D,
  createShipModel3D,
  upgradeBoardingPropWithExternalGLB,
  upgradeCrewWithExternalGLB,
} from '../../three/models';
import {
  createVolumetricNebulaMaterial,
  getDeckGratingPBRSet,
} from '../../three/pbrMaterials';
import { createBeveledTacticalTileGeometry } from '../../three/proceduralGeometry';
import {
  createAdaptiveComposer,
  createContactShadowPlane,
  createCosmicSkyboxDome,
  createStarfieldPoints,
  createStudioRenderer,
  disposeObject3D,
  scheduleSoftwareFrame,
  setupThreePointSoftboxLighting,
  type AdaptiveComposerBundle,
} from '../../three/webglUtils';

interface TacticalCombat3DCanvasProps {
  combat: CombatState;
  reachableTiles: Set<string>;
  attackableUnitIds: Set<string>;
  onTileClick: (x: number, z: number) => void;
  onUnitClick: (unitId: string) => void;
}

const TILE_SIZE = 2.0;
const _beamUp = new THREE.Vector3(0, 1, 0);
const _beamDir = new THREE.Vector3();

function facingToAngle(facing: TacticalFacing): number {
  if (facing === 'N') return Math.PI;
  if (facing === 'E') return Math.PI / 2;
  if (facing === 'W') return -Math.PI / 2;
  return 0; // 'S' -> +Z
}

function gridToWorld(x: number, z: number, gridW: number, gridH: number): THREE.Vector3 {
  return new THREE.Vector3(
    (x - (gridW - 1) / 2) * TILE_SIZE,
    0,
    (z - (gridH - 1) / 2) * TILE_SIZE
  );
}

interface TileVisual {
  x: number;
  z: number;
  kind: string;
  baseMat: THREE.MeshStandardMaterial;
  rimMat: THREE.MeshBasicMaterial;
  hitbox: THREE.Mesh;
}

interface UnitVisual {
  id: string;
  key: string;
  root: THREE.Group;
  model: THREE.Group;
  ringMesh: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
  hitbox: THREE.Mesh;
  targetPos: THREE.Vector3;
  targetRotY: number;
  isSpace: boolean;
  mixer?: THREE.AnimationMixer | null;
}

interface ActiveFx {
  mesh: THREE.Object3D;
  age: number;
  duration: number;
}

export function TacticalCombat3DCanvas({
  combat,
  reachableTiles,
  attackableUnitIds,
  onTileClick,
  onUnitClick,
}: TacticalCombat3DCanvasProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [contextLost, setContextLost] = useState(false);

  const onTileClickRef = useRef(onTileClick);
  onTileClickRef.current = onTileClick;
  const onUnitClickRef = useRef(onUnitClick);
  onUnitClickRef.current = onUnitClick;
  const combatRef = useRef(combat);
  combatRef.current = combat;

  const sceneBundleRef = useRef<{
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    controls: OrbitControls;
    renderer: THREE.WebGLRenderer;
    composer: AdaptiveComposerBundle;
    boardGroup: THREE.Group;
    unitsGroup: THREE.Group;
    fxGroup: THREE.Group;
    nebulaMats: THREE.ShaderMaterial[];
    maxAnisotropy: number;
    tileVisuals: TileVisual[];
    unitVisuals: Map<string, UnitVisual>;
    clickables: THREE.Object3D[];
    activeFxList: ActiveFx[];
    builtModeKey: string;
    lastFxId: string | null;
    isDisposed: boolean;
  } | null>(null);

  // Initialize Three.js Renderer, Scene, Softbox Rig, Bloom Composer & Animation Loop ONCE
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(
      42,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.1,
      220
    );
    camera.position.set(0, 14.5, 14.8);

    const { renderer, isSoftwareGl, envMap } = createStudioRenderer(container, scene);
    setupThreePointSoftboxLighting(scene, isSoftwareGl, {
      fogDensity: 0.011,
      shadowSpan: 13.5,
      keyPosition: [12, 18, 11],
      rimColor: 0x4ade80,
      softboxScale: 1.4,
    });

    const composer = createAdaptiveComposer(renderer, scene, camera, isSoftwareGl, {
      threshold: 0.9,
      strength: 0.44,
      radius: 0.36,
    });

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.minDistance = 8;
    controls.maxDistance = 28;
    controls.maxPolarAngle = Math.PI * 0.44;
    controls.minPolarAngle = Math.PI * 0.14;
    controls.target.set(0, 0.4, 0);

    const skybox = createCosmicSkyboxDome(148, 0.88);
    scene.add(skybox);

    const stars = createStarfieldPoints(660, 95);
    scene.add(stars);

    const boardGroup = new THREE.Group();
    const unitsGroup = new THREE.Group();
    const fxGroup = new THREE.Group();
    scene.add(boardGroup);
    scene.add(unitsGroup);
    scene.add(fxGroup);

    const tileVisuals: TileVisual[] = [];
    const unitVisuals = new Map<string, UnitVisual>();
    const clickables: THREE.Object3D[] = [];
    const activeFxList: ActiveFx[] = [];
    const nebulaMats: THREE.ShaderMaterial[] = [];

    sceneBundleRef.current = {
      scene,
      camera,
      controls,
      renderer,
      composer,
      boardGroup,
      unitsGroup,
      fxGroup,
      nebulaMats,
      maxAnisotropy: renderer.capabilities.getMaxAnisotropy(),
      tileVisuals,
      unitVisuals,
      clickables,
      activeFxList,
      builtModeKey: '',
      lastFxId: null,
      isDisposed: false,
    };

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downPos = { x: 0, y: 0 };

    const onPointerDown = (e: PointerEvent) => {
      downPos = { x: e.clientX, y: e.clientY };
    };

    const onPointerUp = (e: PointerEvent) => {
      const moved = Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y);
      if (moved > 8) return;

      const bundle = sceneBundleRef.current;
      if (!bundle) return;

      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(bundle.clickables, false);
      if (hits.length === 0) return;

      const unitHit = hits.find((h) => h.object.userData.unitId);
      if (unitHit) {
        const uid = unitHit.object.userData.unitId as string;
        onUnitClickRef.current(uid);
        return;
      }

      const tileHit = hits.find((h) => typeof h.object.userData.tileX === 'number');
      if (tileHit) {
        const tx = tileHit.object.userData.tileX as number;
        const tz = tileHit.object.userData.tileZ as number;
        const activeCombat = combatRef.current;
        const activeUnits =
          activeCombat.mode === 'space' ? activeCombat.spaceUnits : activeCombat.boardingUnits;
        const occupant = activeUnits.find((u) => u.hp > 0 && u.x === tx && u.z === tz);
        if (occupant) {
          onUnitClickRef.current(occupant.id);
        } else {
          onTileClickRef.current(tx, tz);
        }
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const onContextRestored = () => setContextLost(false);
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const onResize = () => {
      if (!container) return;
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
    let disposed = false;

    const tick = () => {
      if (disposed) return;
      const dt = Math.min(0.1, clock.getDelta());
      const elapsed = clock.getElapsedTime();
      const bundle = sceneBundleRef.current;

      if (bundle) {
        for (let m = 0; m < bundle.nebulaMats.length; m++) {
          bundle.nebulaMats[m].uniforms.uTime.value = elapsed;
        }

        bundle.unitVisuals.forEach((uv) => {
          uv.root.position.x = THREE.MathUtils.damp(uv.root.position.x, uv.targetPos.x, 11, dt);
          uv.root.position.y = THREE.MathUtils.damp(uv.root.position.y, uv.targetPos.y, 11, dt);
          uv.root.position.z = THREE.MathUtils.damp(uv.root.position.z, uv.targetPos.z, 11, dt);

          let diff = uv.targetRotY - uv.root.rotation.y;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          uv.root.rotation.y += diff * (1 - Math.exp(-11 * dt));

          if (uv.mixer) {
            uv.mixer.update(dt);
          } else if (uv.isSpace) {
            uv.model.position.y = 0.56 + Math.sin(elapsed * 2.1 + uv.targetPos.x) * 0.08;
            const plumes = uv.model.userData.plumes as THREE.Mesh[] | undefined;
            if (plumes) {
              const s = 0.85 + Math.sin(elapsed * 14) * 0.22;
              plumes.forEach((p) => {
                p.scale.z = s;
              });
            }
            const holoRings = uv.model.userData.holoRings as THREE.Mesh[] | undefined;
            if (holoRings) {
              holoRings.forEach((hr, idx) => {
                hr.rotation.z = elapsed * (idx % 2 === 0 ? 1.4 : -1.4);
              });
            }
            const tentacles = uv.model.userData.tentacles as THREE.Group[] | undefined;
            if (tentacles) {
              tentacles.forEach((tc, idx) => {
                tc.rotation.x = Math.sin(elapsed * 1.9 + idx * 0.7) * 0.05;
              });
            }
          } else {
            const pivot = uv.model.userData.bodyPivot as THREE.Object3D | undefined;
            if (pivot) {
              pivot.position.y = Math.sin(elapsed * 3.0 + uv.targetPos.x) * 0.02;
            }
          }

          if (uv.isSpace && uv.mixer) {
            uv.model.position.y = 0.56 + Math.sin(elapsed * 2.1 + uv.targetPos.x) * 0.08;
          }
        });

        for (let i = bundle.activeFxList.length - 1; i >= 0; i--) {
          const fx = bundle.activeFxList[i];
          fx.age += dt;
          const progress = fx.age / fx.duration;
          if (progress >= 1) {
            bundle.fxGroup.remove(fx.mesh);
            disposeObject3D(fx.mesh);
            bundle.activeFxList.splice(i, 1);
          } else {
            fx.mesh.traverse((o) => {
              const mat = (o as THREE.Mesh).material as THREE.MeshBasicMaterial | undefined;
              if (mat && 'opacity' in mat) {
                mat.opacity = Math.max(0, 1 - progress);
              }
            });
          }
        }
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
      disposed = true;
      if (sceneBundleRef.current) {
        sceneBundleRef.current.isDisposed = true;
        sceneBundleRef.current.unitVisuals.forEach((uv) => uv.mixer?.stopAllAction());
      }
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      ro.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      controls.dispose();
      composer.dispose();
      disposeObject3D(scene);
      envMap.dispose();
      renderer.dispose();
      sceneBundleRef.current = null;
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  // Sync 3D Tactical Board, Units, Highlights & FX whenever combat state updates
  useEffect(() => {
    const bundle = sceneBundleRef.current;
    if (!bundle) return;

    const isSpace = combat.mode === 'space';
    const cells = isSpace ? combat.spaceGrid : combat.boardingGrid;
    const units = isSpace ? combat.spaceUnits : combat.boardingUnits;
    const gridW = combat.gridWidth;
    const gridH = combat.gridHeight;
    const modeKey = `${combat.mode}_${gridW}x${gridH}_${cells.length}`;

    if (bundle.builtModeKey !== modeKey) {
      disposeObject3D(bundle.boardGroup);
      bundle.boardGroup.clear();
      bundle.tileVisuals.length = 0;
      bundle.nebulaMats.length = 0;

      bundle.unitVisuals.forEach((uv) => uv.mixer?.stopAllAction());
      disposeObject3D(bundle.unitsGroup);
      bundle.unitsGroup.clear();
      bundle.unitVisuals.clear();

      if (isSpace) {
        bundle.camera.position.set(0, 14.5, 14.8);
      } else {
        bundle.camera.position.set(0, 12.2, 11.8);
      }
      bundle.controls.target.set(0, 0.35, 0);
      bundle.controls.update();

      const tileGeo = createBeveledTacticalTileGeometry(TILE_SIZE * 0.91, 0.14);
      const rimGeo = new THREE.EdgesGeometry(tileGeo);
      const hitGeo = new THREE.PlaneGeometry(TILE_SIZE * 0.95, TILE_SIZE * 0.95);
      hitGeo.rotateX(-Math.PI / 2);

      const deckPbr = isSpace ? null : getDeckGratingPBRSet('#4ade80', bundle.maxAnisotropy);

      cells.forEach((cell, idx) => {
        const pos = gridToWorld(cell.x, cell.z, gridW, gridH);
        const isNebula = cell.kind === 'nebula';
        const isCoverBlock = cell.kind === 'asteroid' || cell.kind === 'bulkhead';

        const baseMat = new THREE.MeshStandardMaterial({
          map: deckPbr?.map ?? null,
          normalMap: deckPbr?.normalMap ?? null,
          roughnessMap: deckPbr?.roughnessMap ?? null,
          metalnessMap: deckPbr?.metalnessMap ?? null,
          color: isNebula
            ? 0x3b0764
            : isCoverBlock
              ? 0x1a2624
              : isSpace
                ? 0x091311
                : 0xd1fae5,
          emissive: isNebula ? 0xa21caf : 0x000000,
          emissiveIntensity: isNebula ? 0.55 : 0,
          roughness: deckPbr ? 1.0 : isSpace ? 0.45 : 0.42,
          metalness: deckPbr ? 1.0 : isSpace ? 0.42 : 0.65,
          transparent: isSpace && cell.kind === 'open',
          opacity: isSpace && cell.kind === 'open' ? 0.52 : 1,
        });

        const tileMesh = new THREE.Mesh(tileGeo, baseMat);
        tileMesh.position.set(pos.x, -0.07, pos.z);
        tileMesh.receiveShadow = true;
        bundle.boardGroup.add(tileMesh);

        const rimMat = new THREE.MeshBasicMaterial({
          color: isNebula ? 0xe879f9 : 0x1e3a33,
          transparent: true,
          opacity: 0.72,
        });
        const rim = new THREE.LineSegments(rimGeo, rimMat);
        rim.position.set(pos.x, -0.06, pos.z);
        bundle.boardGroup.add(rim);

        if (cell.kind === 'asteroid') {
          const ast = createAsteroid3D(idx + 1);
          ast.position.set(pos.x, 0, pos.z);
          bundle.boardGroup.add(ast);
        } else if (cell.kind === 'nebula') {
          const nebMat = createVolumetricNebulaMaterial(0xd946ef, 0x4ade80);
          bundle.nebulaMats.push(nebMat);
          const cloud = new THREE.Mesh(new THREE.IcosahedronGeometry(0.72, 3), nebMat);
          cloud.scale.set(1.12, 0.78, 1.12);
          cloud.position.set(pos.x, 0.6, pos.z);
          bundle.boardGroup.add(cloud);
        } else if (
          cell.kind === 'bulkhead' ||
          cell.kind === 'reactor' ||
          cell.kind === 'console'
        ) {
          const prop = createBoardingProp3D(cell.kind);
          prop.position.set(pos.x, 0, pos.z);
          bundle.boardGroup.add(prop);
          const propMode = modeKey;
          upgradeBoardingPropWithExternalGLB(
            prop,
            cell.kind,
            () => bundle.isDisposed || bundle.builtModeKey !== propMode
          );
        }

        const hitbox = new THREE.Mesh(
          hitGeo,
          new THREE.MeshBasicMaterial({ visible: false })
        );
        hitbox.position.set(pos.x, 0.04, pos.z);
        hitbox.userData = { tileX: cell.x, tileZ: cell.z };
        bundle.boardGroup.add(hitbox);

        bundle.tileVisuals.push({
          x: cell.x,
          z: cell.z,
          kind: cell.kind,
          baseMat,
          rimMat,
          hitbox,
        });
      });

      bundle.builtModeKey = modeKey;
    }

    const activeUnit = units.find((u) => u.id === combat.activeUnitId);
    bundle.tileVisuals.forEach((tv) => {
      const key = `${tv.x},${tv.z}`;
      const isReachable =
        combat.selectedAction === 'move' &&
        activeUnit?.team === 'player' &&
        !activeUnit.hasMoved &&
        reachableTiles.has(key);
      const isActiveTile = activeUnit && activeUnit.x === tv.x && activeUnit.z === tv.z;
      const isNebula = tv.kind === 'nebula';

      if (isActiveTile) {
        tv.baseMat.emissive.setHex(0xf59e0b);
        tv.baseMat.emissiveIntensity = 0.55;
        tv.rimMat.color.setHex(0xfbbf24);
      } else if (isReachable) {
        tv.baseMat.emissive.setHex(0x22c55e);
        tv.baseMat.emissiveIntensity = 0.6;
        tv.rimMat.color.setHex(0x4ade80);
      } else {
        tv.baseMat.emissive.setHex(isNebula ? 0xa21caf : 0x000000);
        tv.baseMat.emissiveIntensity = isNebula ? 0.55 : 0;
        tv.rimMat.color.setHex(isNebula ? 0xe879f9 : 0x1e3a33);
      }
    });

    units.forEach((u: TacticalUnit) => {
      const visualKey = `${combat.mode}_${u.id}`;
      let uv = bundle.unitVisuals.get(visualKey);

      if (!uv) {
        const root = new THREE.Group();
        const isEnemy = u.team === 'enemy';
        const model = isSpace
          ? createShipModel3D(u.shipVariant ?? 'valkyrie_corvette', 0x4ade80, isEnemy)
          : createCrewModel3D(u.role, isEnemy, 0.92);

        if (isSpace) {
          model.scale.multiplyScalar(0.56);
          model.position.y = 0.56;
        } else {
          const contactShadow = createContactShadowPlane(0.54, 0.55);
          contactShadow.position.y = 0.015;
          root.add(contactShadow);
        }
        root.add(model);

        const ringMat = new THREE.MeshBasicMaterial({
          color: isEnemy ? 0xd946ef : 0x4ade80,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.85,
        });
        const ringMesh = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.76, 28), ringMat);
        ringMesh.rotation.x = -Math.PI / 2;
        ringMesh.position.y = 0.05;
        root.add(ringMesh);

        const wedge = new THREE.Mesh(
          new THREE.ConeGeometry(0.16, 0.34, 3),
          new THREE.MeshBasicMaterial({ color: isEnemy ? 0xe879f9 : 0x4ade80 })
        );
        wedge.rotation.x = Math.PI / 2;
        wedge.position.set(0, 0.09, 0.84);
        root.add(wedge);

        const hitbox = new THREE.Mesh(
          new THREE.CylinderGeometry(0.85, 0.85, 1.5, 8),
          new THREE.MeshBasicMaterial({ visible: false })
        );
        hitbox.position.y = 0.75;
        hitbox.userData = { unitId: u.id };
        root.add(hitbox);

        const startPos = gridToWorld(u.x, u.z, gridW, gridH);
        root.position.copy(startPos);
        root.rotation.y = facingToAngle(u.facing);
        bundle.unitsGroup.add(root);

        uv = {
          id: u.id,
          key: visualKey,
          root,
          model,
          ringMesh,
          ringMat,
          hitbox,
          targetPos: startPos.clone(),
          targetRotY: facingToAngle(u.facing),
          isSpace,
          mixer: null,
        };
        bundle.unitVisuals.set(visualKey, uv);

        if (!isSpace) {
          const spawnModeKey = modeKey;
          const unitVisualRef = uv;
          const guard = () =>
            bundle.isDisposed || bundle.builtModeKey !== spawnModeKey;

          upgradeCrewWithExternalGLB(model, u.role, isEnemy, guard).then((mixer) => {
            if (!guard() && mixer) unitVisualRef.mixer = mixer;
          });
        }
      }

      const alive = u.hp > 0;
      uv.root.visible = alive;
      uv.hitbox.visible = alive;
      uv.targetPos.copy(gridToWorld(u.x, u.z, gridW, gridH));
      uv.targetRotY = facingToAngle(u.facing);

      const isActive = u.id === combat.activeUnitId;
      const isAttackable = attackableUnitIds.has(u.id);
      if (isActive) {
        uv.ringMat.color.setHex(0xfbbf24);
        uv.ringMesh.scale.setScalar(1.16);
      } else if (isAttackable) {
        uv.ringMat.color.setHex(0xe879f9);
        uv.ringMesh.scale.setScalar(1.22);
      } else {
        uv.ringMat.color.setHex(u.team === 'enemy' ? 0xc026d3 : 0x22c55e);
        uv.ringMesh.scale.setScalar(1.0);
      }
    });

    bundle.clickables.length = 0;
    bundle.unitVisuals.forEach((uv) => {
      if (uv.root.visible) {
        bundle.clickables.push(uv.hitbox);
      }
    });
    bundle.tileVisuals.forEach((tv) => {
      bundle.clickables.push(tv.hitbox);
    });

    if (combat.lastFx && combat.lastFx.id !== bundle.lastFxId) {
      bundle.lastFxId = combat.lastFx.id;
      const fx = combat.lastFx;
      const from = gridToWorld(fx.fromX, fx.fromZ, gridW, gridH).setY(0.75);
      const to = gridToWorld(fx.toX, fx.toZ, gridW, gridH).setY(0.75);
      const fxColor = new THREE.Color(fx.color);

      if (fx.kind === 'heal') {
        const ring = new THREE.Mesh(
          new THREE.TorusGeometry(0.85, 0.08, 10, 32),
          new THREE.MeshBasicMaterial({
            color: fxColor.multiplyScalar(2.2),
            transparent: true,
            opacity: 1,
            toneMapped: false,
          })
        );
        ring.position.copy(from);
        ring.rotation.x = Math.PI / 2;
        bundle.fxGroup.add(ring);
        bundle.activeFxList.push({ mesh: ring, age: 0, duration: 0.6 });
      } else {
        const dist = from.distanceTo(to);
        if (dist > 0.1) {
          const beamGeo = new THREE.CylinderGeometry(
            fx.kind === 'torpedo' ? 0.12 : 0.05,
            fx.kind === 'torpedo' ? 0.12 : 0.05,
            dist,
            10
          );
          const beamMat = new THREE.MeshBasicMaterial({
            color: fxColor.multiplyScalar(2.4),
            transparent: true,
            opacity: 1,
            toneMapped: false,
          });
          const beam = new THREE.Mesh(beamGeo, beamMat);
          beam.position.copy(from).lerp(to, 0.5);
          _beamDir.copy(to).sub(from).normalize();
          beam.quaternion.setFromUnitVectors(_beamUp, _beamDir);
          bundle.fxGroup.add(beam);
          bundle.activeFxList.push({ mesh: beam, age: 0, duration: 0.45 });
        }
      }
    }
  }, [combat, reachableTiles, attackableUnitIds]);

  if (contextLost) {
    return (
      <div className="w-full h-full flex items-center justify-center bg-[#060A14] text-slate-300 text-xs">
        3D Tactical Viewport recovering context...
      </div>
    );
  }

  return <div ref={mountRef} className="w-full h-full cursor-pointer" />;
}
