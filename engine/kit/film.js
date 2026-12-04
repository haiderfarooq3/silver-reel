// silver-reel film pass: turns a clean 3D render into an old projected print.
// One full-screen shader: soft focus, halation, a film curve, monochrome toning, grain, dust, scratches,
// lamp flicker, gate weave, vignette, an iris and a rounded gate. Everything is seeded by the frame number,
// so a frame looks the same every time it is rendered.
import * as THREE from 'three';
import { RNG, clamp, smooth } from './core.js';

// film stocks: the look of the print. Any field can be overridden in piece.json ("film": {...}) or per shot (S.film({...})).
export const STOCKS = {
  // neutral-warm silver print, the default
  silver: { shadow: '#0e0c0a', high: '#f4efe2', contrast: 1.36, gamma: 0.82, lift: 0.035, grain: 0.085, flicker: 0.05, weave: 1.4, dust: 0.55, scratches: 0.45, vignette: 0.6, halation: 0.55, soft: 0.9, corner: 0.035 },
  // toned brown print for older stories
  sepia: { shadow: '#1a0f07', high: '#f6e4c0', contrast: 1.3, gamma: 0.85, lift: 0.05, grain: 0.09, flicker: 0.06, weave: 1.6, dust: 0.65, scratches: 0.55, vignette: 0.65, halation: 0.5, soft: 1.0, corner: 0.04 },
  // early cinema: more flicker, weave and damage
  nitrate: { shadow: '#0c0a08', high: '#fbf3e0', contrast: 1.5, gamma: 0.86, lift: 0.06, grain: 0.11, flicker: 0.1, weave: 2.4, dust: 0.9, scratches: 0.8, vignette: 0.75, halation: 0.65, soft: 1.2, corner: 0.05 },
  // a cleaner print for long-form (less damage, same tone)
  clean: { shadow: '#0e0c0a', high: '#f2eee4', contrast: 1.3, gamma: 0.84, lift: 0.035, grain: 0.06, flicker: 0.03, weave: 0.9, dust: 0.25, scratches: 0.15, vignette: 0.5, halation: 0.45, soft: 0.7, corner: 0.03 },
};

const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const FRAG = `
precision highp float;
uniform sampler2D tScene;
uniform vec2 uRes;
uniform float uFrame, uGrain, uDust, uScratch, uVignette, uHalo, uSoft, uContrast, uGamma, uLift, uExposure, uFlash, uIris, uCorner, uMono;
uniform vec2 uWeave, uIrisC;
uniform vec3 uShadow, uHigh;
varying vec2 vUv;

float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float hash11(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
float luma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
// linear -> sRGB (the scene is rendered linear into the target)
vec3 toSRGB(vec3 c) { c = max(c, 0.0); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
vec3 tap(vec2 uv) { return toSRGB(texture2D(tScene, uv).rgb); }

void main() {
  float S = min(uRes.x, uRes.y) / 1080.0;               // scale factor so effects match at any size
  vec2 px = vUv * uRes - uWeave;                        // gate weave moves the picture
  vec2 uv = px / uRes;
  vec2 o = uSoft * S / uRes;
  vec3 c = tap(uv) * 0.44 + (tap(uv + vec2(o.x, 0.0)) + tap(uv - vec2(o.x, 0.0)) + tap(uv + vec2(0.0, o.y)) + tap(uv - vec2(0.0, o.y))) * 0.14;
  float l = luma(c);
  vec3 colour = c;
  // halation: a wide soft glow around bright areas
  float h = 0.0;
  for (int i = 0; i < 10; i++) {
    float a = float(i) * 0.6283185 + 0.3;
    vec2 d = vec2(cos(a), sin(a)) * (16.0 + 10.0 * mod(float(i), 2.0)) * S / uRes;
    h += max(0.0, luma(tap(uv + d)) - 0.62);
  }
  l += (h / 10.0) * uHalo;
  // film curve
  l = pow(clamp(l, 0.0, 1.0), uGamma);
  l = clamp((l - 0.5) * uContrast + 0.5, 0.0, 1.0);
  // lamp flicker + a bright splice frame
  l *= uExposure * (1.0 + uFlash * 0.45);
  // grain: clumps a little over a pixel wide, new every frame, strongest in the mid tones
  vec2 cell = floor(px / (1.7 * S));
  float g = (hash12(cell + vec2(uFrame * 17.13, uFrame * 7.31)) + hash12(floor(px / (3.1 * S)) + vec2(uFrame * 3.7, 11.0)) * 0.6 - 0.8);
  l += g * uGrain * (0.45 + 0.55 * (1.0 - abs(l - 0.5) * 2.0));
  // dust: a few specks per frame (mostly dark dirt on the print, sometimes a white fleck)
  for (int i = 0; i < 9; i++) {
    float fi = float(i);
    float on = step(1.0 - uDust * 0.55, hash11(uFrame * 1.7 + fi * 13.1));
    vec2 p = vec2(hash11(uFrame * 3.1 + fi * 7.7), hash11(uFrame * 5.3 + fi * 3.9)) * uRes;
    float r = (1.2 + 4.0 * pow(hash11(uFrame + fi * 19.7), 3.0)) * S;
    vec2 dd = (vUv * uRes - p) / vec2(1.0, 0.6 + 0.8 * hash11(fi + uFrame * 0.37));
    float speck = on * (1.0 - smoothstep(r * 0.6, r, length(dd)));
    float white = step(0.82, hash11(uFrame * 9.1 + fi));
    l = mix(l, mix(0.06, 0.95, white), speck * 0.85);
  }
  // a hair now and then: a thin dark arc
  {
    float on = step(1.0 - uDust * 0.12, hash11(floor(uFrame / 3.0) * 2.9 + 0.5));
    vec2 p = vec2(hash11(floor(uFrame / 3.0) * 4.1), hash11(floor(uFrame / 3.0) * 6.7)) * uRes;
    vec2 d = vUv * uRes - p; float rr = 60.0 * S; float ang = atan(d.y, d.x);
    float ring = abs(length(d) - rr) - 0.7 * S;
    float arc = step(0.0, sin(ang * 1.0 + hash11(uFrame) * 6.0)) * step(-1.9, ang) * step(ang, 0.6);
    l = mix(l, 0.08, on * arc * (1.0 - smoothstep(0.0, 1.2 * S, ring)) * 0.8);
  }
  // scratches: thin vertical lines that live for a few frames and wander a little
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float seg = floor(uFrame / (6.0 + fi * 5.0));
    float on = step(1.0 - uScratch * 0.6, hash11(seg * 3.3 + fi * 17.0));
    float x = hash11(seg * 7.9 + fi * 2.3) * uRes.x + sin(uFrame * 0.7 + fi) * 2.0 * S;
    float w = (0.6 + hash11(seg + fi) * 0.9) * S;
    float line = 1.0 - smoothstep(w * 0.4, w, abs(vUv.x * uRes.x - x));
    float broken = smoothstep(0.25, 0.6, hash11(floor(vUv.y * 40.0) + seg * 1.3 + fi));
    float bright = step(0.5, hash11(seg * 5.1 + fi));
    l = mix(l, mix(0.12, 0.92, bright), on * line * broken * 0.55);
  }
  // vignette: a lamp that is brighter in the middle
  vec2 q = (vUv - 0.5) * vec2(uRes.x / uRes.y, 1.0);
  float vr = length(q / vec2(max(1.0, uRes.x / uRes.y) * 0.62, 0.62));
  l *= 1.0 - uVignette * smoothstep(0.42, 1.25, vr);
  l = clamp(l, 0.0, 1.08);
  // monochrome toning (uMono = 0 keeps the colour for testing)
  vec3 toned = mix(uShadow, uHigh, l);
  vec3 col = mix(colour * (l / max(0.001, luma(colour))), toned, uMono);
  // iris: everything outside a circle goes black
  vec2 ip = (vUv - uIrisC) * uRes;
  float R = uIris * length(uRes) * 0.5;
  float im = uIris >= 1.49 ? 1.0 : smoothstep(R, R - 2.5 * S, length(ip)) * step(0.0005, uIris);
  col *= im;
  // rounded gate: the corners of the projected frame are dark and soft
  vec2 e = min(vUv * uRes, (1.0 - vUv) * uRes);
  float cr = uCorner * min(uRes.x, uRes.y);
  if (cr > 0.5) { vec2 cc = max(vec2(cr) - e, 0.0); float dcorner = length(cc) - cr; col *= smoothstep(0.0, -3.0 * S, dcorner); }
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;

// the pass: render(renderer, sceneTexture, params) draws the graded frame to the canvas
export function makeFilm(W, H) {
  const uniforms = {
    tScene: { value: null }, uRes: { value: new THREE.Vector2(W, H) }, uFrame: { value: 0 },
    uGrain: { value: 0 }, uDust: { value: 0 }, uScratch: { value: 0 }, uVignette: { value: 0 }, uHalo: { value: 0 }, uSoft: { value: 0 },
    uContrast: { value: 1 }, uGamma: { value: 1 }, uLift: { value: 0 }, uExposure: { value: 1 }, uFlash: { value: 0 },
    uIris: { value: 1.5 }, uIrisC: { value: new THREE.Vector2(0.5, 0.5) }, uCorner: { value: 0 }, uMono: { value: 1 },
    uWeave: { value: new THREE.Vector2() }, uShadow: { value: new THREE.Color() }, uHigh: { value: new THREE.Color() },
  };
  const mat = new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader: FRAG, depthTest: false, depthWrite: false });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat); quad.frustumCulled = false;
  const scene = new THREE.Scene(); scene.add(quad);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  // per-frame random walk for the weave and the lamp: seeded by the frame, smooth drift + small jitter
  const drift = (frame, k, period) => { const a = Math.floor(frame / period), f = smooth((frame % period) / period); const A = RNG('drift', k, a).f() * 2 - 1, B = RNG('drift', k, a + 1).f() * 2 - 1; return A + (B - A) * f; };
  return {
    uniforms,
    // p: merged stock + overrides; frame: integer frame number; iris: 0..1.5 (1.5 = fully open); flash: 0..1
    render(renderer, tex, p, frame, { iris = 1.5, irisC = [0.5, 0.5], flash = 0 } = {}) {
      const u = uniforms, J = RNG('jit', frame);
      u.tScene.value = tex; u.uFrame.value = frame % 100000;
      u.uGrain.value = p.grain; u.uDust.value = p.dust; u.uScratch.value = p.scratches; u.uVignette.value = p.vignette; u.uHalo.value = p.halation; u.uSoft.value = p.soft;
      u.uContrast.value = p.contrast; u.uGamma.value = p.gamma; u.uLift.value = p.lift; u.uCorner.value = p.corner ?? 0; u.uMono.value = p.mono === false ? 0 : 1;
      u.uShadow.value.set(p.shadow); u.uHigh.value.set(p.high);
      const s = Math.min(W, H) / 1080;
      u.uWeave.value.set((drift(frame, 'wx', 11) * 0.6 + (J.f() - 0.5) * 0.5) * p.weave * s, (drift(frame, 'wy', 7) * 0.8 + (J.f() - 0.5) * 0.9) * p.weave * 1.4 * s);
      u.uExposure.value = 1 + (drift(frame, 'lamp', 5) * 0.5 + (J.f() - 0.5)) * p.flicker;
      u.uFlash.value = flash; u.uIris.value = iris; u.uIrisC.value.set(irisC[0], 1 - irisC[1]);
      renderer.setRenderTarget(null); renderer.render(scene, cam);
    },
  };
}
// merge a stock name or object with overrides
export function stock(base, ...over) {
  const b = typeof base === 'string' ? STOCKS[base] || STOCKS.silver : { ...STOCKS.silver, ...(base || {}) };
  let out = { ...b };
  for (const o of over) if (o) { const st = o.stock ? STOCKS[o.stock] : null; out = { ...out, ...(st || {}), ...o }; }
  return out;
}
export const irisEase = (k) => smooth(clamp(k));
