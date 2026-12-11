import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import {
  createShipModel3D,
  getShipAccentForHullId,
  getShipVariantForHullId,
} from '../../three/models';
import {
  createBrushedAlloyMaterial,
  createEmissivePlasmaMaterial,
} from '../../three/pbrMaterials';
import { createSplineConduitGeometry } from '../../three/proceduralGeometry';
import {
  createAdaptiveComposer,
  createContactShadowPlane,
  createCosmicSkyboxDome,
  createStarfieldPoints,
  createStudioRenderer,
  disposeObject3D,
  scheduleSoftwareFrame,
  setupThreePointSoftboxLighting,
} from '../../three/webglUtils';

interface ShipDrydockCanvasProps {
  hullId: string;
}

export function ShipDrydockCanvas({ hullId }: ShipDrydockCanvasProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(
      44,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.1,
      100
    );
    camera.position.set(3.4, 2.3, 4.1);

    const { renderer, isSoftwareGl, envMap } = createStudioRenderer(container, scene);
    const accent = getShipAccentForHullId(hullId);

    setupThreePointSoftboxLighting(scene, isSoftwareGl, {
      fogDensity: 0.018,
      shadowSpan: 6.5,
      rimColor: accent,
      softboxScale: 0.85,
    });

    const composer = createAdaptiveComposer(renderer, scene, camera, isSoftwareGl, {
      threshold: 0.9,
      strength: 0.4,
      radius: 0.36,
    });

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.enablePan = false;
    controls.minDistance = 2.8;
    controls.maxDistance = 8.5;

    scene.add(createCosmicSkyboxDome(105, 0.85));
    scene.add(createStarfieldPoints(280, 45));

    // Drydock Telemetry Cradle + Spline Gantry Arches
    const cradleMetal = createBrushedAlloyMaterial(0x334155, 0.3, 0.86);
    const cradleGlow = createEmissivePlasmaMaterial(accent, 2.25);

    const cradleRing = new THREE.Mesh(new THREE.TorusGeometry(2.15, 0.06, 12, 56), cradleMetal);
    cradleRing.rotation.x = Math.PI / 2;
    cradleRing.position.y = -0.68;
    cradleRing.receiveShadow = true;
    scene.add(cradleRing);

    const holoRing = new THREE.Mesh(new THREE.TorusGeometry(2.02, 0.024, 8, 56), cradleGlow);
    holoRing.rotation.x = Math.PI / 2;
    holoRing.position.y = -0.64;
    scene.add(holoRing);

    [-1, 1].forEach((side) => {
      const gantryArch = new THREE.Mesh(
        createSplineConduitGeometry(
          [
            [side * 2.1, -0.68, -1.2],
            [side * 2.38, 0.25, -0.4],
            [side * 2.15, 0.95, 0.7],
          ],
          0.038,
          24
        ),
        cradleMetal
      );
      scene.add(gantryArch);
    });

    const shadowPlane = createContactShadowPlane(1.75, 0.42);
    shadowPlane.position.y = -0.68;
    scene.add(shadowPlane);

    const variant = getShipVariantForHullId(hullId);
    const ship = createShipModel3D(variant, accent, false);
    if (variant === 'void_leviathan') {
      camera.position.set(4.1, 2.6, 4.9);
    }
    scene.add(ship);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    let disposed = false;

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

      ship.rotation.y += dt * 0.35;
      ship.position.y = Math.sin(elapsed * 1.4) * 0.07;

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
          tc.rotation.x = Math.sin(elapsed * 1.9 + idx * 0.7) * 0.05;
          tc.rotation.y = Math.cos(elapsed * 1.5 + idx * 0.9) * 0.04;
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
      controls.dispose();
      composer.dispose();
      disposeObject3D(scene);
      envMap.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [hullId]);

  return <div ref={mountRef} className="w-full h-full cursor-grab active:cursor-grabbing" />;
}
