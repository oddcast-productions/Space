import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import {
  createAsteroid3D,
  createShipModel3D,
  getShipAccentForHullId,
  getShipVariantForHullId,
} from '../../three/models';
import { createEmissivePlasmaMaterial } from '../../three/pbrMaterials';
import { createPlanet3D, type MoonPivotHandle } from '../../three/planetBuilder';
import {
  createAdaptiveComposer,
  createCosmicSkyboxDome,
  createSolarStar3D,
  createStarfieldPoints,
  createStudioRenderer,
  disposeObject3D,
  scheduleSoftwareFrame,
  setupThreePointSoftboxLighting,
} from '../../three/webglUtils';
import type { GameState } from '../../game/types';

interface GalaxyMap3DCanvasProps {
  state: GameState;
  selectedId: string;
  onSelectSystem: (systemId: string) => void;
}

export function GalaxyMap3DCanvas({
  state,
  selectedId,
  onSelectSystem,
}: GalaxyMap3DCanvasProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const onSelectRef = useRef(onSelectSystem);
  onSelectRef.current = onSelectSystem;
  const selectedIdRef = useRef(selectedId);
  selectedIdRef.current = selectedId;

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(
      48,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.1,
      260
    );
    camera.position.set(0, 26, 28);

    const { renderer, isSoftwareGl, envMap } = createStudioRenderer(container, scene);
    setupThreePointSoftboxLighting(scene, isSoftwareGl, {
      fogDensity: 0.008,
      shadowSpan: 24,
      includeSoftboxes: false,
      rimColor: 0x4ade80,
    });

    const composer = createAdaptiveComposer(renderer, scene, camera, isSoftwareGl, {
      threshold: 0.9,
      strength: 0.44,
      radius: 0.36,
    });

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.07;
    controls.minDistance = 12;
    controls.maxDistance = 54;
    controls.maxPolarAngle = Math.PI * 0.46;

    const skybox = createCosmicSkyboxDome(165, 1.05);
    scene.add(skybox);
    const skyMat = skybox.material as THREE.ShaderMaterial;

    const stars = createStarfieldPoints(780, 110);
    scene.add(stars);

    // Blazing Sector Star + Concentric Orbital Arcs + Asteroid Belt (Image 1 reference)
    const centralStar = createSolarStar3D(1.35);
    centralStar.position.set(0, -3.2, 0);
    scene.add(centralStar);
    const starMat = centralStar.userData.starMat as THREE.ShaderMaterial | undefined;

    const orbitMat = new THREE.MeshBasicMaterial({
      color: 0x4ade80,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
    });
    [6.5, 11.5, 16.8, 22.5].forEach((r, idx) => {
      const arc = new THREE.Mesh(new THREE.TorusGeometry(r, 0.032, 6, 96), orbitMat);
      arc.rotation.x = Math.PI / 2 + (idx % 2 === 0 ? 0.04 : -0.05);
      arc.position.y = -1.6;
      scene.add(arc);
    });

    const asteroidBelt = new THREE.Group();
    asteroidBelt.position.y = -1.5;
    for (let i = 0; i < 18; i++) {
      const ang = (i / 18) * Math.PI * 2;
      const rad = 9.2 + (i % 3) * 0.65;
      const rock = createAsteroid3D(i + 11);
      rock.scale.setScalar(0.28 + (i % 4) * 0.06);
      rock.position.set(Math.cos(ang) * rad, ((i % 3) - 1) * 0.25, Math.sin(ang) * rad);
      asteroidBelt.add(rock);
    }
    scene.add(asteroidBelt);

    const gridHelper = new THREE.GridHelper(54, 18, 0x1e293b, 0x0f172a);
    gridHelper.position.y = -1.85;
    scene.add(gridHelper);

    const coordFor = (x: number, y: number, idx: number) => {
      const wx = (x - 500) * 0.044;
      const wz = (y - 300) * 0.044;
      const wy = Math.sin(idx * 1.7) * 0.9;
      return new THREE.Vector3(wx, wy, wz);
    };

    const nodePositions = new Map<string, THREE.Vector3>();
    state.systemOrder.forEach((sid, idx) => {
      const s = state.systems[sid];
      nodePositions.set(sid, coordFor(s.x, s.y, idx));
    });

    // Warp Lanes (Tubular glowing conduits for active direct lanes)
    const currentSys = state.systems[state.currentSystemId];
    const seen = new Set<string>();
    const activeLaneMat = createEmissivePlasmaMaterial(0x4ade80, 1.85, 0.88);
    const dimLaneMat = new THREE.LineBasicMaterial({
      color: 0x475569,
      transparent: true,
      opacity: 0.36,
    });

    for (const sid of state.systemOrder) {
      const sa = state.systems[sid];
      const pa = nodePositions.get(sid)!;
      for (const nid of sa.neighbors) {
        const key = sid < nid ? `${sid}_${nid}` : `${nid}_${sid}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const pb = nodePositions.get(nid)!;
        const isDirect =
          (sid === currentSys.id && currentSys.neighbors.includes(nid)) ||
          (nid === currentSys.id && currentSys.neighbors.includes(sid));
        if (isDirect) {
          const curve = new THREE.LineCurve3(pa, pb);
          const tube = new THREE.Mesh(
            new THREE.TubeGeometry(curve, 6, 0.055, 6, false),
            activeLaneMat
          );
          scene.add(tube);
        } else {
          const laneGeo = new THREE.BufferGeometry().setFromPoints([pa, pb]);
          scene.add(new THREE.Line(laneGeo, dimLaneMat));
        }
      }
    }

    // 3D System Planets + Contract Beacons + Hitboxes
    const clickables: THREE.Object3D[] = [];
    const activeTargets = new Set(state.activeContracts.map((c) => c.targetSystemId));

    const selectionRing = new THREE.Mesh(
      new THREE.RingGeometry(1.15, 1.38, 32),
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        side: THREE.DoubleSide,
      })
    );
    selectionRing.rotation.x = -Math.PI / 2;
    scene.add(selectionRing);

    const planetHandles: THREE.Group[] = [];

    state.systemOrder.forEach((sid) => {
      const sys = state.systems[sid];
      const f = state.factions[sys.factionId];
      const pos = nodePositions.get(sid)!;
      const isCurrent = sid === state.currentSystemId;

      const group = new THREE.Group();
      group.position.copy(pos);

      const planet = createPlanet3D({
        seed: `${state.seed}_${sid}`,
        economy: sys.economy,
        factionColor: f.color,
        size: isCurrent ? 0.78 : 0.6,
        detailed: false,
        discovered: sys.discovered,
      });
      group.add(planet);
      planetHandles.push(planet);

      if (activeTargets.has(sid)) {
        const beacon = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.28, 0),
          createEmissivePlasmaMaterial(0xf59e0b, 2.2)
        );
        beacon.position.y = 1.38;
        group.add(beacon);
      }

      const hitbox = new THREE.Mesh(
        new THREE.SphereGeometry(1.45, 8, 8),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      hitbox.userData.systemId = sid;
      group.add(hitbox);
      clickables.push(hitbox);

      scene.add(group);
    });

    // Procedural Player Ship Orbiting Current System
    const curPos = nodePositions.get(state.currentSystemId)!;
    const shipVariant = getShipVariantForHullId(state.ship.hullId);
    const shipMarker = createShipModel3D(
      shipVariant,
      getShipAccentForHullId(state.ship.hullId),
      false
    );
    shipMarker.scale.setScalar(0.42);
    shipMarker.position.copy(curPos).add(new THREE.Vector3(1.1, 0.85, 0));
    scene.add(shipMarker);

    controls.target.copy(curPos);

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

      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(clickables, false);
      if (hits.length > 0) {
        const sid = hits[0].object.userData.systemId as string | undefined;
        if (sid) onSelectRef.current(sid);
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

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

      skyMat.uniforms.uTime.value = elapsed;
      if (starMat) starMat.uniforms.uTime.value = elapsed;
      asteroidBelt.rotation.y += dt * 0.06;

      shipMarker.position.x = curPos.x + Math.cos(elapsed * 1.3) * 1.25;
      shipMarker.position.z = curPos.z + Math.sin(elapsed * 1.3) * 1.25;
      shipMarker.position.y = curPos.y + 0.75 + Math.sin(elapsed * 2.1) * 0.1;
      shipMarker.rotation.y = -elapsed * 1.3;

      planetHandles.forEach((pg) => {
        const pm = pg.userData.planetMesh as THREE.Object3D | undefined;
        if (pm) pm.rotation.y += dt * 0.12;
        const moons = pg.userData.moonPivots as MoonPivotHandle[] | undefined;
        if (moons) {
          moons.forEach((m) => {
            m.pivot.rotation.y += dt * m.speed * 1.6;
          });
        }
      });

      const selPos = nodePositions.get(selectedIdRef.current);
      if (selPos) {
        selectionRing.position.copy(selPos);
        selectionRing.position.y += 0.05;
        selectionRing.rotation.z = elapsed * 0.8;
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
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      ro.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      controls.dispose();
      composer.dispose();
      disposeObject3D(scene);
      envMap.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [state.seed, state.currentSystemId, state.systemOrder.length]);

  return <div ref={mountRef} className="w-full h-full cursor-grab active:cursor-grabbing" />;
}
