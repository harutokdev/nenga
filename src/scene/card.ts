import * as THREE from 'three';
import { lerp, smooth, span } from '../lib/math.ts';
import type { Layer } from './landscape.ts';
import { paper } from './paper.ts';
import { coverPrint, seaPrint, skyPrint } from './prints.ts';
import { roundedRect, sheet } from './shapes.ts';

/** Close to the proportions of a New Year postcard. */
export const CARD = { width: 2.26, height: 3.5, depth: 2.72, thickness: 0.02 } as const;

/** Share of their width that still fits behind the closed cover. */
const TUCKED_IN = 0.74;

/**
 * The card itself: two pages joined along the x axis. Every pop-up sheet turns with the
 * back page, as the paper mechanism of a real 90° pop-up forces it to.
 */
export class Card {
  readonly root = new THREE.Group();
  /** Outside of the back page; in here +y is up and +z faces the reader while the card is closed. */
  readonly cover = new THREE.Group();
  /** Inside of the back page. */
  readonly page = new THREE.Group();
  private readonly pivots: Array<{ pivot: THREE.Group; lag: number }> = [];
  private readonly ground: THREE.Object3D;

  constructor(layers: Layer[], ground: THREE.Object3D) {
    const { width: w, height: h, depth: d, thickness } = CARD;
    this.ground = ground;
    const white = paper({ color: '#fffaf1', nightLift: 0.1 });

    const back = new THREE.Mesh(sheet(roundedRect(-w / 2, 0, w, h, 0.045), { thickness, bevel: 0.005 }), white);
    back.position.z = -thickness;
    const sky = skyPrint(w / h);
    const face = this.printed(w, h, paper({ color: '#ffffff', night: '#3d55b8', map: sky.color, surface: sky.surface, relief: 0.22, stars: 1 }));
    face.position.set(0, h / 2, 0.0015);
    const cover = coverPrint(w / h);
    const outside = this.printed(w, h, paper({ color: '#ffffff', map: cover.color, surface: cover.surface, relief: 0.24, nightLift: 1 }));
    this.cover.rotation.x = Math.PI;
    this.cover.position.set(0, h / 2, -thickness - 0.0015);
    this.cover.add(outside);
    // Its long shadow on the backdrop is painted softly by the backdrop itself.
    back.receiveShadow = true;
    this.page.add(back, face, this.cover);

    const base = new THREE.Mesh(sheet(roundedRect(-w / 2, -d, w, d, 0.045), { thickness, bevel: 0.005 }), white);
    base.rotation.x = -Math.PI / 2;
    base.position.y = -thickness;
    base.castShadow = base.receiveShadow = true;
    const sea = seaPrint(w / d);
    const water = this.printed(w, d, paper({ color: '#ffffff', map: sea.color, surface: sea.surface, relief: 0.24 }));
    water.rotation.x = -Math.PI / 2;
    water.position.set(0, 0.0015, d / 2);

    this.root.add(base, water, this.page, ground);
    for (const { object, z, lag } of layers) {
      const pivot = new THREE.Group();
      pivot.position.set(0, 0.002, z);
      pivot.add(object);
      this.root.add(pivot);
      this.pivots.push({ pivot, lag });
    }
  }

  private printed(w: number, h: number, material: THREE.Material): THREE.Mesh {
    const g = new THREE.PlaneGeometry(w - 0.012, h - 0.012, 1, 1);
    const m = new THREE.Mesh(g, material);
    m.receiveShadow = true;
    return m;
  }

  /** `openness(lag)` tells how far a sheet that trails by `lag` seconds has opened, 0..1 (it may overshoot). */
  pose(openness: (lag: number) => number): void {
    const fold = (k: number): number => (1 - k) * (Math.PI / 2);
    this.page.rotation.x = fold(openness(0));
    // Between closed pages everything lies flat.
    const risen = Math.min(1, Math.max(0, openness(0.1) * 1.6 - 0.1));
    this.ground.visible = risen > 0;
    this.ground.scale.y = Math.max(0.001, risen);
    for (const { pivot, lag } of this.pivots) {
      const k = openness(lag);
      pivot.rotation.x = fold(k);
      pivot.visible = k > 0.03;
      // The sheets are wider than the card: they spread sideways only once the cover is out of the way.
      pivot.scale.x = lerp(TUCKED_IN, 1, smooth(span(k, 0.35, 0.85)));
    }
  }
}
