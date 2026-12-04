// cel-story worlds: sky, light, ground, weather and scenery. Each returns objects already added to the scene.
import * as THREE from 'three';
import { toon, flat, geo, mesh, group, blotchTex, tileTex, plankTex, gradientTex, canvasTex, css, shade, RNG, clamp, lerp, noOutline } from './core.js';

export const PALETTES = {
  day: { skyTop: '#5d8fc9', skyBottom: '#dfe9f1', fog: '#dfe9f1', sun: '#fff6e8', sunI: 2.4, amb: '#cfe0f0', ambI: 1.15, ground: '#d9d2c3' },
  dusk: { skyTop: '#3b4d83', skyBottom: '#f2b27a', fog: '#e9b58c', sun: '#ffd0a0', sunI: 2.0, amb: '#c7a9b5', ambI: 1.0 },
  night: { skyTop: '#0b1430', skyBottom: '#2b4573', fog: '#1d2f52', sun: '#a9bfff', sunI: 1.25, amb: '#6f84bd', ambI: 1.05 },
  storm: { skyTop: '#6b7684', skyBottom: '#c9d0d6', fog: '#c9d0d6', sun: '#eef2f6', sunI: 1.4, amb: '#c4ccd6', ambI: 1.25 },
  arctic: { skyTop: '#6f9fd1', skyBottom: '#eaf2f8', fog: '#e8f0f6', sun: '#fff8ee', sunI: 2.2, amb: '#d4e4f2', ambI: 1.2 },
  desert: { skyTop: '#5f97d1', skyBottom: '#f3e3c3', fog: '#efd9b3', sun: '#fff1d6', sunI: 2.5, amb: '#e9d6b8', ambI: 1.1 },
  indoor: { skyTop: '#e8e2d6', skyBottom: '#e8e2d6', fog: '#e8e2d6', sun: '#fff4e2', sunI: 1.6, amb: '#f1ebe0', ambI: 1.35 },
};

// sky + sun + fill + fog. opts: { palette, top, bottom, fog: [near, far] | false, sunDir: [x,y,z], focus: [x,y,z], shadowSize }
export function setSky(S, opts = {}) {
  const P = { ...(PALETTES[opts.palette || 'day'] || PALETTES.day), ...opts };
  const top = opts.top || P.skyTop, bottom = opts.bottom || P.skyBottom;
  // a sky dome: gradient by view direction, so the horizon always meets the (fogged) ground in the same colour
  const skyMat = new THREE.ShaderMaterial({ uniforms: { top: { value: new THREE.Color(top) }, bottom: { value: new THREE.Color(bottom) }, curve: { value: opts.skyCurve ?? 0.55 } }, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform vec3 top; uniform vec3 bottom; uniform float curve; varying vec3 vDir; void main(){ float h = clamp(vDir.y, 0.0, 1.0); gl_FragColor = vec4(mix(bottom, top, pow(h, curve)), 1.0);\n#include <colorspace_fragment>\n}' });
  skyMat.userData.outlineParameters = { visible: false };
  const dome = new THREE.Mesh(new THREE.SphereGeometry(480, 32, 16), skyMat); dome.renderOrder = -10; dome.frustumCulled = false; dome.castShadow = dome.receiveShadow = false; S.scene.add(dome);
  S.late(() => dome.position.copy(S.camera.position));
  S.scene.background = new THREE.Color(bottom);
  if (opts.fog !== false) { const [n, f] = opts.fog || [30, 140]; S.scene.fog = new THREE.Fog(new THREE.Color(opts.fogColor || bottom), n, f); }
  const amb = new THREE.HemisphereLight(new THREE.Color(P.amb), new THREE.Color(shade(P.amb, -0.25)), P.ambI); S.scene.add(amb);
  const sun = new THREE.DirectionalLight(new THREE.Color(P.sun), P.sunI);
  const d = new THREE.Vector3(...(opts.sunDir || [0.55, 1, 0.45])).normalize();
  const focus = new THREE.Vector3(...(opts.focus || [0, 0, 0]));
  sun.position.copy(focus).addScaledVector(d, 40); sun.target.position.copy(focus);
  sun.castShadow = opts.shadows !== false;
  const sz = opts.shadowSize || 9;
  Object.assign(sun.shadow.camera, { left: -sz, right: sz, top: sz, bottom: -sz, near: 1, far: 100 });
  sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.025;
  S.scene.add(sun, sun.target);
  S.sun = sun; S.palette = P;
  return { sun, amb };
}
// move the shadow box (and sun) to follow a point, e.g. a running team
export function sunFollow(S, p) { if (!S.sun) return; const d = S.sun.position.clone().sub(S.sun.target.position); S.sun.target.position.set(p.x, p.y, p.z); S.sun.position.copy(S.sun.target.position).add(d); }

const GROUNDS = {
  grass: { base: '#5aa63a', cols: ['#3a8427', '#7cc24c', '#468f2e', '#93cf5f', '#2f7a22'] },
  field: { base: '#5fae3c', cols: ['#4a962f', '#7cc04f', '#3f8a2a'], lines: true },
  snow: { base: '#eaf1f7', cols: ['#cfdceb', '#ffffff', '#bfd1e4', '#dde8f3'], streaks: 60 },
  ice: { base: '#dfeaf3', cols: ['#c6d9ea', '#f4f8fb', '#b4cde2'], cracks: true },
  sand: { base: '#e2bd86', cols: ['#d4a96d', '#ebcb97', '#c99a5c', '#f0d6a8'], streaks: 30 },
  dirt: { base: '#a77b4f', cols: ['#8e6640', '#b98c5d', '#7d5735'] },
  road: { base: '#59595e', cols: ['#4d4d52', '#66666b'] },
  water: { base: '#3d7fb8', cols: ['#346fa3', '#4b8fc8', '#2d6595'] },
  tarmac: { base: '#7c7f86', cols: ['#6e7178', '#8a8d94'] },
};
// a big ground plane with a painterly texture. kind: grass|field|snow|ice|sand|dirt|road|water|tarmac
export function setGround(S, kind = 'grass', opts = {}) {
  const G = GROUNDS[kind] || GROUNDS.grass, size = opts.size || 400, rep = opts.repeat || size / 12;
  const map = blotchTex(`${kind}|${opts.tint || ''}`, opts.tint || G.base, G.cols, { n: 160, rMin: 14, rMax: 60, alpha: 0.28, size: 512, repeat: [rep, rep], streaks: G.streaks || 0 });
  const m = toon({ color: '#ffffff', map, outline: false });
  const g = mesh(geo.plane(size, size), m, { cast: false, receive: true }); g.rotation.x = -Math.PI / 2; g.position.y = opts.y || 0;
  S.scene.add(g);
  if (G.cracks || opts.cracks) S.scene.add(crackDecal(S, opts));
  return g;
}
function crackDecal(S, opts) {
  const tex = canvasTex('cracks', 1024, 1024, (x, w, h) => {
    x.clearRect(0, 0, w, h); const R = RNG('cracks'); x.strokeStyle = '#7fa6c6'; x.lineCap = 'round';
    for (let i = 0; i < 26; i++) { let px = R.f() * w, py = R.f() * h; x.lineWidth = R.r(1.5, 4); x.globalAlpha = R.r(0.5, 0.9); x.beginPath(); x.moveTo(px, py); for (let k = 0; k < 9; k++) { px += R.r(-60, 60); py += R.r(-60, 60); x.lineTo(px, py); } x.stroke(); }
  }, { repeat: [10, 10] });
  const m = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }); noOutline(m);
  const p = new THREE.Mesh(geo.plane(300, 300), m); p.rotation.x = -Math.PI / 2; p.position.y = 0.01; return p;
}

// flat cartoon clouds: clusters of squashed spheres, white with outlines
export function clouds(S, opts = {}) {
  const R = RNG('clouds', opts.seed ?? S.key), n = opts.count ?? 8, grp = new THREE.Group();
  const m = toon({ color: opts.color || '#ffffff', thick: 0.004, emissive: opts.emissive || '#9aa6b4', emissiveIntensity: 0.55 });
  for (let i = 0; i < n; i++) {
    const c = new THREE.Group(), puffs = R.i(3, 6), sc = R.r(4, 9) * (opts.scale || 1);
    for (let k = 0; k < puffs; k++) { const s = mesh(geo.sphere(1, 16, 10), m, { cast: false, receive: false }); s.position.set((k - puffs / 2) * R.r(0.8, 1.1), R.r(-0.1, 0.5), R.r(-0.3, 0.3)); s.scale.set(R.r(0.9, 1.4), R.r(0.6, 0.9), R.r(0.6, 0.9)); c.add(s); }
    const a = R.r(-Math.PI, Math.PI) * (opts.spread ?? 1), dist = R.r(opts.near ?? 60, opts.far ?? 120);
    c.position.set(Math.sin(a) * dist + (opts.cx || 0), R.r(opts.yMin ?? 18, opts.yMax ?? 40), -Math.abs(Math.cos(a) * dist) * (opts.behind === false ? Math.sign(Math.cos(a)) : 1) + (opts.cz || 0));
    c.scale.setScalar(sc); c.lookAt(0, c.position.y, 0); grp.add(c);
  }
  S.scene.add(grp); return grp;
}
// low-poly mountains / hills on the horizon
export function mountains(S, opts = {}) {
  const R = RNG('mtn', opts.seed ?? S.key), grp = new THREE.Group(), n = opts.count ?? 9;
  const base = opts.color || '#8ea3bd', snowCap = opts.snow ?? true;
  for (let i = 0; i < n; i++) {
    const h = R.r(opts.hMin ?? 14, opts.hMax ?? 34), r = h * R.r(0.9, 1.5), seg = opts.segments ?? R.i(5, 7);
    const m = mesh(geo.cone(1, 1, seg), toon(shade(base, R.r(-0.06, 0.05))), { cast: false });
    m.scale.set(r, h, r * R.r(0.7, 1)); const a = R.r(-1.25, 1.25) + (opts.dir || 0), d = R.r(opts.near ?? 70, opts.far ?? 120);
    m.position.set(Math.sin(a) * d, h / 2 - 0.5, -Math.cos(a) * d); m.rotation.y = R.r(0, 3);
    grp.add(m);
    if (snowCap) { const c = mesh(geo.cone(1, 1, seg), toon('#f7fafc'), { cast: false }); c.scale.set(r * 0.36, h * 0.36, r * 0.36 * R.r(0.7, 1)); c.position.copy(m.position); c.position.y = h - h * 0.18 - 0.5; c.rotation.y = m.rotation.y; grp.add(c); }
  }
  S.scene.add(grp); return grp;
}
// a pine (or round) tree
export function tree(kind = 'pine', opts = {}) {
  const g = new THREE.Group(), s = opts.scale || 1, R = RNG('tree', opts.seed ?? 0);
  if (kind === 'pine') {
    g.add(mesh(geo.cyl(0.09, 0.13, 0.9, 8), toon('#6b4a2e'), { at: [0, 0.45, 0] }));
    const green = toon(opts.color || '#2f6b45'), snow = toon('#f4f8fb');
    for (let i = 0; i < 3; i++) {
      const r = 1.05 - i * 0.28, h = 1.25 - i * 0.18, y = 0.9 + i * 0.7;
      g.add(mesh(geo.cone(r, h, 9), green, { at: [0, y + h / 2, 0] }));
      if (opts.snow) { const c = mesh(geo.cone(r * 0.62, h * 0.5, 9), snow, { at: [0, y + h * 0.78, 0] }); g.add(c); }
    }
  } else if (kind === 'round') {
    g.add(mesh(geo.cyl(0.12, 0.16, 1.4, 8), toon('#6b4a2e'), { at: [0, 0.7, 0] }));
    const green = toon(opts.color || '#4f9a3a');
    for (let i = 0; i < 4; i++) g.add(mesh(geo.ico(R.r(0.55, 0.8), 1), green, { at: [R.r(-0.4, 0.4), 1.9 + R.r(-0.2, 0.5), R.r(-0.4, 0.4)] }));
  } else if (kind === 'acacia') {
    g.add(mesh(geo.cyl(0.08, 0.12, 1.8, 7), toon('#6b4a2e'), { at: [0, 0.9, 0] }));
    const top = mesh(geo.sphere(1, 12, 8), toon(opts.color || '#5d8f3a'), { at: [0, 2.0, 0] }); top.scale.set(1.6, 0.35, 1.3); g.add(top);
  } else if (kind === 'palm') {
    g.add(mesh(geo.cyl(0.09, 0.14, 3, 7), toon('#8a6a42'), { at: [0, 1.5, 0], rot: [0, 0, 0.08] }));
    for (let i = 0; i < 6; i++) { const l = mesh(geo.box(0.25, 0.04, 1.6), toon('#3f8f3a'), { at: [0, 3, 0] }); l.rotation.set(-0.5, (i / 6) * Math.PI * 2, 0); l.translateZ(0.7); g.add(l); }
  }
  g.scale.setScalar(s); return g;
}
// scatter a prop maker over an area (avoids a clear zone). area: [x0, x1, z0, z1]
export function scatter(S, make, opts = {}) {
  const R = RNG('scatter', opts.seed ?? S.key), grp = new THREE.Group(), [x0, x1, z0, z1] = opts.area || [-40, 40, -60, -8];
  const clear = opts.clear; let placed = 0, tries = 0;
  while (placed < (opts.count ?? 20) && tries++ < 2000) {
    const x = R.r(x0, x1), z = R.r(z0, z1);
    if (clear && Math.abs(x - clear[0]) < clear[2] && Math.abs(z - clear[1]) < clear[3]) continue;
    const o = make(R, placed); o.position.set(x, 0, z); o.rotation.y = R.r(0, Math.PI * 2); grp.add(o); placed++;
  }
  S.scene.add(grp); return grp;
}

// falling snow / dust / rain: deterministic particles, time-driven (no state)
export function particles(S, opts = {}) {
  const n = opts.count ?? 1400, R = RNG('pt', opts.seed ?? S.key), box = opts.box || [30, 18, 30];
  const pos = new Float32Array(n * 3), seed = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) { seed[i * 4] = R.f(); seed[i * 4 + 1] = R.f(); seed[i * 4 + 2] = R.f(); seed[i * 4 + 3] = R.f(); }
  const gm = new THREE.BufferGeometry(); gm.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const sprite = canvasTex('flake', 64, 64, (x) => { const gr = x.createRadialGradient(32, 32, 0, 32, 32, 30); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.55, 'rgba(255,255,255,0.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, 64, 64); });
  const m = new THREE.PointsMaterial({ size: opts.size ?? 0.09, map: sprite, transparent: true, depthWrite: false, color: new THREE.Color(opts.color || '#ffffff'), opacity: opts.opacity ?? 0.95, sizeAttenuation: true });
  noOutline(m);
  const pts = new THREE.Points(gm, m); pts.frustumCulled = false; S.scene.add(pts);
  const fall = opts.fall ?? 1.4, wind = opts.wind || [1.2, 0, 0.3];
  S.late((t) => {
    const c = opts.follow ? opts.follow() : new THREE.Vector3(...(opts.center || [0, 0, 0]));
    for (let i = 0; i < n; i++) {
      const a = seed[i * 4], b = seed[i * 4 + 1], cc = seed[i * 4 + 2], d = seed[i * 4 + 3];
      const sp = fall * (0.6 + d * 0.8);
      let y = (b * box[1] - t * sp) % box[1]; if (y < 0) y += box[1];
      let x = (a * box[0] + t * wind[0] * (0.7 + d * 0.6) + Math.sin(t * 1.3 + d * 20) * 0.3) % box[0]; if (x < 0) x += box[0];
      let z = (cc * box[2] + t * wind[2]) % box[2]; if (z < 0) z += box[2];
      pos[i * 3] = c.x + x - box[0] / 2; pos[i * 3 + 1] = y; pos[i * 3 + 2] = c.z + z - box[2] / 2;
    }
    gm.attributes.position.needsUpdate = true;
  });
  return pts;
}
// a starry night dome + optional moon and aurora
export function nightSky(S, opts = {}) {
  const R = RNG('stars', opts.seed ?? 1), n = opts.stars ?? 900, pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const a = R.f() * Math.PI * 2, e = Math.asin(R.r(0.05, 1)), r = 180; pos[i * 3] = Math.cos(a) * Math.cos(e) * r; pos[i * 3 + 1] = Math.sin(e) * r; pos[i * 3 + 2] = Math.sin(a) * Math.cos(e) * r; }
  const gm = new THREE.BufferGeometry(); gm.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const m = new THREE.PointsMaterial({ size: 1.3, color: '#ffffff', sizeAttenuation: false, fog: false, transparent: true, opacity: 0.9 }); noOutline(m);
  const stars = new THREE.Points(gm, m); S.scene.add(stars);
  if (opts.moon !== false) { const mo = mesh(geo.sphere(6, 24, 16), flat('#f4f0d8', { fog: false, outline: true }), { cast: false, receive: false }); mo.position.set(...(opts.moonAt || [-60, 70, -150])); S.scene.add(mo); }
  if (opts.aurora) {
    const tex = canvasTex('aurora', 512, 128, (x, w, h) => { const gr = x.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(120,255,190,0)'); gr.addColorStop(0.55, 'rgba(90,240,170,0.75)'); gr.addColorStop(0.8, 'rgba(60,200,150,0.35)'); gr.addColorStop(1, 'rgba(60,200,150,0)'); x.fillStyle = gr; x.fillRect(0, 0, w, h); });
    for (let k = 0; k < 3; k++) {
      const gm2 = new THREE.PlaneGeometry(260, 40, 48, 1); const base = gm2.attributes.position.array.slice();
      const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false, opacity: 0.55 - k * 0.12, blending: THREE.AdditiveBlending }); noOutline(mat);
      const ribbon = new THREE.Mesh(gm2, mat); ribbon.position.set(0, 60 + k * 8, -140 - k * 10); S.scene.add(ribbon);
      S.every((t) => { const p = gm2.attributes.position.array; for (let i = 0; i < p.length; i += 3) { const x = base[i]; p[i + 2] = Math.sin(x * 0.03 + t * 0.4 + k) * 14 + Math.sin(x * 0.011 - t * 0.25) * 10; p[i + 1] = base[i + 1] + Math.sin(x * 0.02 + t * 0.3 + k * 2) * 4; } gm2.attributes.position.needsUpdate = true; });
    }
  }
  return stars;
}

// an interior: floor + back/side walls + optional window and ceiling lamp
export function room(S, opts = {}) {
  const w = opts.width ?? 8, d = opts.depth ?? 7, h = opts.height ?? 3.2, grp = new THREE.Group();
  const floorMap = opts.floor === 'wood' ? plankTex('floor', opts.floorColor || '#b98a55', { n: 8, repeat: [3, 3] }) : tileTex(`floor|${opts.floorA}|${opts.floorB}`, opts.floorA || '#e9e4da', opts.floorB || '#aebfcf', { n: 8, repeat: [w / 2, d / 2] });
  const fl = mesh(geo.plane(w, d), toon({ color: '#ffffff', map: floorMap, outline: false }), { cast: false }); fl.rotation.x = -Math.PI / 2; grp.add(fl);
  const wallC = opts.wall || '#e8e3d6', wainC = opts.wainscot ?? '#3f78c4';
  const back = mesh(geo.box(w, h, 0.12), toon(wallC), { at: [0, h / 2, -d / 2] }); grp.add(back);
  if (wainC) grp.add(mesh(geo.box(w, 1.0, 0.14), toon(wainC), { at: [0, 0.5, -d / 2 + 0.01] }));
  for (const s of [-1, 1]) { if (opts.sides === false) break; const sw = mesh(geo.box(0.12, h, d), toon(shade(wallC, -0.04)), { at: [s * w / 2, h / 2, 0] }); grp.add(sw); if (wainC) grp.add(mesh(geo.box(0.14, 1.0, d), toon(wainC), { at: [s * (w / 2 - 0.01), 0.5, 0] })); }
  if (opts.window !== false) {
    const ww = opts.windowW ?? 2.6, wh = opts.windowH ?? 1.4, wy = 1.75, view = opts.view || '#bcd6ea';
    grp.add(mesh(geo.box(ww, wh, 0.05), flat(view), { at: [0, wy, -d / 2 + 0.07], cast: false }));
    const fr = toon('#f4f4f0');
    for (const [x, y, ww2, hh] of [[0, wy + wh / 2, ww + 0.12, 0.08], [0, wy - wh / 2, ww + 0.2, 0.1], [-ww / 2, wy, 0.08, wh], [ww / 2, wy, 0.08, wh], [0, wy, 0.06, wh]]) grp.add(mesh(geo.box(ww2, hh, 0.1), fr, { at: [x, y, -d / 2 + 0.1] }));
  }
  if (opts.lamp) { const lp = group(grp, [opts.lamp[0] || 0, h - 0.7, opts.lamp[1] || 0]); lp.add(mesh(geo.cone(0.38, 0.32, 18, true), toon('#f1efe8'))); lp.add(mesh(geo.cyl(0.012, 0.012, 0.7, 6), toon('#333'), { at: [0, 0.45, 0] })); const bulb = mesh(geo.sphere(0.1, 10, 8), flat('#fff7da'), { at: [0, -0.15, 0] }); lp.add(bulb); }
  if (opts.ceiling) { const c = mesh(geo.box(w, 0.1, d), toon(shade(wallC, 0.03)), { at: [0, h, 0] }); grp.add(c); }
  S.scene.add(grp); return grp;
}
