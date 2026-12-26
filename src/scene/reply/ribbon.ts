import * as THREE from 'three';
import type { PaperMaterial } from '../paper.ts';

/** A strip of paper, or a string, that is bent anew for every picture. */
export class Ribbon {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, PaperMaterial>;
  /** Centre line. Fill it in, then call `bend`. */
  readonly points: THREE.Vector3[];
  private readonly corners: THREE.BufferAttribute;
  private readonly width: number;

  constructor(steps: number, width: number, material: PaperMaterial) {
    this.width = width;
    this.points = Array.from({ length: steps + 1 }, () => new THREE.Vector3());
    this.corners = new THREE.BufferAttribute(new Float32Array((steps + 1) * 6), 3).setUsage(THREE.DynamicDrawUsage);
    const uv = new Float32Array((steps + 1) * 4);
    const index: number[] = [];
    for (let i = 0; i <= steps; i++) {
      uv.set([0, i * 0.08, width, i * 0.08], i * 4);
      const a = i * 2;
      if (i < steps) index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', this.corners);
    geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geometry.setIndex(index);
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
  }

  /** `twist`: angle of the strip about its own length, 0 = its face looks at the reader. */
  bend(twist: (i: number) => number = () => 0): void {
    const { points, corners, width } = this;
    points.forEach((p, i) => {
      const next = points[Math.min(points.length - 1, i + 1)]!;
      const last = points[Math.max(0, i - 1)]!;
      // Across the strip, square to the way it runs on the screen.
      const [dx, dy] = [next.x - last.x, next.y - last.y];
      const length = Math.hypot(dx, dy) || 1;
      const angle = twist(i);
      const x = ((-dy / length) * Math.cos(angle) * width) / 2;
      const y = ((dx / length) * Math.cos(angle) * width) / 2;
      const z = (Math.sin(angle) * width) / 2;
      corners.setXYZ(i * 2, p.x - x, p.y - y, p.z - z);
      corners.setXYZ(i * 2 + 1, p.x + x, p.y + y, p.z + z);
    });
    corners.needsUpdate = true;
    this.mesh.geometry.computeVertexNormals();
  }
}
