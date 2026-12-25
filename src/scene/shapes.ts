import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export interface SheetOptions {
  thickness?: number;
  /** Size of the rounded edge that catches the light. */
  bevel?: number;
  /** Grow the outline by this much: used for the gold sheet showing behind a coloured one. */
  outset?: number;
  curveSegments?: number;
  bevelSegments?: number;
}

/** A die-cut sheet of paper. Its back lies on z = 0 and its face looks towards +z. */
export function sheet(shape: THREE.Shape | THREE.Shape[], options: SheetOptions = {}): THREE.BufferGeometry {
  const { thickness = 0.016, bevel = 0.004, outset = 0, curveSegments = 14, bevelSegments = 2 } = options;
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.001, thickness - bevel * 2),
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelOffset: outset - bevel,
    bevelSegments,
    curveSegments,
    steps: 1,
  });
  geometry.translate(0, 0, bevel);
  return geometry;
}

export function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const merged = mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)));
  if (!merged) throw new Error('Could not merge paper sheets: their attributes differ');
  for (const g of parts) g.dispose();
  return merged;
}

export function roundedRect(x: number, y: number, w: number, h: number, r: number): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.absarc(x + w - r, y + r, r, -Math.PI / 2, 0, false);
  s.lineTo(x + w, y + h - r);
  s.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2, false);
  s.lineTo(x + r, y + h);
  s.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI, false);
  s.lineTo(x, y + r);
  s.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5, false);
  return s;
}

/** Horizontal bar with round ends: the unit of a Genji cloud. */
export const pill = (x0: number, x1: number, y: number, h: number): THREE.Shape =>
  roundedRect(x0, y, x1 - x0, h, h / 2 - 1e-4);

export const disc = (x: number, y: number, r: number): THREE.Shape => {
  const s = new THREE.Shape();
  s.absarc(x, y, r, 0, Math.PI * 2, false);
  return s;
};

export const oval = (x: number, y: number, rx: number, ry: number, rotation = 0): THREE.Shape => {
  const s = new THREE.Shape();
  s.absellipse(x, y, rx, ry, 0, Math.PI * 2, false, rotation);
  return s;
};

/** Closed outline through the given points, rounded like scissors following a pencil line. */
export function smoothOutline(points: Array<[number, number]>, divisions = 72, tension = 0.5): THREE.Shape {
  const curve = new THREE.CatmullRomCurve3(
    points.map(([x, y]) => new THREE.Vector3(x, y, 0)),
    true,
    'catmullrom',
    tension,
  );
  return new THREE.Shape(curve.getPoints(divisions).slice(0, -1).map((p) => new THREE.Vector2(p.x, p.y)));
}

/** A tapering branch: the centre line is given as [x, y, width]. */
export function branch(points: Array<[number, number, number]>, divisions = 26): THREE.Shape {
  const curve = new THREE.CatmullRomCurve3(points.map(([x, y, w]) => new THREE.Vector3(x, y, w)));
  const left: THREE.Vector2[] = [];
  const right: THREE.Vector2[] = [];
  for (let i = 0; i <= divisions; i++) {
    const p = curve.getPoint(i / divisions);
    const d = curve.getTangent(i / divisions);
    const inv = 1 / (Math.hypot(d.x, d.y) || 1);
    const half = Math.max(0.002, p.z) / 2;
    left.push(new THREE.Vector2(p.x - d.y * inv * half, p.y + d.x * inv * half));
    right.push(new THREE.Vector2(p.x + d.y * inv * half, p.y - d.x * inv * half));
  }
  return new THREE.Shape([...right, ...left.reverse()]);
}

/** Tint a whole geometry through vertex colours, so differently coloured parts share one mesh. */
export function dye(geometry: THREE.BufferGeometry, color: THREE.ColorRepresentation): THREE.BufferGeometry {
  const c = new THREE.Color(color);
  const n = geometry.getAttribute('position').count;
  const colors = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(colors, i * 3);
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geometry;
}
