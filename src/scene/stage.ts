import * as THREE from 'three';
import type { Quality } from '../lib/quality.ts';
import { PALETTE } from './palette.ts';
import { Finish } from './finish.ts';
import { paper } from './paper.ts';
import { groundPattern } from './prints.ts';

const SHADOW_SIZE = 2048;

/** The room in which the paper stands. */
export interface StageLook {
  /** Backdrop by day and before dawn. */
  ground: THREE.ColorRepresentation;
  night: THREE.ColorRepresentation;
  /** Painted shadow of the standing card on the backdrop, 0..1. */
  cardShade: number;
  /** What the ground throws back: into the foil, and softly onto everything from below. */
  reflection: THREE.ColorRepresentation;
  bounce: THREE.ColorRepresentation;
}

const NEW_YEAR: StageLook = { ground: PALETTE.shu, night: '#22327c', cardShade: 0.42, reflection: '#8a3a26', bounce: '#ecc4b4' };

/** Soft boxes seen only in reflections, so the foil has something to shine with. */
function studioReflections(renderer: THREE.WebGLRenderer, below: THREE.ColorRepresentation): THREE.Texture {
  const room = new THREE.Scene();
  room.background = new THREE.Color('#6b625c');
  const panel = (color: THREE.ColorRepresentation, power: number, w: number, h: number, at: THREE.Vector3Tuple): void => {
    const material = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
    m.position.set(...at);
    m.lookAt(0, 0, 0);
    room.add(m);
  };
  panel('#fffaf2', 9, 5, 3.4, [-3.4, 4.6, 3.4]);
  panel('#fff0dc', 5, 1.6, 6, [5.2, 1.2, 1.6]);
  panel('#fff4ec', 2.2, 7, 2.2, [0, 0.4, 7]);
  panel('#ffffff', 3.2, 3, 1.4, [1.4, 5.4, -2]);
  panel(below, 1, 14, 14, [0, -4.5, 0]);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const target = pmrem.fromScene(room, 0.025);
  pmrem.dispose();
  room.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    }
  });
  return target.texture;
}

/** Seamless paper backdrop: a floor that curves up into a wall. */
function backdrop({ ground, night, cardShade }: StageLook): THREE.Mesh {
  const profile: Array<[number, number]> = [[16, -0.021], [-1.6, -0.021]];
  const radius = 3.2;
  for (let i = 1; i <= 16; i++) {
    const a = (i / 16) * (Math.PI / 2);
    profile.push([-1.6 - Math.sin(a) * radius, -0.021 + (1 - Math.cos(a)) * radius]);
  }
  profile.push([-1.6 - radius, 22]);
  const half = 24;
  const position: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  let along = 0;
  profile.forEach(([z, y], i) => {
    if (i > 0) along += Math.hypot(z - profile[i - 1]![0], y - profile[i - 1]![1]);
    position.push(-half, y, z, half, y, z);
    uv.push(-half * 1.05, along * 2.1, half * 1.05, along * 2.1);
    if (i > 0) {
      const a = (i - 1) * 2;
      index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, paper({ color: ground, night, nightLift: 0.34, relief: 0.2, map: groundPattern(), cardShade }));
  m.receiveShadow = true;
  return m;
}

export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(30, 1, 0.3, 60);
  readonly key: THREE.DirectionalLight;
  /** Missing on devices without the buffers it needs; the picture is then drawn straight to the screen. */
  private readonly finish: Finish | null;
  private lens = true;
  private prepared = false;
  private frame = 0;

  constructor(canvas: HTMLCanvasElement, look: StageLook = NEW_YEAR) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, stencil: false, powerPreference: 'high-performance' });
    // A phone that cannot run the 3D programs would show nothing at all. This way it gets the plain card instead.
    this.renderer.debug.onShaderError = (gl, program) => {
      throw new Error(`A 3D program does not run here: ${gl.getProgramInfoLog(program) ?? 'no details'}`);
    };
    this.finish = Finish.create(this.renderer);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1;

    this.scene.environment = studioReflections(this.renderer, look.reflection);
    this.scene.environmentIntensity = 0.62;
    this.scene.background = new THREE.Color('#0d1338');

    this.key = new THREE.DirectionalLight('#fffcf7', 2.3);
    this.key.position.set(-3.1, 6.2, 6.0);
    this.key.target.position.set(0, 1.0, 0.9);
    this.key.castShadow = true;
    this.key.shadow.mapSize.set(SHADOW_SIZE, SHADOW_SIZE);
    const frustum = this.key.shadow.camera;
    frustum.left = -2.5;
    frustum.right = 3.7;
    frustum.top = 3.5;
    frustum.bottom = -2.5;
    frustum.near = 1;
    frustum.far = 16;
    this.key.shadow.radius = 4.5;
    this.key.shadow.bias = -0.0006;
    this.key.shadow.normalBias = 0.012;

    const fill = new THREE.HemisphereLight('#ffffff', look.bounce, 1.0);
    const rim = new THREE.DirectionalLight('#ffd7a6', 0.9);
    rim.position.set(3.4, 4.2, -4.5);
    this.scene.add(this.key, this.key.target, fill, rim, backdrop(look));
  }

  resize(width: number, height: number, { pixelRatio, lens }: Quality): void {
    this.lens = lens;
    if (!lens) this.prepareWithoutLens();
    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.setSize(width, height, false);
    this.finish?.resize(this.renderer.domElement.width, this.renderer.domElement.height);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  /** Without the lens other programs are needed. Compiled beforehand, they do not stop the show when the time comes. */
  prepareWithoutLens(): void {
    if (this.prepared) return;
    this.prepared = true;
    this.renderer.setRenderTarget(null);
    this.renderer.compile(this.scene, this.camera);
  }

  /** Waits until everything asked for so far has really been drawn. Only then does a tap get its answer at once. */
  catchUp(): void {
    const gl = this.renderer.getContext();
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
  }

  render(softness: number, seed: number): void {
    // Drawing the shadows takes as long as drawing the scene: slow phones do it every third frame.
    const { shadowMap } = this.renderer;
    shadowMap.autoUpdate = this.lens;
    shadowMap.needsUpdate = this.frame++ % 3 === 0;
    if (this.finish && this.lens) this.finish.render(this.scene, this.camera, softness, seed);
    else this.renderer.render(this.scene, this.camera);
  }
}
