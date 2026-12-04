// cel-story props. Every maker returns a THREE.Group standing on y = 0, facing +z.
import * as THREE from 'three';
import { toon, flat, geo, mesh, group, plankTex, canvasTex, textTex, shade, css, RNG, noOutline } from './core.js';

const P = {};
export default P;

P.table = (o = {}) => { const g = new THREE.Group(), w = o.w ?? 1.4, d = o.d ?? 0.8, h = o.h ?? 0.78, c = toon(o.color || '#9aa6b2');
  g.add(mesh(geo.rbox(w, 0.06, d, 0.015), o.top ? toon(o.top) : c, { at: [0, h, 0] }));
  for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) g.add(mesh(geo.cyl(0.03, 0.03, h, 8), c, { at: [x * (w / 2 - 0.08), h / 2, z * (d / 2 - 0.08)] }));
  return g; };
P.chair = (o = {}) => { const g = new THREE.Group(), c = toon(o.color || '#8a5a34');
  g.add(mesh(geo.rbox(0.45, 0.05, 0.45, 0.01), c, { at: [0, 0.46, 0] })); g.add(mesh(geo.rbox(0.45, 0.5, 0.05, 0.01), c, { at: [0, 0.72, -0.2] }));
  for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) g.add(mesh(geo.cyl(0.022, 0.022, 0.46, 6), c, { at: [x * 0.19, 0.23, z * 0.19] }));
  return g; };
P.crate = (o = {}) => { const g = new THREE.Group(), s = o.size ?? 0.6; g.add(mesh(geo.rbox(s, s, s, 0.02), toon({ color: '#ffffff', map: plankTex('crate', o.color || '#b8874f', { n: 4 }) }), { at: [0, s / 2, 0] })); return g; };
P.rock = (o = {}) => { const g = new THREE.Group(), R = RNG('rock', o.seed ?? 0), s = o.size ?? 0.6; const r = mesh(geo.dodeca(1), toon(o.color || '#8d8a84'), { at: [0, s * 0.35, 0] }); r.scale.set(s * R.r(0.8, 1.3), s * R.r(0.5, 0.8), s * R.r(0.8, 1.2)); r.rotation.set(R.r(0, 3), R.r(0, 3), R.r(0, 3)); g.add(r); if (o.snow) { const c = mesh(geo.dodeca(1), toon('#f4f8fb'), { at: [0, s * 0.62, 0] }); c.scale.set(s * 0.8, s * 0.25, s * 0.8); g.add(c); } return g; };
P.fence = (o = {}) => { const g = new THREE.Group(), n = o.posts ?? 6, gap = o.gap ?? 1.2, c = toon(o.color || '#8a6a44');
  for (let i = 0; i < n; i++) g.add(mesh(geo.box(0.1, 1.0, 0.1), c, { at: [i * gap - (n - 1) * gap / 2, 0.5, 0] }));
  for (const y of [0.4, 0.8]) g.add(mesh(geo.box((n - 1) * gap + 0.2, 0.08, 0.05), c, { at: [0, y, 0.06] }));
  return g; };
P.flag = (o = {}) => { // pole + cloth; o.draw(ctx, w, h) paints the cloth, or o.colors = ['#..', '#..'] stripes
  const g = new THREE.Group(), h = o.h ?? 5; g.add(mesh(geo.cyl(0.04, 0.05, h, 8), toon('#d8d8d8'), { at: [0, h / 2, 0] })); g.add(mesh(geo.sphere(0.07, 8, 6), toon('#e8c04a'), { at: [0, h + 0.04, 0] }));
  const tex = canvasTex(`flag|${o.key || (o.colors || []).join('')}`, 256, 160, o.draw || ((x, w, hh) => { const cs = o.colors || ['#c0392b', '#f4f4f4']; cs.forEach((c, i) => { x.fillStyle = c; x.fillRect(0, (i * hh) / cs.length, w, hh / cs.length + 1); }); }));
  const cloth = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.95, 12, 4), toon({ color: '#ffffff', map: tex, side: THREE.DoubleSide })); cloth.position.set(0.78, h - 0.5, 0); cloth.castShadow = true;
  const base = cloth.geometry.attributes.position.array.slice(); g.add(cloth);
  g.userData.update = (t) => { const p = cloth.geometry.attributes.position.array; for (let i = 0; i < p.length; i += 3) { const x = base[i] + 0.75; p[i + 2] = Math.sin(x * 3 - t * 5) * 0.08 * x; } cloth.geometry.attributes.position.needsUpdate = true; cloth.geometry.computeVertexNormals(); };
  return g; };
P.sign = (o = {}) => { // a board on two posts with painted text
  const g = new THREE.Group(), w = o.w ?? 1.6, h = o.h ?? 0.7, y = o.y ?? 1.2;
  const tex = textTex(`sign|${o.text}|${o.bg}|${o.fg}`, (x, W, H) => { x.fillStyle = o.bg || '#f4efe2'; x.fillRect(0, 0, W, H); x.fillStyle = o.fg || '#2a2420'; x.textAlign = 'center'; x.textBaseline = 'middle'; let fs = 120; x.font = `800 ${fs}px CelHead, Arial Black, sans-serif`; while (x.measureText(o.text || '').width > W * 0.88 && fs > 20) { fs -= 4; x.font = `800 ${fs}px CelHead, Arial Black, sans-serif`; } x.fillText(o.text || '', W / 2, H / 2 + fs * 0.05); }, 512, Math.round(512 * h / w));
  g.add(mesh(geo.rbox(w, h, 0.06, 0.015), [toon(o.frame || '#6b4a2e'), toon(o.frame || '#6b4a2e'), toon(o.frame || '#6b4a2e'), toon(o.frame || '#6b4a2e'), toon({ color: '#ffffff', map: tex }), toon(o.frame || '#6b4a2e')], { at: [0, y, 0] }));
  if (o.posts !== false) for (const s of [-1, 1]) g.add(mesh(geo.box(0.07, y, 0.07), toon(o.frame || '#6b4a2e'), { at: [s * (w / 2 - 0.12), y / 2, -0.05] }));
  return g; };
P.house = (o = {}) => { // wooden house with a pitched roof; o.lit lights the windows (night)
  const g = new THREE.Group(), w = o.w ?? 4, d = o.d ?? 3.5, h = o.h ?? 2.6, c = o.color || '#a5643a';
  const wall = toon({ color: '#ffffff', map: plankTex(`house|${c}`, c, { n: 7, repeat: [2, 1] }) });
  g.add(mesh(geo.box(w, h, d), wall, { at: [0, h / 2, 0] }));
  const roofC = toon(o.roof || '#5b4a42'), rh = o.roofH ?? 1.3, run = Math.hypot(w / 2, rh), ang = Math.atan2(rh, w / 2);
  for (const s of [-1, 1]) { const r = mesh(geo.box(run + 0.25, 0.12, d + 0.4), roofC, { at: [s * w / 4, h + rh / 2, 0] }); r.rotation.z = -s * ang; g.add(r); }
  const gable = new THREE.Shape([new THREE.Vector2(-w / 2, 0), new THREE.Vector2(w / 2, 0), new THREE.Vector2(0, rh)]);
  for (const s of [-1, 1]) { const gm = mesh(new THREE.ShapeGeometry(gable), toon({ color: c, side: THREE.DoubleSide }), { at: [0, h, s * d / 2] }); g.add(gm); }
  if (o.snow) for (const s of [-1, 1]) { const r = mesh(geo.box(run + 0.2, 0.1, d + 0.36), toon('#f4f8fb'), { at: [s * w / 4, h + rh / 2 + 0.1, 0] }); r.rotation.z = -s * ang; g.add(r); }
  const win = o.lit ? flat('#ffd77a') : toon('#9cc3df');
  for (const x of [-w / 4, w / 4]) { g.add(mesh(geo.box(0.7, 0.8, 0.06), win, { at: [x, h * 0.55, d / 2 + 0.02], cast: false })); g.add(mesh(geo.box(0.82, 0.1, 0.1), toon('#efe9de'), { at: [x, h * 0.55 - 0.45, d / 2 + 0.04] })); }
  g.add(mesh(geo.box(0.8, 1.6, 0.06), toon(o.door || '#5a3a24'), { at: [0, 0.8, d / 2 + 0.02] }));
  if (o.chimney !== false) g.add(mesh(geo.box(0.4, 1.2, 0.4), toon('#8a4e3a'), { at: [w / 4, h + rh * 0.7, -d / 4] }));
  if (o.lit) { const L = new THREE.PointLight('#ffcf7a', 3, 8, 2); L.position.set(0, h * 0.6, d / 2 + 1); g.add(L); }
  return g; };
P.church = (o = {}) => { const g = P.house({ ...o, w: 3.4, d: 5, h: 3, color: o.color || '#e9e3d6' }); const t = group(g, [0, 0, 2.2]); t.add(mesh(geo.box(1.3, 6, 1.3), toon(o.color || '#e9e3d6'), { at: [0, 3, 0] })); t.add(mesh(geo.cone(1.05, 2.4, 4), toon(o.roof || '#5b4a42'), { at: [0, 7.2, 0], rot: [0, Math.PI / 4, 0] })); t.add(mesh(geo.box(0.08, 0.9, 0.08), toon('#333'), { at: [0, 8.8, 0] })); t.add(mesh(geo.box(0.5, 0.08, 0.08), toon('#333'), { at: [0, 9.0, 0] })); return g; };
P.sled = (o = {}) => { // a wooden dog sled with a cargo bundle
  const g = new THREE.Group(), wood = toon(o.wood || '#b07a45'), dark = toon('#5a3a22'), L = 2.4;
  for (const s of [-1, 1]) {
    const run = mesh(geo.box(0.05, 0.05, L), wood, { at: [s * 0.3, 0.04, 0] }); g.add(run);
    const tip = mesh(geo.torus(0.22, 0.025, 6, 12, Math.PI / 2), wood, { at: [s * 0.3, 0.26, L / 2 - 0.02], rot: [0, Math.PI / 2, 0] }); g.add(tip);
    for (const z of [-0.9, -0.2, 0.5]) g.add(mesh(geo.box(0.04, 0.32, 0.04), wood, { at: [s * 0.3, 0.2, z] }));
    g.add(mesh(geo.box(0.04, 0.9, 0.04), wood, { at: [s * 0.3, 0.55, -1.05], rot: [-0.25, 0, 0] }));
  }
  for (const z of [-0.8, -0.4, 0, 0.4, 0.8]) g.add(mesh(geo.box(0.66, 0.03, 0.12), wood, { at: [0, 0.36, z] }));
  g.add(mesh(geo.box(0.7, 0.05, 0.05), wood, { at: [0, 0.98, -1.17] })); // handlebar
  const cargo = mesh(geo.rbox(0.55, 0.32, 0.9, 0.08), toon(o.cargo || '#d9cdb5'), { at: [0, 0.55, -0.05] }); g.add(cargo);
  for (const z of [-0.3, 0.2]) g.add(mesh(geo.box(0.6, 0.35, 0.04), dark, { at: [0, 0.55, z] }));
  return g; };
P.train = (o = {}) => { // steam locomotive + one car, facing +z
  const g = new THREE.Group(), dark = toon(o.color || '#2c2f36'), red = toon(o.trim || '#a83a2c'), metal = toon('#5b606a');
  g.add(mesh(geo.box(1.8, 0.35, 6.4), dark, { at: [0, 0.75, 0] }));
  const boiler = mesh(geo.cyl(0.62, 0.62, 3.6, 18), dark, { at: [0, 1.55, 1.0], rot: [Math.PI / 2, 0, 0] }); g.add(boiler);
  g.add(mesh(geo.cyl(0.64, 0.64, 0.1, 18), red, { at: [0, 1.55, 2.8], rot: [Math.PI / 2, 0, 0] }));
  g.add(mesh(geo.cyl(0.18, 0.26, 1.0, 12), dark, { at: [0, 2.55, 2.2] }));
  g.add(mesh(geo.sphere(0.3, 12, 8), red, { at: [0, 2.2, 1.0], scale: [1, 0.7, 1] }));
  g.add(mesh(geo.box(1.9, 1.9, 1.7), red, { at: [0, 1.9, -1.4] })); g.add(mesh(geo.box(2.1, 0.12, 1.9), dark, { at: [0, 2.9, -1.4] }));
  g.add(mesh(geo.box(0.7, 0.6, 0.05), flat('#ffd77a'), { at: [0, 2.2, -0.54], cast: false }));
  g.add(mesh(geo.sphere(0.16, 10, 8), flat('#fff3c4'), { at: [0, 1.95, 2.9], cast: false }));
  const cc = mesh(geo.cone(0.8, 0.9, 4), red, { at: [0, 0.55, 3.35], rot: [Math.PI / 2, Math.PI / 4, 0] }); cc.scale.set(1, 1, 0.6); g.add(cc);
  const wheels = [];
  for (const z of [-1.8, -0.3, 1.0, 2.2]) for (const s of [-1, 1]) { const w = mesh(geo.cyl(z > 0 && z < 2 ? 0.5 : 0.36, z > 0 && z < 2 ? 0.5 : 0.36, 0.12, 16), red, { at: [s * 0.92, z > 0 && z < 2 ? 0.5 : 0.36, z], rot: [0, 0, Math.PI / 2] }); g.add(w); wheels.push(w); }
  if (o.car !== false) { const car = group(g, [0, 0, -5.2]); car.add(mesh(geo.box(2.0, 2.0, 3.8), toon('#7a4e32'), { at: [0, 1.6, 0] })); car.add(mesh(geo.box(2.2, 0.12, 4.0), dark, { at: [0, 2.65, 0] })); for (const z of [-1.3, 1.3]) for (const s of [-1, 1]) car.add(mesh(geo.cyl(0.36, 0.36, 0.12, 14), metal, { at: [s * 0.92, 0.36, z], rot: [0, 0, Math.PI / 2] })); }
  g.userData.update = (t) => { for (const w of wheels) w.rotation.x = -t * (o.speed ?? 0) * 2; };
  return g; };
P.smoke = (S, o = {}) => { // puffs rising from a point (deterministic, time-driven)
  const g = new THREE.Group(), n = o.count ?? 10, m = toon({ color: o.color || '#e9e9ee', thick: 0.003 }), R = RNG('smoke', o.seed ?? 0), seeds = [];
  for (let i = 0; i < n; i++) { const p = mesh(geo.sphere(1, 12, 8), m, { cast: false }); g.add(p); seeds.push([R.f(), R.r(0.6, 1.2)]); }
  S.every((t) => { g.children.forEach((p, i) => { const [ph, sz] = seeds[i]; const k = (t * (o.rate ?? 0.5) + ph) % 1; p.position.set(o.drift ? o.drift[0] * k * 3 : 0.4 * k, k * (o.rise ?? 4), o.drift ? o.drift[2] * k * 3 : -1.5 * k); p.scale.setScalar(Math.max(0.01, (0.25 + k * 1.1) * sz * (k > 0.85 ? (1 - k) / 0.15 : 1))); }); });
  return g; };
P.smoke.needsS = true;
P.campfire = (o = {}) => { const g = new THREE.Group(); for (let i = 0; i < 5; i++) { const l = mesh(geo.cyl(0.06, 0.07, 0.7, 6), toon('#6b4a2e'), { at: [0, 0.1, 0] }); l.rotation.set(Math.PI / 2 - 0.3, (i / 5) * Math.PI * 2, 0); g.add(l); } const f = mesh(geo.cone(0.25, 0.6, 7), flat('#ffb43c'), { at: [0, 0.35, 0] }); g.add(f); const L = new THREE.PointLight('#ffb05a', 4, 7, 2); L.position.set(0, 0.8, 0); g.add(L); g.userData.update = (t) => { f.scale.set(1 + 0.1 * Math.sin(t * 13), 1 + 0.2 * Math.sin(t * 9), 1); }; return g; };
P.lamp = (o = {}) => { const g = new THREE.Group(); g.add(mesh(geo.cyl(0.05, 0.07, 3.2, 8), toon('#2a2a2e'), { at: [0, 1.6, 0] })); g.add(mesh(geo.box(0.36, 0.42, 0.36), flat(o.lit ? '#ffe39a' : '#ddd'), { at: [0, 3.35, 0] })); g.add(mesh(geo.cone(0.3, 0.2, 4), toon('#2a2a2e'), { at: [0, 3.66, 0], rot: [0, Math.PI / 4, 0] })); if (o.lit) { const L = new THREE.PointLight('#ffd27a', 3, 9, 2); L.position.set(0, 3.2, 0); g.add(L); } return g; };
P.bed = (o = {}) => { const g = new THREE.Group(); g.add(mesh(geo.rbox(1.0, 0.4, 2.0, 0.04), toon(o.frame || '#8a5a34'), { at: [0, 0.2, 0] })); g.add(mesh(geo.rbox(0.95, 0.18, 1.9, 0.06), toon(o.sheet || '#e9eef4'), { at: [0, 0.48, 0] })); g.add(mesh(geo.rbox(0.6, 0.12, 0.35, 0.05), toon('#ffffff'), { at: [0, 0.62, -0.75] })); g.add(mesh(geo.rbox(0.97, 0.1, 1.2, 0.05), toon(o.blanket || '#c0504d'), { at: [0, 0.6, 0.3] })); return g; };
P.box = (o = {}) => { const g = new THREE.Group(); g.add(mesh(geo.rbox(o.w ?? 0.5, o.h ?? 0.5, o.d ?? 0.5, 0.03), toon(o.color || '#c8b48a'), { at: [0, (o.h ?? 0.5) / 2, 0] })); return g; };
P.pedestal = (o = {}) => { // a stone base with a plaque (statues, monuments)
  const g = new THREE.Group(), c = toon(o.color || '#8c8a86');
  const r = mesh(geo.dodeca(1), c, { at: [0, 0.55, 0] }); r.scale.set(1.3, 0.7, 1.1); g.add(r);
  if (o.plaque) { const tex = textTex(`plaque|${o.plaque}`, (x, W, H) => { x.fillStyle = '#b48a3c'; x.fillRect(0, 0, W, H); x.strokeStyle = '#7a5a22'; x.lineWidth = 10; x.strokeRect(6, 6, W - 12, H - 12); x.fillStyle = '#3a2a10'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = '800 64px CelHead, Arial Black, sans-serif'; x.fillText(o.plaque, W / 2, H / 2); }, 512, 200); g.add(mesh(geo.box(0.7, 0.28, 0.03), toon({ color: '#ffffff', map: tex }), { at: [0, 0.6, 0.92], rot: [-0.25, 0, 0] })); }
  return g; };
P.board = (o = {}) => { // a flat map/board lying on the ground or on a table: o.draw(ctx, w, h, t) is redrawn when animated
  const w = o.w ?? 3, d = o.d ?? 2, cv = document.createElement('canvas'); cv.width = o.res ?? 1024; cv.height = Math.round(cv.width * d / w);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const g = new THREE.Group(); const top = mesh(geo.box(w, 0.04, d), [toon('#6b4a2e'), toon('#6b4a2e'), toon({ color: '#ffffff', map: tex }), toon('#6b4a2e'), toon('#6b4a2e'), toon('#6b4a2e')], { at: [0, 0.02, 0] }); g.add(top);
  const ctx = cv.getContext('2d'); let last = -1;
  g.userData.update = (t) => { const k = o.animated ? Math.round(t * 30) : 0; if (k === last) return; last = k; o.draw(ctx, cv.width, cv.height, t); tex.needsUpdate = true; };
  g.userData.update(0); return g; };
