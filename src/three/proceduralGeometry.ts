import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Normalizes UV coordinates if missing, computes smooth vertex normals,
 * and computes MikkTSpace/tangent attributes for normal & anisotropic PBR maps.
 */
export function finalizeProceduralGeometry(
  geo: THREE.BufferGeometry,
  weldVertices = false
): THREE.BufferGeometry {
  let out = geo;
  if (weldVertices) {
    out = mergeVertices(geo, 1e-4);
    if (out !== geo) geo.dispose();
  }
  if (!out.attributes.normal) {
    out.computeVertexNormals();
  }
  if (out.index && out.attributes.uv && out.attributes.normal) {
    try {
      out.computeTangents();
    } catch {
      // Safe fallback if degenerate UV patch occurs on tiny cap
    }
  }
  out.computeBoundingBox();
  out.computeBoundingSphere();
  return out;
}

export interface FuselageStation {
  z: number;
  rx: number;
  ryTop: number;
  ryBottom: number;
  yOffset?: number;
  /** 0 = smooth ellipse, >0 sharpens lateral hull chines */
  chinePinch?: number;
}

/**
 * Generates a continuous multi-station lofted starship hull along +Z (forward)
 * with curved dorsal deck, ventral keel, lateral chines, and closed bow/stern caps.
 */
export function createLoftedFuselageGeometry(
  stations: FuselageStation[],
  radialSegments = 20
): THREE.BufferGeometry {
  const segs = Math.max(8, radialSegments);
  const ringStride = segs + 1;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const zMin = stations[0].z;
  const zMax = stations[stations.length - 1].z;
  const zSpan = Math.max(0.001, zMax - zMin);

  // Sample cross-section ring per station
  for (let s = 0; s < stations.length; s++) {
    const st = stations[s];
    const yOff = st.yOffset ?? 0;
    const pinch = st.chinePinch ?? 0.25;
    const v = (st.z - zMin) / zSpan;

    for (let j = 0; j <= segs; j++) {
      const u = j / segs;
      const theta = u * Math.PI * 2;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);

      // Asymmetric dorsal vs ventral profile + chine sharpening at equator
      const ry = sinT >= 0 ? st.ryTop : st.ryBottom;
      const chineFactor = 1 + pinch * Math.pow(Math.abs(cosT), 3) * (1 - Math.abs(sinT));
      const x = cosT * st.rx * chineFactor;
      const y = yOff + sinT * ry * (1 - pinch * 0.22 * Math.abs(cosT));

      positions.push(x, y, st.z);
      uvs.push(u * 2.0, v * 2.5);
    }
  }

  // Connect adjacent rings with outward CCW winding
  // Note: theta=0 is +X, theta=PI/2 is +Y, and station s+1 has larger +Z.
  // For outward normal at theta=0 (+X): (p(s, j+1) - p(s, j)) is +Y, (p(s+1, j) - p(s, j)) is +Z.
  // (+Y) x (+Z) = (+X)! So triangle (a, b, d) where a=(s,j), b=(s,j+1), d=(s+1,j) has outward normal!
  for (let s = 0; s < stations.length - 1; s++) {
    const rowA = s * ringStride;
    const rowB = (s + 1) * ringStride;
    for (let j = 0; j < segs; j++) {
      const a = rowA + j;
      const b = rowA + j + 1;
      const c = rowB + j + 1;
      const d = rowB + j;

      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  // Stern cap (-Z outward normal)
  const stern = stations[0];
  const sternCenterIdx = positions.length / 3;
  positions.push(0, stern.yOffset ?? 0, stern.z);
  uvs.push(0.5, 0);
  for (let j = 0; j < segs; j++) {
    // Clockwise from +Z view = outward -Z normal
    indices.push(sternCenterIdx, j + 1, j);
  }

  // Bow cap (+Z outward normal)
  const bow = stations[stations.length - 1];
  const bowCenterIdx = positions.length / 3;
  const bowRow = (stations.length - 1) * ringStride;
  positions.push(0, bow.yOffset ?? 0, bow.z);
  uvs.push(0.5, 1);
  for (let j = 0; j < segs; j++) {
    indices.push(bowCenterIdx, bowRow + j, bowRow + j + 1);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return finalizeProceduralGeometry(geo, false);
}

/**
 * Generates a swept, cambered aerofoil starfighter/frigate wing on side (+1 starboard or -1 port).
 * Root starts near x=0, spans outward along `side * span` with sweep along Z and dihedral along Y.
 */
export function createSweptAerofoilGeometry(options: {
  span: number;
  rootChord: number;
  tipChord: number;
  sweepZ: number;
  dihedralY: number;
  rootThickness?: number;
  tipThickness?: number;
  side?: 1 | -1;
  ribs?: number;
}): THREE.BufferGeometry {
  const {
    span,
    rootChord,
    tipChord,
    sweepZ,
    dihedralY,
    rootThickness = 0.11,
    tipThickness = 0.045,
    side = 1,
    ribs = 5,
  } = options;

  // Normalized 2D airfoil loop (x_local in [-0.5, 0.5] along chord Z, y_local thickness)
  // Ordered CCW in (Z, Y) plane: leading edge (+0.5), upper camber, trailing (-0.5), lower camber
  const profileSamples = 16;
  const ringStride = profileSamples + 1;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let r = 0; r <= ribs; r++) {
    const t = r / ribs;
    const x = side * t * span;
    const yCenter = t * dihedralY;
    const zCenter = t * sweepZ;
    const chord = THREE.MathUtils.lerp(rootChord, tipChord, t);
    const thick = THREE.MathUtils.lerp(rootThickness, tipThickness, t);

    for (let j = 0; j <= profileSamples; j++) {
      const u = j / profileSamples;
      const angle = u * Math.PI * 2;
      // NACA-inspired teardrop foil: rounded leading edge at +Z, tapered trailing edge at -Z
      const chordPos = Math.cos(angle) * 0.5; // +0.5 leading, -0.5 trailing
      const xt = 0.5 - chordPos; // 0 at leading, 1 at trailing
      const halfThick =
        thick *
        1.45 *
        (0.2969 * Math.sqrt(Math.max(0.0001, xt)) -
          0.126 * xt -
          0.3516 * xt * xt +
          0.2843 * xt * xt * xt -
          0.1015 * xt * xt * xt * xt);
      const camber = 0.14 * thick * Math.sin(xt * Math.PI);
      const sinSign = Math.sin(angle) >= 0 ? 1 : -1;

      const py = yCenter + camber + sinSign * halfThick;
      const pz = zCenter + chordPos * chord;

      positions.push(x, py, pz);
      uvs.push(t * 2, u * 2);
    }
  }

  for (let r = 0; r < ribs; r++) {
    const rowA = r * ringStride;
    const rowB = (r + 1) * ringStride;
    for (let j = 0; j < profileSamples; j++) {
      const a = rowA + j;
      const b = rowA + j + 1;
      const c = rowB + j + 1;
      const d = rowB + j;

      if (side > 0) {
        indices.push(a, d, b);
        indices.push(b, d, c);
      } else {
        indices.push(a, b, d);
        indices.push(b, c, d);
      }
    }
  }

  // Root & tip caps
  const rootCenter = positions.length / 3;
  positions.push(0, 0, 0);
  uvs.push(0, 0.5);
  for (let j = 0; j < profileSamples; j++) {
    if (side > 0) indices.push(rootCenter, j, j + 1);
    else indices.push(rootCenter, j + 1, j);
  }

  const tipCenter = positions.length / 3;
  const tipRow = ribs * ringStride;
  positions.push(side * span, dihedralY, sweepZ);
  uvs.push(1, 0.5);
  for (let j = 0; j < profileSamples; j++) {
    if (side > 0) indices.push(tipCenter, tipRow + j + 1, tipRow + j);
    else indices.push(tipCenter, tipRow + j, tipRow + j + 1);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return finalizeProceduralGeometry(geo, false);
}

/**
 * Multi-stage turned LatheGeometry thruster nacelle & exhaust bell oriented along -Z exhaust.
 */
export function createLatheEngineBellGeometry(
  radius = 0.2,
  length = 0.55,
  segments = 24
): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.001, -length * 0.16), // Inner throat bulkhead center
    new THREE.Vector2(radius * 0.62, -length * 0.16), // Inner throat edge
    new THREE.Vector2(radius * 1.12, -length * 0.5), // Inner nozzle cone -> bell lip
    new THREE.Vector2(radius * 1.24, -length * 0.5), // Bell rim lip
    new THREE.Vector2(radius * 1.04, -length * 0.3), // Expanding parabolic bell outer
    new THREE.Vector2(radius * 0.72, -length * 0.1), // Pinched combustion throat
    new THREE.Vector2(radius * 0.96, length * 0.02), // Cooling fin ridge
    new THREE.Vector2(radius * 0.88, length * 0.12), // Cooling groove
    new THREE.Vector2(radius * 1.05, length * 0.16), // Outer jacket
    new THREE.Vector2(radius * 1.05, length * 0.36), // Forward housing
    new THREE.Vector2(radius * 0.85, length * 0.5), // Mounting collar
    new THREE.Vector2(0.001, length * 0.5), // Forward cap
  ];
  const geo = new THREE.LatheGeometry(pts, segments);
  // Lathe revolves around +Y; rotate +X by PI/2 so forward is +Z and exhaust bell opens toward -Z
  geo.rotateX(Math.PI / 2);
  geo.computeVertexNormals();
  return finalizeProceduralGeometry(geo, false);
}

/**
 * Turned stepped orbital citadel core spire via LatheGeometry.
 */
export function createLatheStationSpireGeometry(
  scale = 1,
  segments = 28
): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.001, -2.7 * scale),
    new THREE.Vector2(0.28 * scale, -2.7 * scale),
    new THREE.Vector2(0.46 * scale, -2.1 * scale),
    new THREE.Vector2(0.36 * scale, -1.75 * scale),
    new THREE.Vector2(0.76 * scale, -1.2 * scale),
    new THREE.Vector2(0.88 * scale, -0.65 * scale),
    new THREE.Vector2(0.68 * scale, -0.45 * scale),
    new THREE.Vector2(0.98 * scale, -0.2 * scale),
    new THREE.Vector2(1.04 * scale, 0.0 * scale),
    new THREE.Vector2(0.98 * scale, 0.2 * scale),
    new THREE.Vector2(0.64 * scale, 0.48 * scale),
    new THREE.Vector2(0.82 * scale, 0.85 * scale),
    new THREE.Vector2(0.58 * scale, 1.32 * scale),
    new THREE.Vector2(0.34 * scale, 1.78 * scale),
    new THREE.Vector2(0.22 * scale, 2.35 * scale),
    new THREE.Vector2(0.06 * scale, 2.95 * scale),
    new THREE.Vector2(0.001, 2.95 * scale),
  ];
  const geo = new THREE.LatheGeometry(pts, segments);
  geo.computeVertexNormals();
  return finalizeProceduralGeometry(geo, false);
}

/**
 * Smooth spline conduit / truss tube along CatmullRomCurve3.
 */
export function createSplineConduitGeometry(
  points: [number, number, number][],
  radius = 0.032,
  tubularSegments = 28,
  radialSegments = 8
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(
    points.map(([x, y, z]) => new THREE.Vector3(x, y, z)),
    false,
    'catmullrom',
    0.4
  );
  const geo = new THREE.TubeGeometry(curve, tubularSegments, radius, radialSegments, false);
  return finalizeProceduralGeometry(geo, false);
}

/**
 * Sculpted faceted cockpit canopy with sloped windscreen and tapered rear fairing.
 */
export function createBeveledCanopyGeometry(
  width = 0.34,
  height = 0.18,
  length = 0.72
): THREE.BufferGeometry {
  return createLoftedFuselageGeometry(
    [
      { z: -length * 0.5, rx: width * 0.35, ryTop: height * 0.35, ryBottom: height * 0.08, chinePinch: 0.15 },
      { z: -length * 0.15, rx: width * 0.52, ryTop: height * 0.95, ryBottom: height * 0.15, chinePinch: 0.2 },
      { z: length * 0.2, rx: width * 0.44, ryTop: height * 0.85, ryBottom: height * 0.15, chinePinch: 0.2 },
      { z: length * 0.5, rx: width * 0.12, ryTop: height * 0.22, ryBottom: height * 0.05, chinePinch: 0.1 },
    ],
    14
  );
}

/**
 * Turned turret dome cupola via LatheGeometry.
 */
export function createSculptedTurretCupolaGeometry(
  radius = 0.18,
  height = 0.15
): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.001, 0),
    new THREE.Vector2(radius, 0),
    new THREE.Vector2(radius * 0.96, height * 0.28),
    new THREE.Vector2(radius * 0.78, height * 0.65),
    new THREE.Vector2(radius * 0.52, height * 0.92),
    new THREE.Vector2(radius * 0.25, height),
    new THREE.Vector2(0.001, height),
  ];
  const geo = new THREE.LatheGeometry(pts, 16);
  geo.computeVertexNormals();
  return finalizeProceduralGeometry(geo, false);
}

/**
 * Multi-octave + impact crater displaced rock/asteroid/moon geometry.
 * Uses subdivided IcosahedronGeometry (detail >= 3) instead of raw Dodecahedron.
 */
export function createCrateredRockGeometry(
  radius = 0.65,
  seed = 1,
  detail = 3,
  squashY = 0.84
): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(radius, detail);
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();

  // Deterministic crater centers on unit sphere
  const craters: { dir: THREE.Vector3; rad: number; depth: number }[] = [];
  for (let c = 0; c < 6; c++) {
    const theta = ((seed * 1.37 + c * 2.13) % (Math.PI * 2));
    const phi = Math.acos(Math.max(-0.9, Math.min(0.9, Math.sin(seed * 2.3 + c * 1.7))));
    craters.push({
      dir: new THREE.Vector3(
        Math.sin(phi) * Math.cos(theta),
        Math.cos(phi),
        Math.sin(phi) * Math.sin(theta)
      ).normalize(),
      rad: 0.34 + ((c * 31 + seed * 7) % 10) * 0.025,
      depth: 0.16 + ((c * 17 + seed * 3) % 7) * 0.018,
    });
  }

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const dir = v.clone().normalize();

    // Multi-octave trigonometric ridge noise
    const n1 = Math.sin(dir.x * 3.8 + seed) * Math.cos(dir.z * 3.4 - seed * 0.7);
    const n2 = Math.sin(dir.y * 7.2 - dir.x * 5.1 + seed * 1.9) * 0.45;
    const n3 = Math.cos(dir.z * 13.4 + dir.y * 11.2 - seed * 2.4) * 0.18;
    let disp = 1.0 + (n1 * 0.16 + n2 * 0.1 + n3 * 0.06);

    // Impact crater bowls + raised ejecta rims
    for (let c = 0; c < craters.length; c++) {
      const cr = craters[c];
      const angDist = dir.distanceTo(cr.dir);
      if (angDist < cr.rad) {
        const t = angDist / cr.rad;
        if (t < 0.72) {
          const bowl = Math.cos((t / 0.72) * (Math.PI * 0.5));
          disp -= bowl * cr.depth;
        } else {
          const rim = Math.sin(((t - 0.72) / 0.28) * Math.PI);
          disp += rim * cr.depth * 0.32;
        }
      }
    }

    pos.setXYZ(i, v.x * disp, v.y * disp * squashY, v.z * disp);
  }

  geo.computeVertexNormals();
  return finalizeProceduralGeometry(geo, true);
}

/**
 * Stepped chamfered turntable pedestal via LatheGeometry.
 */
export function createTurnedPedestalGeometry(
  radius = 1.15,
  height = 0.24,
  segments = 36
): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.001, -height),
    new THREE.Vector2(radius * 1.12, -height),
    new THREE.Vector2(radius * 1.08, -height * 0.65),
    new THREE.Vector2(radius * 0.94, -height * 0.52),
    new THREE.Vector2(radius * 0.98, -height * 0.25),
    new THREE.Vector2(radius * 0.92, -0.02),
    new THREE.Vector2(radius * 0.88, 0),
    new THREE.Vector2(0.001, 0),
  ];
  const geo = new THREE.LatheGeometry(pts, segments);
  geo.computeVertexNormals();
  return finalizeProceduralGeometry(geo, false);
}

/**
 * Beveled chamfered octagonal tactical deck tile via ExtrudeGeometry with normalized top UVs.
 */
export function createBeveledTacticalTileGeometry(
  size = 1.84,
  height = 0.14
): THREE.BufferGeometry {
  const h = size * 0.5;
  const c = size * 0.12;
  const shape = new THREE.Shape();
  shape.moveTo(-h + c, -h);
  shape.lineTo(h - c, -h);
  shape.lineTo(h, -h + c);
  shape.lineTo(h, h - c);
  shape.lineTo(h - c, h);
  shape.lineTo(-h + c, h);
  shape.lineTo(-h, h - c);
  shape.lineTo(-h, -h + c);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: height,
    bevelEnabled: true,
    bevelThickness: 0.03,
    bevelSize: 0.03,
    bevelSegments: 2,
  });
  geo.rotateX(Math.PI / 2);
  geo.center();

  // Normalize UVs cleanly across tile footprint
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  if (pos && uv) {
    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i);
      const pz = pos.getZ(i);
      uv.setXY(i, px / size + 0.5, pz / size + 0.5);
    }
    uv.needsUpdate = true;
  }

  geo.computeVertexNormals();
  return finalizeProceduralGeometry(geo, true);
}
