// silver-reel core: seeded randomness, easing, soft 'studio' materials, procedural textures, geometry helpers.
// (Started from cel-story's core, MIT, same author. toon() keeps its name so cel-story props and people work as they are,
// but here it makes a soft MeshStandardMaterial: the film pass wants smooth light, not cel bands.)
// Everything here is deterministic: no Math.random(), no clocks.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

// ---------- seeded randomness ----------
export function hashStr(s) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
export function RNG(...seed) {
  let a = hashStr(seed.join('|')) || 1;
  const f = () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return { f, r: (lo, hi) => lo + (hi - lo) * f(), i: (lo, hi) => Math.floor(lo + (hi - lo + 1) * f()), pick: (arr) => arr[Math.floor(f() * arr.length)], sign: () => (f() < 0.5 ? -1 : 1) };
}

// ---------- easing / time ----------
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, k) => a + (b - a) * k;
export const smooth = (k) => { k = clamp(k); return k * k * (3 - 2 * k); };
export const EASE = {
  linear: (k) => clamp(k),
  in: (k) => { k = clamp(k); return k * k * k; },
  out: (k) => { k = clamp(k); return 1 - Math.pow(1 - k, 3); },
  inOut: (k) => { k = clamp(k); return k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2; },
  smooth,
  back: (k) => { k = clamp(k); const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(k - 1, 3) + c1 * Math.pow(k - 1, 2); },
};
export const ev = (t, t0, d) => clamp((t - t0) / Math.max(1e-6, d));
export const v3 = (a) => (a instanceof THREE.Vector3 ? a.clone() : new THREE.Vector3(a[0] || 0, a[1] || 0, a[2] || 0));
export const DEG = Math.PI / 180;

// ---------- colour helpers ----------
export function shade(hex, k) { // k < 0 darker, k > 0 lighter (in sRGB space)
  const c = new THREE.Color(hex); const hsl = {}; c.getHSL(hsl, THREE.SRGBColorSpace);
  return new THREE.Color().setHSL(hsl.h, hsl.s, clamp(hsl.l + k), THREE.SRGBColorSpace);
}
export const css = (c) => '#' + new THREE.Color(c).getHexString(THREE.SRGBColorSpace);

// ---------- toon materials ----------
let GRAD = null;
export function gradientMap() {
  if (GRAD) return GRAD;
  const tones = new Uint8Array([105, 190, 255]); // three cel bands: shadow, mid, lit
  GRAD = new THREE.DataTexture(tones, tones.length, 1, THREE.RedFormat);
  GRAD.minFilter = GRAD.magFilter = THREE.NearestFilter; GRAD.generateMipmaps = false; GRAD.needsUpdate = true;
  return GRAD;
}
const MATS = new Map();
// three.js sorts opaque draws by material id, so materials must be created fresh per shot (in the same order every time)
// or coplanar surfaces z-fight differently depending on what was rendered before. runtime.js calls this on every shot build.
export function resetMaterials() { for (const m of MATS.values()) m.dispose(); MATS.clear(); }
// toon(colour | { color, map, vertexColors, emissive, opacity, side, rough, metal }): a soft studio material
export function toon(spec) {
  const o = typeof spec === 'object' && !(spec instanceof THREE.Color) ? spec : { color: spec };
  const key = o.map || o.vertexColors || o.opacity != null || o.emissive || o.side || o.rough != null || o.metal != null ? null : `${css(o.color ?? '#ffffff')}`;
  if (key && MATS.has(key)) return MATS.get(key);
  const m = new THREE.MeshStandardMaterial({ color: new THREE.Color(o.color ?? '#ffffff'), roughness: o.rough ?? 0.82, metalness: o.metal ?? 0, map: o.map || null, vertexColors: !!o.vertexColors });
  if (o.emissive) { m.emissive = new THREE.Color(o.emissive); m.emissiveIntensity = o.emissiveIntensity ?? 1; }
  if (o.opacity != null) { m.transparent = true; m.opacity = o.opacity; m.depthWrite = o.opacity > 0.95; }
  if (o.side) m.side = o.side;
  m.userData.outlineParameters = o.outline === false || (o.opacity != null && o.outline !== true) ? { visible: false } : { thickness: o.thick ?? 0.0075, color: [0.04, 0.035, 0.035], alpha: 1, visible: true };
  if (key) MATS.set(key, m);
  return m;
}
export function flat(color, opts = {}) { // unlit (sky bits, glows, decals)
  const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(color), map: opts.map || null, transparent: opts.opacity != null || !!opts.transparent, opacity: opts.opacity ?? 1, depthWrite: opts.depthWrite ?? true, side: opts.side || THREE.FrontSide, fog: opts.fog ?? true });
  m.userData.outlineParameters = { visible: !!opts.outline, thickness: 0.004, color: [0.06, 0.05, 0.05] };
  return m;
}
export function noOutline(m) { m.userData.outlineParameters = { visible: false }; return m; }
export const mat = toon; // the same soft material under a clearer name

// ---------- geometry helpers (cached) ----------
const GEO = new Map();
const g = (key, make) => { if (!GEO.has(key)) GEO.set(key, make()); return GEO.get(key); };
export const geo = {
  sphere: (r = 1, ws = 20, hs = 14) => g(`s${r}|${ws}|${hs}`, () => new THREE.SphereGeometry(r, ws, hs)),
  capS: (r, thetaLen, ws = 22, hs = 12) => g(`cs${r}|${thetaLen}|${ws}|${hs}`, () => new THREE.SphereGeometry(r, ws, hs, 0, Math.PI * 2, 0, thetaLen)),
  // a hood: sphere shell with the front opened (phi skips the +z side), down to below the chin
  hood: (r) => g(`hood${r}`, () => new THREE.SphereGeometry(r, 22, 14, Math.PI / 2 + 0.95, Math.PI * 2 - 1.9, 0, 2.5)),
  capsule: (r, len, cs = 6, rs = 14) => g(`c${r}|${len}|${cs}|${rs}`, () => new THREE.CapsuleGeometry(r, len, cs, rs)),
  box: (w, h, d) => g(`b${w}|${h}|${d}`, () => new THREE.BoxGeometry(w, h, d)),
  rbox: (w, h, d, r = 0.02, seg = 3) => g(`rb${w}|${h}|${d}|${r}|${seg}`, () => new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2.01, h / 2.01, d / 2.01))),
  cyl: (rt, rb, h, rs = 16, open = false) => g(`cy${rt}|${rb}|${h}|${rs}|${open}`, () => new THREE.CylinderGeometry(rt, rb, h, rs, 1, open)),
  cone: (r, h, rs = 16) => g(`co${r}|${h}|${rs}`, () => new THREE.ConeGeometry(r, h, rs)),
  torus: (r, tube, rs = 10, ts = 24, arc = Math.PI * 2) => g(`to${r}|${tube}|${rs}|${ts}|${arc}`, () => new THREE.TorusGeometry(r, tube, rs, ts, arc)),
  plane: (w, h, sx = 1, sy = 1) => g(`pl${w}|${h}|${sx}|${sy}`, () => new THREE.PlaneGeometry(w, h, sx, sy)),
  ico: (r, d = 0) => g(`ic${r}|${d}`, () => new THREE.IcosahedronGeometry(r, d)),
  dodeca: (r) => g(`do${r}`, () => new THREE.DodecahedronGeometry(r, 0)),
};
// a mesh with shadows on
export function mesh(geometry, material, opts = {}) {
  const m = new THREE.Mesh(geometry, material);
  m.castShadow = opts.cast ?? true; m.receiveShadow = opts.receive ?? true;
  if (opts.at) m.position.set(...opts.at);
  if (opts.rot) m.rotation.set(...opts.rot);
  if (opts.scale != null) { if (Array.isArray(opts.scale)) m.scale.set(...opts.scale); else m.scale.setScalar(opts.scale); }
  return m;
}
export function group(parent, at) { const gr = new THREE.Group(); if (at) gr.position.set(...at); if (parent) parent.add(gr); return gr; }
// paint vertex colours by a function of local position (geometry is cloned)
export function painted(geometry, fn) {
  const gm = geometry.clone(); const p = gm.attributes.position, cols = new Float32Array(p.count * 3), c = new THREE.Color(), v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); c.copy(fn(v)); cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b; }
  gm.setAttribute('color', new THREE.BufferAttribute(cols, 3)); return gm;
}
export const col = (hex) => new THREE.Color(hex);
export const mixCol = (a, b, k) => new THREE.Color(a).lerp(new THREE.Color(b), clamp(k));

// ---------- procedural textures (canvas, seeded) ----------
const TEX = new Map();
export function canvasTex(key, w, h, draw, { repeat = [1, 1], srgb = true, nearest = false } = {}) {
  const k = `${key}|${repeat}`;
  if (TEX.has(k)) return TEX.get(k);
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  draw(cv.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(cv);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); t.anisotropy = 8;
  if (nearest) { t.magFilter = THREE.NearestFilter; }
  TEX.set(k, t); return t;
}
// soft painterly blotches over a base colour (ground, walls, sand, snow)
export function blotchTex(key, base, colours, { n = 140, rMin = 10, rMax = 70, alpha = 0.22, size = 512, repeat = [1, 1], streaks = 0, streakCol = null } = {}) {
  return canvasTex(`blotch|${key}`, size, size, (x, w, h) => {
    x.fillStyle = css(base); x.fillRect(0, 0, w, h);
    const R = RNG('blotch', key);
    for (let i = 0; i < n; i++) {
      const cx = R.f() * w, cy = R.f() * h, r = R.r(rMin, rMax), c = new THREE.Color(R.pick(colours));
      for (const [ox, oy] of [[0, 0], [w, 0], [-w, 0], [0, h], [0, -h]]) { // wrap so the tile repeats seamlessly
        const gr = x.createRadialGradient(cx + ox, cy + oy, 0, cx + ox, cy + oy, r);
        gr.addColorStop(0, `rgba(${(c.r * 255) | 0},${(c.g * 255) | 0},${(c.b * 255) | 0},${alpha})`);
        gr.addColorStop(1, `rgba(${(c.r * 255) | 0},${(c.g * 255) | 0},${(c.b * 255) | 0},0)`);
        x.fillStyle = gr; x.beginPath(); x.arc(cx + ox, cy + oy, r, 0, Math.PI * 2); x.fill();
      }
    }
    if (streaks) {
      x.strokeStyle = css(streakCol || shade(base, -0.08)); x.lineCap = 'round';
      for (let i = 0; i < streaks; i++) { x.globalAlpha = R.r(0.08, 0.22); x.lineWidth = R.r(1, 3); const sx = R.f() * w, sy = R.f() * h, len = R.r(20, 90), a = R.r(-0.3, 0.3); x.beginPath(); x.moveTo(sx, sy); x.lineTo(sx + Math.cos(a) * len, sy + Math.sin(a) * len); x.stroke(); }
      x.globalAlpha = 1;
    }
  }, { repeat });
}
export function camoTex(key, cols, repeat = [2, 2]) {
  return canvasTex(`camo|${key}`, 256, 256, (x, w, h) => {
    x.fillStyle = cols[0]; x.fillRect(0, 0, w, h); const R = RNG('camo', key);
    for (let i = 0; i < 46; i++) {
      x.fillStyle = cols[1 + (i % (cols.length - 1))]; const cx = R.f() * w, cy = R.f() * h, r = R.r(8, 26);
      for (const [ox, oy] of [[0, 0], [w, 0], [-w, 0], [0, h], [0, -h]]) { x.beginPath(); for (let k = 0; k < 9; k++) { const a = (k / 9) * Math.PI * 2, rr = r * R.r(0.6, 1.2); x.lineTo(cx + ox + Math.cos(a) * rr, cy + oy + Math.sin(a) * rr * 0.7); } x.closePath(); x.fill(); }
    }
  }, { repeat });
}
export function tileTex(key, a, b, { n = 8, grout = '#00000022', size = 512, repeat = [1, 1] } = {}) {
  return canvasTex(`tile|${key}`, size, size, (x, w, h) => {
    const s = w / n; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { x.fillStyle = (i + j) % 2 ? css(a) : css(b); x.fillRect(i * s, j * s, s, s); }
    x.strokeStyle = grout; x.lineWidth = 3; for (let i = 0; i <= n; i++) { x.beginPath(); x.moveTo(i * s, 0); x.lineTo(i * s, h); x.stroke(); x.beginPath(); x.moveTo(0, i * s); x.lineTo(w, i * s); x.stroke(); }
  }, { repeat });
}
export function plankTex(key, base, { n = 6, size = 256, repeat = [1, 1], vertical = false } = {}) {
  return canvasTex(`plank|${key}|${css(base)}|${n}|${size}|${vertical}`, size, size, (x, w, h) => {
    const R = RNG('plank', key); const s = h / n;
    for (let i = 0; i < n; i++) { x.fillStyle = css(shade(base, R.r(-0.05, 0.04))); if (vertical) x.fillRect(i * s, 0, s, h); else x.fillRect(0, i * s, w, s); }
    x.strokeStyle = css(shade(base, -0.22)); x.lineWidth = 3;
    for (let i = 0; i <= n; i++) { x.beginPath(); if (vertical) { x.moveTo(i * s, 0); x.lineTo(i * s, h); } else { x.moveTo(0, i * s); x.lineTo(w, i * s); } x.stroke(); }
    x.globalAlpha = 0.25; x.lineWidth = 1.2; for (let i = 0; i < 40; i++) { const y0 = R.f() * h, x0 = R.f() * w; x.beginPath(); if (vertical) { x.moveTo(x0, y0); x.lineTo(x0 + R.r(-2, 2), y0 + R.r(20, 60)); } else { x.moveTo(x0, y0); x.lineTo(x0 + R.r(20, 60), y0 + R.r(-2, 2)); } x.stroke(); }
    x.globalAlpha = 1;
  }, { repeat });
}
export function gradientTex(key, stops, { w = 4, h = 512 } = {}) { // vertical gradient, stops: [[0,'#top'], [1,'#bottom']]
  return canvasTex(`grad|${key}`, w, h, (x) => { const gr = x.createLinearGradient(0, 0, 0, h); for (const [o, c] of stops) gr.addColorStop(o, css(c)); x.fillStyle = gr; x.fillRect(0, 0, w, h); });
}
// text drawn onto a texture (signs, labels, maps)
export function textTex(key, draw, w = 512, h = 256) { return canvasTex(`text|${key}`, w, h, draw); }

export function disposeTree(obj) {
  obj.traverse((o) => { if (o.geometry && !o.geometry.userData?.cached) { /* geometries are cached; keep */ } });
}
export { THREE };
