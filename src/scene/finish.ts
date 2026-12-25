import * as THREE from 'three';

/**
 * The lens: depth of field, a little bloom, vignette and grain.
 *
 * Every paper shader writes how sharp a pixel is into the alpha channel (1 = in focus), so no
 * depth texture is needed. That keeps the pass cheap and avoids multisampled depth, which
 * is unreliable in in-app browsers.
 */

const MAX_SAMPLES = 4;

const QUAD_VERTEX = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }
`;

/** Blurred pixels only, weighted by how blurred they are: sharp subjects never smear outwards. */
const SOFT_FRAGMENT = /* glsl */ `
uniform sampler2D uSource;
uniform vec2 uTexel;
varying vec2 vUv;
void main() {
  vec4 sum = vec4( 0.0 );
  for ( int i = 0; i < 4; i++ ) {
    vec2 o = vec2( i % 2 == 0 ? -1.0 : 1.0, i < 2 ? -1.0 : 1.0 );
    vec4 c = texture2D( uSource, vUv + o * uTexel );
    float w = max( 1.0 - c.a, 0.0004 );
    sum += vec4( min( c.rgb, vec3( 6.0 ) ) * w, w );
  }
  gl_FragColor = sum * 0.25;
}
`;

const BRIGHT_FRAGMENT = /* glsl */ `
uniform sampler2D uSource;
uniform vec2 uTexel;
varying vec2 vUv;
void main() {
  vec3 sum = vec3( 0.0 );
  float total = 0.0;
  for ( int i = 0; i < 4; i++ ) {
    vec2 o = vec2( i % 2 == 0 ? -1.0 : 1.0, i < 2 ? -1.0 : 1.0 );
    vec3 c = min( texture2D( uSource, vUv + o * uTexel ).rgb, vec3( 12.0 ) );
    float peak = max( c.r, max( c.g, c.b ) );
    // Averaging by inverse brightness keeps single glints of foil from flickering.
    float w = 1.0 / ( 1.0 + peak );
    // White paper stays paper: only foil glints and the sun itself spill light.
    sum += c * smoothstep( 1.25, 2.6, peak ) * w;
    total += w;
  }
  gl_FragColor = vec4( sum / total, 1.0 );
}
`;

const BLUR_FRAGMENT = /* glsl */ `
uniform sampler2D uSource;
uniform vec2 uStep;
varying vec2 vUv;
void main() {
  vec4 c = texture2D( uSource, vUv ) * 0.2270270270;
  c += ( texture2D( uSource, vUv + uStep * 1.3846153846 ) + texture2D( uSource, vUv - uStep * 1.3846153846 ) ) * 0.3162162162;
  c += ( texture2D( uSource, vUv + uStep * 3.2307692308 ) + texture2D( uSource, vUv - uStep * 3.2307692308 ) ) * 0.0702702703;
  gl_FragColor = c;
}
`;

const COMPOSITE_FRAGMENT = /* glsl */ `
uniform sampler2D uScene;
uniform sampler2D uSoft;
uniform sampler2D uBloomNear;
uniform sampler2D uBloomFar;
uniform float uSoftness;
uniform float uBloom;
uniform float uVignette;
uniform float uSeed;
uniform float uAspect;
varying vec2 vUv;
float hash( vec2 p ) { return fract( sin( dot( p, vec2( 12.9898, 78.233 ) ) + uSeed ) * 43758.5453 ); }
void main() {
  vec4 scene = texture2D( uScene, vUv );
  vec3 c = scene.rgb;
  if ( uSoftness > 0.0 ) {
    vec4 soft = texture2D( uSoft, vUv );
    c = mix( c, soft.rgb / max( soft.a, 1e-4 ), smoothstep( 0.02, 0.6, 1.0 - scene.a ) );
  }
  c += ( texture2D( uBloomNear, vUv ).rgb * 0.55 + texture2D( uBloomFar, vUv ).rgb * 0.75 ) * uBloom;
  vec2 p = ( vUv - 0.5 ) * vec2( min( uAspect, 1.0 ), min( 1.0 / uAspect, 1.0 ) );
  c *= 1.0 - uVignette * smoothstep( 0.22, 0.78, length( p ) );
  gl_FragColor = vec4( c, 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor.rgb += ( hash( gl_FragCoord.xy ) - 0.5 ) * 0.014;
}
`;

const program = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>): THREE.ShaderMaterial =>
  new THREE.ShaderMaterial({ vertexShader: QUAD_VERTEX, fragmentShader, uniforms, depthTest: false, depthWrite: false });

export class Finish {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  private readonly quadScene = new THREE.Scene();
  private readonly quadCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly main: THREE.WebGLRenderTarget;
  private readonly soft: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget];
  private readonly near: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget];
  private readonly far: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget];
  private readonly softPass = program(SOFT_FRAGMENT, { uSource: { value: null }, uTexel: { value: new THREE.Vector2() } });
  private readonly brightPass = program(BRIGHT_FRAGMENT, { uSource: { value: null }, uTexel: { value: new THREE.Vector2() } });
  private readonly blurPass = program(BLUR_FRAGMENT, { uSource: { value: null }, uStep: { value: new THREE.Vector2() } });
  private readonly composite: THREE.ShaderMaterial;
  bloom = 0.42;
  vignette = 0.3;

  private constructor(renderer: THREE.WebGLRenderer) {
    this.renderer = renderer;
    const target = (options: THREE.RenderTargetOptions = {}): THREE.WebGLRenderTarget =>
      new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false, ...options });
    this.main = target({ depthBuffer: true, samples: Finish.samplesOf(renderer) });
    this.soft = [target(), target()];
    this.near = [target(), target()];
    this.far = [target(), target()];
    this.composite = program(COMPOSITE_FRAGMENT, {
      uScene: { value: this.main.texture },
      uSoft: { value: this.soft[0].texture },
      uBloomNear: { value: this.near[0].texture },
      uBloomFar: { value: this.far[0].texture },
      uSoftness: { value: 0 },
      uBloom: { value: 0 },
      uVignette: { value: 0 },
      uSeed: { value: 0 },
      uAspect: { value: 1 },
    });
    this.quad.frustumCulled = false;
    this.quadScene.add(this.quad);
  }

  /** Returns null on devices that cannot draw into the half-float buffers that bright light needs. */
  static create(renderer: THREE.WebGLRenderer): Finish | null {
    if (!renderer.extensions.has('EXT_color_buffer_float') && !renderer.extensions.has('EXT_color_buffer_half_float')) return null;
    const finish = new Finish(renderer);
    finish.resize(16, 16);
    if (finish.complete()) return finish;
    finish.dispose();
    return null;
  }

  /** Phones differ in how smooth edges may be in this kind of buffer; asking for more would draw nothing. */
  private static samplesOf(renderer: THREE.WebGLRenderer): number {
    const gl = renderer.getContext() as WebGL2RenderingContext;
    const offered = gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES) as Int32Array | null;
    return Math.min(MAX_SAMPLES, Math.max(0, ...(offered ?? [])));
  }

  private complete(): boolean {
    const gl = this.renderer.getContext();
    const works = [this.main, this.soft[0]].every((target) => {
      this.renderer.setRenderTarget(target);
      return gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    });
    this.renderer.setRenderTarget(null);
    return works;
  }

  private dispose(): void {
    for (const target of [this.main, ...this.soft, ...this.near, ...this.far]) target.dispose();
    for (const material of [this.softPass, this.brightPass, this.blurPass, this.composite]) material.dispose();
  }

  resize(width: number, height: number): void {
    const size = (rt: THREE.WebGLRenderTarget, by: number): void => rt.setSize(Math.max(2, Math.round(width / by)), Math.max(2, Math.round(height / by)));
    size(this.main, 1);
    for (const rt of this.soft) size(rt, 3);
    for (const rt of this.near) size(rt, 4);
    for (const rt of this.far) size(rt, 12);
    this.composite.uniforms.uAspect!.value = width / height;
  }

  private draw(material: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget | null): void {
    this.quad.material = material;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.quadScene, this.quadCamera);
  }

  private blur([a, b]: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget], spread: number): void {
    const u = this.blurPass.uniforms;
    u.uSource!.value = a.texture;
    (u.uStep!.value as THREE.Vector2).set(spread / a.width, 0);
    this.draw(this.blurPass, b);
    u.uSource!.value = b.texture;
    (u.uStep!.value as THREE.Vector2).set(0, spread / a.height);
    this.draw(this.blurPass, a);
  }

  render(scene: THREE.Scene, camera: THREE.Camera, softness: number, seed: number): void {
    const { renderer, main } = this;
    renderer.setRenderTarget(main);
    renderer.render(scene, camera);
    if (softness > 0.01) {
      this.softPass.uniforms.uSource!.value = main.texture;
      (this.softPass.uniforms.uTexel!.value as THREE.Vector2).set(0.75 / main.width, 0.75 / main.height);
      this.draw(this.softPass, this.soft[0]);
      this.blur(this.soft, 1);
      this.blur(this.soft, 1.6);
    }
    this.brightPass.uniforms.uSource!.value = main.texture;
    (this.brightPass.uniforms.uTexel!.value as THREE.Vector2).set(1 / main.width, 1 / main.height);
    this.draw(this.brightPass, this.near[0]);
    this.blur(this.near, 1.2);
    this.blurPass.uniforms.uSource!.value = this.near[0].texture;
    (this.blurPass.uniforms.uStep!.value as THREE.Vector2).set(2 / this.near[0].width, 0);
    this.draw(this.blurPass, this.far[0]);
    this.blur(this.far, 1.4);

    const u = this.composite.uniforms;
    u.uSoftness!.value = softness > 0.01 ? softness : 0;
    u.uBloom!.value = this.bloom;
    u.uVignette!.value = this.vignette;
    u.uSeed!.value = (seed * 60) % 97;
    this.draw(this.composite, null);
  }
}
