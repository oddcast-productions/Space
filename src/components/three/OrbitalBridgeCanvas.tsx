import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import {
  createShipModel3D,
  createStarportModel3D,
  getShipAccentForHullId,
  getShipVariantForHullId,
} from '../../three/models';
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
import type { EconomyType } from '../../game/types';

interface OrbitalBridgeCanvasProps {
  hullId: string;
  economy: EconomyType;
  factionColor: string;
  fallbackImg: string;
  planetSeed?: string;
}

export function OrbitalBridgeCanvas({
  hullId,
  economy,
  factionColor,
  fallbackImg,
  planetSeed,
}: OrbitalBridgeCanvasProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [contextLost, setContextLost] = useState(false);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(
      46,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.1,
      200
    );
    camera.position.set(6.5, 4.2, 9.2);

    const { renderer, isSoftwareGl, envMap } = createStudioRenderer(container, scene);
    setupThreePointSoftboxLighting(scene, isSoftwareGl, {
      fogDensity: 0.014,
      shadowSpan: 11,
      rimColor: new THREE.Color(factionColor).getHex(),
      softboxScale: 1.15,
    });

    const composer = createAdaptiveComposer(renderer, scene, camera, isSoftwareGl, {
      threshold: 0.9,
      strength: 0.42,
      radius: 0.36,
    });

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.enablePan = false;
    controls.minDistance = 5;
    controls.maxDistance = 18;
    controls.target.set(0, 0.2, 0);

    const skybox = createCosmicSkyboxDome(145, 0.96);
    scene.add(skybox);
    const skyMat = skybox.material as THREE.ShaderMaterial;

    const distantStar = createSolarStar3D(2.1);
    distantStar.position.set(26, 12, -52);
    scene.add(distantStar);
    const distantStarMat = distantStar.userData.starMat as THREE.ShaderMaterial | undefined;

    const stars = createStarfieldPoints(560, 80);
    scene.add(stars);

    // Background Procedural PBR Planet with Normal Maps, Ocean Specularity, Clouds, Rings & Moons
    const planetGroup = createPlanet3D({
      seed: planetSeed ?? `${economy}_${factionColor}`,
      economy,
      factionColor,
      size: 8.6,
      detailed: true,
      discovered: true,
    });
    planetGroup.position.set(-14.5, -5.5, -25);
    scene.add(planetGroup);

    // 3D Procedural Lathe & Spline Starport
    const starport = createStarportModel3D(economy, factionColor);
    starport.position.set(-2.4, 0, -2.2);
    scene.add(starport);

    // 3D Procedural Lofted & Aerofoil Player Ship
    const variant = getShipVariantForHullId(hullId);
    const accent = getShipAccentForHullId(hullId);
    const ship = createShipModel3D(variant, accent, false);
    ship.position.set(2.8, 0.25, 2.2);
    ship.rotation.y = -Math.PI * 0.32;
    scene.add(ship);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    let disposed = false;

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

    const tick = () => {
      if (disposed) return;
      const dt = Math.min(0.1, clock.getDelta());
      const elapsed = clock.getElapsedTime();

      skyMat.uniforms.uTime.value = elapsed;
      if (distantStarMat) distantStarMat.uniforms.uTime.value = elapsed;

      const station = starport.userData.station as THREE.Object3D | undefined;
      if (station) station.rotation.y += dt * 0.14;

      ship.position.y = 0.25 + Math.sin(elapsed * 1.4) * 0.12;
      ship.rotation.z = Math.sin(elapsed * 0.9) * 0.04;

      const plumes = ship.userData.plumes as THREE.Mesh[] | undefined;
      if (plumes) {
        const s = 0.85 + Math.sin(elapsed * 14) * 0.22;
        plumes.forEach((p) => {
          p.scale.z = s;
        });
      }

      const holoRings = ship.userData.holoRings as THREE.Mesh[] | undefined;
      if (holoRings) {
        holoRings.forEach((hr, idx) => {
          hr.rotation.z = elapsed * (idx % 2 === 0 ? 1.4 : -1.4);
        });
      }

      const tentacles = ship.userData.tentacles as THREE.Group[] | undefined;
      if (tentacles) {
        tentacles.forEach((tc, idx) => {
          tc.rotation.x = Math.sin(elapsed * 1.9 + idx * 0.7) * 0.045;
          tc.rotation.y = Math.cos(elapsed * 1.5 + idx * 0.9) * 0.04;
        });
      }

      const planetMesh = planetGroup.userData.planetMesh as THREE.Object3D | undefined;
      if (planetMesh) planetMesh.rotation.y += dt * 0.032;

      const cloudMesh = planetGroup.userData.cloudMesh as THREE.Object3D | undefined;
      if (cloudMesh) cloudMesh.rotation.y += dt * 0.048;

      const moons = planetGroup.userData.moonPivots as MoonPivotHandle[] | undefined;
      if (moons) {
        moons.forEach((m) => {
          m.pivot.rotation.y += dt * m.speed;
        });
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
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      controls.dispose();
      composer.dispose();
      disposeObject3D(scene);
      envMap.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [hullId, economy, factionColor, planetSeed]);

  if (contextLost) {
    return (
      <img
        src={fallbackImg}
        alt="Orbital starport fallback"
        referrerPolicy="no-referrer"
        className="w-full h-full object-cover"
      />
    );
  }

  return <div ref={mountRef} className="w-full h-full cursor-grab active:cursor-grabbing" />;
}
