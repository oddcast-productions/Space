import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createCrewModel3D, ROLE_COLORS, upgradeCrewWithExternalGLB } from '../../three/models';
import {
  createBrushedAlloyMaterial,
  createEmissivePlasmaMaterial,
} from '../../three/pbrMaterials';
import { createTurnedPedestalGeometry } from '../../three/proceduralGeometry';
import {
  createAdaptiveComposer,
  createContactShadowPlane,
  createStudioRenderer,
  disposeObject3D,
  scheduleSoftwareFrame,
  setupThreePointSoftboxLighting,
} from '../../three/webglUtils';
import type { CrewRole } from '../../game/types';

interface CrewTurntableCanvasProps {
  role: CrewRole;
  name: string;
}

export function CrewTurntableCanvas({ role, name }: CrewTurntableCanvasProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(
      40,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.1,
      80
    );
    camera.position.set(0, 1.85, 3.6);

    const roleColor = ROLE_COLORS[role] ?? 0x06b6d4;
    const { renderer, isSoftwareGl, envMap } = createStudioRenderer(container, scene);
    setupThreePointSoftboxLighting(scene, isSoftwareGl, {
      fogDensity: 0.025,
      shadowSpan: 3.8,
      keyPosition: [6, 10, 7],
      rimColor: roleColor,
      softboxScale: 0.72,
    });

    const composer = createAdaptiveComposer(renderer, scene, camera, isSoftwareGl, {
      threshold: 0.9,
      strength: 0.38,
      radius: 0.34,
    });

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.enablePan = false;
    controls.minDistance = 2.4;
    controls.maxDistance = 6.2;
    controls.target.set(0, 0.95, 0);

    // Turned Lathe Holographic Turntable Pedestal
    const pedestal = new THREE.Mesh(
      createTurnedPedestalGeometry(1.16, 0.24, 36),
      createBrushedAlloyMaterial(0x1e293b, 0.32, 0.86)
    );
    pedestal.receiveShadow = true;
    scene.add(pedestal);

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(1.06, 0.026, 10, 48),
      createEmissivePlasmaMaterial(roleColor, 2.3)
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.008;
    scene.add(ring);

    const studioHalo = new THREE.Mesh(
      new THREE.TorusGeometry(1.38, 0.018, 8, 56),
      createEmissivePlasmaMaterial(roleColor, 1.85, 0.72)
    );
    studioHalo.position.set(0, 1.18, -0.85);
    scene.add(studioHalo);

    const contactShadow = createContactShadowPlane(0.65, 0.6);
    contactShadow.position.y = 0.012;
    scene.add(contactShadow);

    const charModel = createCrewModel3D(role, false, 1.15);
    scene.add(charModel);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    let disposed = false;
    let activeMixer: THREE.AnimationMixer | null = null;

    upgradeCrewWithExternalGLB(charModel, role, false, () => disposed).then((mixer) => {
      if (!disposed && mixer) {
        activeMixer = mixer;
      }
    });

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

      charModel.rotation.y += dt * 0.45;
      if (activeMixer) {
        activeMixer.update(dt);
      } else {
        const pivot = charModel.userData.bodyPivot as THREE.Object3D | undefined;
        if (pivot) {
          pivot.position.y = Math.sin(elapsed * 2.1) * 0.025;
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
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      ro.disconnect();
      controls.dispose();
      composer.dispose();
      activeMixer?.stopAllAction();
      disposeObject3D(scene);
      envMap.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [role, name]);

  return <div ref={mountRef} className="w-full h-full cursor-grab active:cursor-grabbing" />;
}
