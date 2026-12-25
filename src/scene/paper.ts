import * as THREE from 'three';
import { seeded, TAU } from '../lib/math.ts';
import { PALETTE } from './palette.ts';

/**
 * Uniforms shared by every material in the scene. Daylight is a sphere that grows
 * from the sun: inside it the paper has its day colours, outside it is still night.
 */
export const dawn = {
  uWave: { value: 0 },
  uWaveSoft: { value: 0.7 },
  uWaveOrigin: { value: new THREE.Vector3(0, 1.4, 0.4) },
  uRing: { value: 0 },
  uSunGlow: { value: 0 },
  /** First light on the sky page while everything else is still night. */
  uHalo: { value: 0 },
  uClock: { value: 0 },
  /** Distance in focus, depth of the sharp zone, distance to full blur, amount. */
  uFocus: { value: new THREE.Vector4(8, 1, 3, 0) },
};

export interface PaperOptions {
  color: THREE.ColorRepresentation;
  /** Colour at the foot of the sheet; the print fades between the two like ukiyo-e bokashi. */
  bottom?: THREE.ColorRepresentation;
  gradient?: [number, number];
  /** Paper colour before dawn, when it should differ from simply being unlit. */
  night?: THREE.ColorRepresentation;
  /** 0 = lit only by the moon before dawn, 1 = ignores the night altogether. */
  nightLift?: number;
  /** Darkening near the fold, [strength, height]. */
  occlusion?: [number, number];
  map?: THREE.Texture;
  surface?: THREE.Texture;
  vertexColors?: boolean;
  doubleSided?: boolean;
  roughness?: number;
  relief?: number;
  /** How strongly the rising sun warms this paper, 0..1. */
  glowShare?: number;
  /** Soft painted shadow of the standing card, 0..1. */
  cardShade?: number;
  /** Let the gold leaf on this sheet shine by itself before dawn, 0..1. */
  stars?: number;
  emissive?: THREE.ColorRepresentation;
}

interface PaperUniforms {
  uTop: { value: THREE.Color };
  uBottom: { value: THREE.Color };
  uGradient: { value: THREE.Vector2 };
  uNightColor: { value: THREE.Color };
  uNightOwn: { value: number };
  uNightLift: { value: number };
  uOcclusion: { value: THREE.Vector2 };
  uStars: { value: number };
  uCardShade: { value: number };
  uGlowShare: { value: number };
}

const TEXTURE_SIZE = 512;

function washiHeight(size: number): Float32Array {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return new Float32Array(size * size).fill(0.5);
  const rand = seeded(2027);
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);

  // Soft clouds of pulp.
  for (let i = 0; i < 90; i++) {
    const r = 24 + rand() * 70;
    const x = rand() * size;
    const y = rand() * size;
    const tone = rand() < 0.5 ? '255,255,255' : '0,0,0';
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        if (x + ox + r < 0 || x + ox - r > size || y + oy + r < 0 || y + oy - r > size) continue;
        const g = ctx.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
        g.addColorStop(0, `rgba(${tone},0.10)`);
        g.addColorStop(1, `rgba(${tone},0)`);
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, size, size);
      }
    }
  }

  // Kozo fibres.
  ctx.lineCap = 'round';
  for (let i = 0; i < 620; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const a = rand() * TAU;
    const length = 14 + rand() * 74;
    const bend = (rand() - 0.5) * 40;
    ctx.lineWidth = 0.7 + rand() * 1.3;
    ctx.strokeStyle = `rgba(${rand() < 0.68 ? '255,255,255' : '0,0,0'},${0.12 + rand() * 0.3})`;
    const dx = Math.cos(a) * length;
    const dy = Math.sin(a) * length;
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        ctx.beginPath();
        ctx.moveTo(x + ox, y + oy);
        ctx.quadraticCurveTo(x + ox + dx / 2 - dy * 0.01 * bend, y + oy + dy / 2 + dx * 0.01 * bend, x + ox + dx, y + oy + dy);
        ctx.stroke();
      }
    }
  }

  const data = ctx.getImageData(0, 0, size, size).data;
  const height = new Float32Array(size * size);
  for (let i = 0; i < height.length; i++) height[i] = data[i * 4]! / 255 + (rand() - 0.5) * 0.035;
  return height;
}

function dataTexture(size: number, pixels: Uint8Array, srgb: boolean): THREE.DataTexture {
  const tex = new THREE.DataTexture(pixels, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function makeWashi(): { color: THREE.DataTexture; normal: THREE.DataTexture } {
  const n = TEXTURE_SIZE;
  const h = washiHeight(n);
  const color = new Uint8Array(n * n * 4);
  const normal = new Uint8Array(n * n * 4);
  const at = (x: number, y: number): number => h[((y + n) % n) * n + ((x + n) % n)]!;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const i = (y * n + x) * 4;
      const v = Math.round(255 * Math.min(1, 0.968 + (at(x, y) - 0.5) * 0.11));
      color[i] = color[i + 1] = color[i + 2] = v;
      color[i + 3] = 255;
      const dx = (at(x + 1, y) - at(x - 1, y)) * 2.2;
      const dy = (at(x, y + 1) - at(x, y - 1)) * 2.2;
      const inv = 1 / Math.hypot(dx, dy, 1);
      normal[i] = Math.round((-dx * inv * 0.5 + 0.5) * 255);
      normal[i + 1] = Math.round((-dy * inv * 0.5 + 0.5) * 255);
      normal[i + 2] = Math.round((inv * 0.5 + 0.5) * 255);
      normal[i + 3] = 255;
    }
  }
  return { color: dataTexture(n, color, true), normal: dataTexture(n, normal, false) };
}

let washi: ReturnType<typeof makeWashi> | undefined;
export const washiTextures = (): ReturnType<typeof makeWashi> => (washi ??= makeWashi());

const VERTEX_DECLARATIONS = /* glsl */ `
varying vec3 vPaperLocal;
varying vec3 vPaperWorld;
`;

const VERTEX_BODY = /* glsl */ `
#include <project_vertex>
vPaperLocal = position;
vec4 paperWorld = vec4( transformed, 1.0 );
#ifdef USE_INSTANCING
  paperWorld = instanceMatrix * paperWorld;
#endif
vPaperWorld = ( modelMatrix * paperWorld ).xyz;
`;

export const DAWN_DECLARATIONS = /* glsl */ `
uniform float uWave;
uniform float uWaveSoft;
uniform vec3 uWaveOrigin;
uniform float uRing;
uniform float uSunGlow;
uniform vec4 uFocus;
float sharpness( float d ) {
  return 1.0 - uFocus.w * clamp( ( abs( d - uFocus.x ) - uFocus.y ) / uFocus.z, 0.0, 1.0 );
}
vec3 moonlit( vec3 c ) {
  float l = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
  return mix( vec3( l ), c, 0.4 ) * vec3( 0.12, 0.185, 0.46 );
}
float daylight( float d ) { return 1.0 - smoothstep( uWave - uWaveSoft, uWave, d ); }
float dawnRing( float d ) { float x = ( d - uWave + uWaveSoft * 0.55 ) / 0.2; return exp( - x * x ) * uRing; }
`;

const FRAGMENT_DECLARATIONS = /* glsl */ `
varying vec3 vPaperLocal;
varying vec3 vPaperWorld;
${DAWN_DECLARATIONS}
uniform vec3 uTop;
uniform vec3 uBottom;
uniform vec2 uGradient;
uniform vec3 uNightColor;
uniform float uNightOwn;
uniform float uNightLift;
uniform vec2 uOcclusion;
uniform float uStars;
uniform float uClock;
uniform float uCardShade;
uniform float uGlowShare;
uniform float uHalo;
`;

const FRAGMENT_COLOR = /* glsl */ `
#include <color_fragment>
float paperDistance = distance( vPaperWorld, uWaveOrigin );
float paperDay = daylight( paperDistance );
vec3 paperTint = mix( uBottom, uTop, smoothstep( uGradient.x, uGradient.y, vPaperLocal.y ) );
diffuseColor.rgb *= mix( mix( paperTint, uNightColor, uNightOwn ), paperTint, paperDay );
diffuseColor.rgb *= mix( 1.0 - uOcclusion.x, 1.0, smoothstep( 0.0, uOcclusion.y, vPaperLocal.y ) );
if ( uCardShade > 0.0 ) {
  // Distance to the silhouette the card throws to the lower right behind it.
  vec2 shadeAway = max( abs( vPaperWorld.xy - vec2( 0.42, 1.2 ) ) - vec2( 1.0, 1.5 ), 0.0 );
  float shadeNear = smoothstep( 1.5, 0.0, length( shadeAway ) ) * smoothstep( 0.6, -1.4, vPaperWorld.z );
  diffuseColor.rgb *= 1.0 - uCardShade * shadeNear;
}
`;

const FRAGMENT_LIGHT = /* glsl */ `
vec3 paperNight = mix( moonlit( outgoingLight ), outgoingLight, uNightLift );
#ifdef USE_METALNESSMAP
  float leaf = texelMetalness.b * uStars;
  float twinkle = 0.55 + 0.45 * sin( uClock * 1.7 + dot( floor( vPaperLocal.xy * 24.0 ), vec2( 12.9, 78.2 ) ) );
  paperNight += leaf * vec3( 1.0, 0.8, 0.46 ) * ( 0.35 + 0.95 * twinkle );
  vec2 haloAway = vPaperWorld.xy - uWaveOrigin.xy;
  float haloFall = dot( haloAway, haloAway );
  paperNight += uStars * uHalo * ( vec3( 1.0, 0.46, 0.2 ) * exp( - haloFall * 2.6 ) * 0.85 + vec3( 0.9, 0.17, 0.09 ) * exp( - haloFall * 0.62 ) * 0.42 );
#endif
outgoingLight = mix( paperNight, outgoingLight, paperDay );
float paperFalloff = uSunGlow / ( 1.0 + paperDistance * paperDistance * 2.6 );
outgoingLight += diffuseColor.rgb * vec3( 1.0, 0.4, 0.16 ) * paperFalloff * uGlowShare;
outgoingLight += ( diffuseColor.rgb * 0.75 + 0.12 ) * vec3( 1.0, 0.6, 0.24 ) * dawnRing( paperDistance );
#include <opaque_fragment>
`;

export type PaperMaterial = THREE.MeshStandardMaterial & { userData: { paper: PaperUniforms } };

function patch(material: THREE.MeshStandardMaterial, uniforms: PaperUniforms, keepNormals: boolean): PaperMaterial {
  material.userData.paper = uniforms;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, dawn, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', `${VERTEX_DECLARATIONS}\nvoid main() {`)
      .replace('#include <project_vertex>', VERTEX_BODY);
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', `${FRAGMENT_DECLARATIONS}\nvoid main() {`)
      .replace('#include <color_fragment>', FRAGMENT_COLOR)
      .replace('#include <opaque_fragment>', FRAGMENT_LIGHT)
      .replace('#include <dithering_fragment>', '#include <dithering_fragment>\ngl_FragColor.a = sharpness( vViewPosition.z );');
    if (keepNormals) {
      // Honeycomb walls are lit as part of the ball they form, whichever side we see.
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <normal_fragment_begin>',
        '#include <normal_fragment_begin>\nnormal = normalize( vNormal );',
      );
    }
  };
  material.customProgramCacheKey = () => `paper-${keepNormals}`;
  return material as PaperMaterial;
}

function uniformsFor(o: PaperOptions): PaperUniforms {
  return {
    uTop: { value: new THREE.Color(o.color) },
    uBottom: { value: new THREE.Color(o.bottom ?? o.color) },
    uGradient: { value: new THREE.Vector2(...(o.gradient ?? [0, 1])) },
    uNightColor: { value: new THREE.Color(o.night ?? o.color) },
    uNightOwn: { value: o.night === undefined ? 0 : 1 },
    uNightLift: { value: o.nightLift ?? 0 },
    uOcclusion: { value: new THREE.Vector2(...(o.occlusion ?? [0, 0.001])) },
    uStars: { value: o.stars ?? 0 },
    uCardShade: { value: o.cardShade ?? 0 },
    uGlowShare: { value: o.glowShare ?? 1 },
  };
}

/** Matte washi with visible fibres. */
export function paper(o: PaperOptions): PaperMaterial {
  const tex = washiTextures();
  const relief = o.relief ?? 0.4;
  const material = new THREE.MeshStandardMaterial({
    map: o.map ?? tex.color,
    normalMap: tex.normal,
    normalScale: new THREE.Vector2(relief, relief),
    roughness: o.roughness ?? 0.94,
    metalness: 0,
    vertexColors: o.vertexColors ?? false,
    side: o.doubleSided ? THREE.DoubleSide : THREE.FrontSide,
    envMapIntensity: 0.55,
  });
  if (o.surface) {
    material.roughnessMap = o.surface;
    material.metalnessMap = o.surface;
    material.roughness = 1;
    material.metalness = 1;
    material.envMapIntensity = 0.9;
  }
  if (o.emissive !== undefined) material.emissive = new THREE.Color(o.emissive);
  return patch(material, uniformsFor(o), false);
}

/** Gold foil pressed onto washi: bright, slightly crinkled. */
export function foil(color: THREE.ColorRepresentation = PALETTE.kin, roughness = 0.34, nightLift = 0.2): PaperMaterial {
  const tex = washiTextures();
  const material = new THREE.MeshStandardMaterial({
    normalMap: tex.normal,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughness,
    metalness: 1,
    envMapIntensity: 1.25,
  });
  return patch(material, uniformsFor({ color, nightLift }), false);
}

/** Tissue used for the honeycomb balls. */
export function tissue(o: PaperOptions): PaperMaterial {
  const material = new THREE.MeshStandardMaterial({
    roughness: 1,
    metalness: 0,
    vertexColors: true,
    side: THREE.DoubleSide,
    envMapIntensity: 0.6,
  });
  if (o.emissive !== undefined) material.emissive = new THREE.Color(o.emissive);
  return patch(material, uniformsFor(o), true);
}
