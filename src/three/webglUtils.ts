import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import {
  createCosmicSkyboxMaterial,
  createSolarCoronaMaterial,
  createSolarStarMaterial,
} from './pbrMaterials';

let cachedSoftwareGl: boolean | null = null;
let rectAreaLibInitialized = false;

export function detectSoftwareWebGL(): boolean {
  if (cachedSoftwareGl !== null) return cachedSoftwareGl;
  if (typeof document === 'undefined') return false;
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) {
      cachedSoftwareGl = true;
      return true;
    }
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    cachedSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    cachedSoftwareGl = true;
  }
  return cachedSoftwareGl;
}

export interface StudioRendererBundle {
  renderer: THREE.WebGLRenderer;
  isSoftwareGl: boolean;
  envMap: THREE.Texture;
}

export function createStudioRenderer(
  container: HTMLElement,
  scene: THREE.Scene
): StudioRendererBundle {
  const isSoftwareGl = detectSoftwareWebGL();
  const width = Math.max(1, container.clientWidth);
  const height = Math.max(1, container.clientHeight);

  const renderer = new THREE.WebGLRenderer({
    antialias: !isSoftwareGl,
    powerPreference: 'high-performance',
    alpha: false,
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(width, height);
  renderer.shadowMap.enabled = !isSoftwareGl;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';

  container.appendChild(renderer.domElement);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envMap = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envMap;
  pmrem.dispose();

  return { renderer, isSoftwareGl, envMap };
}

export interface ThreePointRigOptions {
  fogDensity?: number;
  shadowSpan?: number;
  keyPosition?: [number, number, number];
  rimColor?: number;
  softboxScale?: number;
  includeSoftboxes?: boolean;
}

/**
 * Calibrated Three-Point Studio + Space Lighting Rig:
 * 1. Warm key directional light with tight shadow frustum & clean bias
 * 2. Cool sky/ground hemisphere + opposing soft fill light
 * 3. Sharp cyan/magenta rim lights to separate silhouettes from deep space
 * 4. Studio RectAreaLight softboxes on hardware WebGL for crisp metallic specular strips
 */
export function setupThreePointSoftboxLighting(
  scene: THREE.Scene,
  isSoftwareGl: boolean,
  options: ThreePointRigOptions = {}
): void {
  const {
    fogDensity = 0.015,
    shadowSpan = 12,
    keyPosition = [11, 16, 10],
    rimColor = 0x4ade80,
    softboxScale = 1,
    includeSoftboxes = true,
  } = options;

  scene.background = new THREE.Color(0x050809);
  scene.fog = new THREE.FogExp2(0x050809, fogDensity);

  // 1. Key Light (Warm tungsten-daylight, casts shadows on GPU)
  const keyLight = new THREE.DirectionalLight(0xfff1dc, 2.35);
  keyLight.position.set(keyPosition[0], keyPosition[1], keyPosition[2]);
  if (!isSoftwareGl) {
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.width = 2048;
    keyLight.shadow.mapSize.height = 2048;
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 55;
    keyLight.shadow.camera.left = -shadowSpan;
    keyLight.shadow.camera.right = shadowSpan;
    keyLight.shadow.camera.top = shadowSpan;
    keyLight.shadow.camera.bottom = -shadowSpan;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
  }
  scene.add(keyLight);

  // 2. Soft Fill (Emerald-slate hemisphere + subtle counter-fill directional)
  const hemi = new THREE.HemisphereLight(0x4ade80, 0x1a0e24, 0.78);
  scene.add(hemi);

  const fillLight = new THREE.DirectionalLight(0xa7f3d0, 0.58);
  fillLight.position.set(-10, 5, 11);
  scene.add(fillLight);

  // 3. Rim Backlights (Separates hull & armor silhouettes from obsidian void)
  const primaryRim = new THREE.DirectionalLight(rimColor, 1.55);
  primaryRim.position.set(-12, 7, -13);
  scene.add(primaryRim);

  const counterRim = new THREE.DirectionalLight(0xd946ef, 0.92);
  counterRim.position.set(11, -3, -11);
  scene.add(counterRim);

  // 4. Studio RectAreaLight Softboxes (Hardware WebGL)
  if (!isSoftwareGl && includeSoftboxes) {
    if (!rectAreaLibInitialized) {
      RectAreaLightUniformsLib.init();
      rectAreaLibInitialized = true;
    }

    const overheadSoftbox = new THREE.RectAreaLight(
      0xdcfce7,
      3.6,
      6.5 * softboxScale,
      3.5 * softboxScale
    );
    overheadSoftbox.position.set(0, 7.5 * softboxScale, 4.2 * softboxScale);
    overheadSoftbox.lookAt(0, 0, 0);
    scene.add(overheadSoftbox);

    const sideSoftbox = new THREE.RectAreaLight(
      rimColor,
      3.2,
      5.0 * softboxScale,
      2.6 * softboxScale
    );
    sideSoftbox.position.set(-6.5 * softboxScale, 2.8 * softboxScale, -3.8 * softboxScale);
    sideSoftbox.lookAt(0, 0.5, 0);
    scene.add(sideSoftbox);
  }
}

export function setupNeonSpaceLighting(
  scene: THREE.Scene,
  isSoftwareGl: boolean,
  fogDensity = 0.018
): void {
  setupThreePointSoftboxLighting(scene, isSoftwareGl, { fogDensity });
}

export interface AdaptiveComposerBundle {
  render: () => void;
  setSize: (width: number, height: number) => void;
  dispose: () => void;
}

export interface BloomOptions {
  threshold?: number;
  strength?: number;
  radius?: number;
}

/**
 * Adaptive Post-Processing Pipeline:
 * Uses EffectComposer + RenderPass + calibrated UnrealBloomPass + OutputPass on hardware GPUs,
 * while rendering directly to the WebGLRenderer on software WebGL for responsive framerates.
 */
export function createAdaptiveComposer(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  isSoftwareGl: boolean,
  bloomOptions: BloomOptions = {}
): AdaptiveComposerBundle {
  if (isSoftwareGl) {
    return {
      render: () => renderer.render(scene, camera),
      setSize: (w: number, h: number) => renderer.setSize(w, h),
      dispose: () => {
        /* Direct renderer requires no composer cleanup */
      },
    };
  }

  const size = new THREE.Vector2();
  renderer.getSize(size);
  const w = Math.max(1, size.x);
  const h = Math.max(1, size.y);

  const composer = new EffectComposer(renderer);
  composer.setPixelRatio(renderer.getPixelRatio());
  composer.setSize(w, h);

  const renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);

  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(w, h),
    bloomOptions.strength ?? 0.42,
    bloomOptions.radius ?? 0.36,
    bloomOptions.threshold ?? 0.9
  );
  composer.addPass(bloomPass);

  const outputPass = new OutputPass();
  composer.addPass(outputPass);

  return {
    render: () => composer.render(),
    setSize: (nw: number, nh: number) => {
      const sw = Math.max(1, nw);
      const sh = Math.max(1, nh);
      renderer.setSize(sw, sh);
      composer.setSize(sw, sh);
      bloomPass.resolution.set(sw, sh);
    },
    dispose: () => {
      bloomPass.dispose();
      outputPass.dispose();
      composer.dispose();
    },
  };
}

let cachedContactTex: THREE.CanvasTexture | null = null;

/**
 * Creates a soft radial contact shadow decal plane to ground characters and props.
 */
export function createContactShadowPlane(radius = 0.85, opacity = 0.56): THREE.Mesh {
  if (!cachedContactTex) {
    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const grad = ctx.createRadialGradient(
        size / 2,
        size / 2,
        size * 0.06,
        size / 2,
        size / 2,
        size * 0.48
      );
      grad.addColorStop(0, 'rgba(2, 6, 18, 0.92)');
      grad.addColorStop(0.55, 'rgba(2, 6, 18, 0.42)');
      grad.addColorStop(1, 'rgba(2, 6, 18, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);
    }
    cachedContactTex = new THREE.CanvasTexture(canvas);
  }

  const geo = new THREE.PlaneGeometry(radius * 2, radius * 2);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({
    map: cachedContactTex,
    transparent: true,
    opacity,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = 0.014;
  return mesh;
}

export function createStarfieldPoints(count = 650, radius = 95): THREE.Points {
  const geo = new THREE.BufferGeometry();
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const c = new THREE.Color();

  for (let i = 0; i < count; i++) {
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(2 * Math.random() - 1);
    const r = radius * (0.45 + Math.random() * 0.55);

    positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    positions[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
    positions[i * 3 + 2] = r * Math.cos(phi);

    const tintPick = i % 5;
    if (tintPick === 0) c.setHex(0x86efac);
    else if (tintPick === 1) c.setHex(0xfde68a);
    else if (tintPick === 2) c.setHex(0xf0abfc);
    else c.setHex(0xe2e8f0);

    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }

  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const mat = new THREE.PointsMaterial({
    size: 0.42,
    vertexColors: true,
    transparent: true,
    opacity: 0.85,
    sizeAttenuation: true,
  });

  return new THREE.Points(geo, mat);
}

/**
 * Inverted 3D cosmic nebula, distant spiral galaxy & starfield dome matching deep space vista.
 */
export function createCosmicSkyboxDome(radius = 135, intensity = 1.0): THREE.Mesh {
  const geo = new THREE.SphereGeometry(radius, 36, 24);
  const mat = createCosmicSkyboxMaterial(intensity);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  return mesh;
}

/**
 * Blazing convective solar star + additive plasma corona + warm point illumination.
 */
export function createSolarStar3D(radius = 1.45): THREE.Group {
  const group = new THREE.Group();
  const coreMat = createSolarStarMaterial();
  const core = new THREE.Mesh(new THREE.SphereGeometry(radius, 32, 32), coreMat);
  group.add(core);

  const corona = new THREE.Mesh(
    new THREE.SphereGeometry(radius * 1.48, 28, 28),
    createSolarCoronaMaterial()
  );
  group.add(corona);

  const starLight = new THREE.PointLight(0xffd27d, 4.5, 65, 1.2);
  group.add(starLight);

  group.userData.starMat = coreMat;
  return group;
}

export function createCyberDeckTexture(
  renderer: THREE.WebGLRenderer,
  accentHex = '#4ade80'
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#090e10';
    ctx.fillRect(0, 0, 256, 256);

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
    ctx.lineWidth = 2;
    ctx.strokeRect(4, 4, 248, 248);

    ctx.strokeStyle = accentHex;
    ctx.globalAlpha = 0.28;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(18, 18, 220, 220);

    ctx.globalAlpha = 0.12;
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(42, 42, 172, 172);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return tex;
}

export function disposeObject3D(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const disposables = obj.userData?.disposables as THREE.Texture[] | undefined;
    if (Array.isArray(disposables)) {
      disposables.forEach((t) => t.dispose());
    }
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) {
      mesh.geometry.dispose();
    }
    if (mesh.material) {
      if (Array.isArray(mesh.material)) {
        mesh.material.forEach((m) => m.dispose());
      } else {
        mesh.material.dispose();
      }
    }
  });
}

export function scheduleSoftwareFrame(
  renderer: THREE.WebGLRenderer,
  cb: () => void,
  setTimer: (id: number) => void
): void {
  const gl = renderer.getContext() as WebGL2RenderingContext;
  if (!gl || typeof gl.fenceSync !== 'function') {
    setTimer(window.setTimeout(cb, 80));
    return;
  }
  const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  gl.flush();
  const poll = () => {
    const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
    if (state === gl.UNSIGNALED) {
      setTimer(window.setTimeout(poll, 5));
    } else {
      if (sync) gl.deleteSync(sync);
      setTimer(window.setTimeout(cb, 80));
    }
  };
  setTimer(window.setTimeout(poll, 5));
}
