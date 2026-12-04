// Models for the Langley Aerodrome story (1903). Real sizes in metres; built from primitives in code.
// Shapes from period photos and the Smithsonian's descriptions: Aerodrome A = tandem wings (two pairs, front and back),
// a long steel-tube frame, two pusher propellers on outriggers between the wing pairs, a cross-shaped tail, the pilot's
// small car under the frame; launched from a catapult track on the roof of a houseboat. Wright Flyer = biplane,
// front elevator, twin rear rudders, two pusher props, pilot lying on the lower wing, launched from a wooden rail.
const { THREE, core } = window.REEL;
const { toon, flat, mesh, geo, group, RNG, clamp, lerp, EASE, blotchTex, canvasTex, shade } = core;

const lineMat = (c = '#2a2622', o = 1) => new THREE.LineBasicMaterial({ color: new THREE.Color(c), transparent: o < 1, opacity: o });
function wires(parent, pairs, c = '#2a2622', o = 0.9) {
  const pts = []; for (const [a, b] of pairs) pts.push(new THREE.Vector3(...a), new THREE.Vector3(...b));
  const l = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), lineMat(c, o)); parent.add(l); return l;
}
// a cambered fabric wing panel along x (span), chord along z, with visible ribs
function wingPanel(span, chord, { camber = 0.06, ribs = 10, fabric, rib, round = true } = {}) {
  const g = new THREE.Group();
  const shape = new THREE.Shape(); const r = round ? chord * 0.5 : 0.02;
  shape.moveTo(0, -chord / 2); shape.lineTo(span - r, -chord / 2); shape.quadraticCurveTo(span, -chord / 2, span, -chord / 2 + r); shape.lineTo(span, chord / 2 - r); shape.quadraticCurveTo(span, chord / 2, span - r, chord / 2); shape.lineTo(0, chord / 2); shape.closePath();
  const gm = new THREE.ShapeGeometry(shape, 12); gm.rotateX(-Math.PI / 2);
  const p = gm.attributes.position; for (let i = 0; i < p.count; i++) { const z = p.getZ(i); p.setY(i, camber * chord * (1 - (2 * z / chord) ** 2)); } gm.computeVertexNormals();
  const m = new THREE.Mesh(gm, fabric); m.castShadow = true; m.receiveShadow = true; g.add(m);
  for (let i = 0; i <= ribs; i++) { const x = (i / ribs) * (span - 0.1); g.add(mesh(geo.box(0.035, 0.03, chord * 0.98), rib, { at: [x, camber * chord * 0.6, 0], cast: false })); }
  g.add(mesh(geo.cyl(0.03, 0.03, span, 6), rib, { at: [span / 2, camber * chord * 0.3, chord * 0.38], rot: [0, 0, Math.PI / 2], cast: false }));
  return g;
}

// ---------- Langley's Aerodrome A ----------
export function aerodrome(S, o = {}) {
  const g = new THREE.Group();
  const fabric = toon({ color: o.fabric || '#ece6d6', side: THREE.DoubleSide, rough: 0.95 }), rib = toon('#5b4a3a'), tube = toon({ color: '#2c2926', rough: 0.45, metal: 0.4 }), dark = toon('#1f1c1a');
  const L = 15.8, span = 14.6, chord = 2.5, dih = 0.07;
  // backbone: a long tube with a pointed nose and cross braces
  g.add(mesh(geo.cyl(0.09, 0.09, L - 1.5, 10), tube, { at: [0, 0, 0], rot: [Math.PI / 2, 0, 0] }));
  g.add(mesh(geo.cone(0.09, 1.0, 10), tube, { at: [0, 0, L / 2 - 0.25], rot: [Math.PI / 2, 0, 0] }));
  g.add(mesh(geo.cyl(0.05, 0.05, L - 4, 8), tube, { at: [0, -0.55, -0.5], rot: [Math.PI / 2, 0, 0] }));
  for (let z = -5; z <= 4.5; z += 1.5) g.add(mesh(geo.cyl(0.025, 0.025, 0.6, 6), tube, { at: [0, -0.27, z], rot: [0.5, 0, 0] }));
  // two wing pairs (tandem), each with dihedral; front pair ahead of the middle, rear pair behind it
  const rear = [], front = [];
  for (const zc of [3.6, -3.9]) {
    for (const s of [-1, 1]) {
      const w = wingPanel(span / 2 - 0.2, chord, { fabric, rib, ribs: 11 });
      w.position.set(s * 0.2, 0.05, zc); w.rotation.z = s * dih; if (s < 0) w.scale.x = -1;
      w.userData.side = s; w.userData.dih = dih;
      g.add(w); (zc < 0 ? rear : front).push(w);
    }
    // king post + guy wires to the tips and the frame
    const mast = mesh(geo.cyl(0.035, 0.035, 2.4, 6), tube, { at: [0, 1.25, zc] }); g.add(mast);
    const top = [0, 2.45, zc], bot = [0, -1.1, zc];
    g.add(mesh(geo.cyl(0.035, 0.035, 1.1, 6), tube, { at: [0, -0.6, zc] }));
    const tips = [[-span / 2 + 0.3, Math.sin(dih) * span / 2, zc], [span / 2 - 0.3, Math.sin(dih) * span / 2, zc], [-span / 4, Math.sin(dih) * span / 4, zc + 0.9], [span / 4, Math.sin(dih) * span / 4, zc + 0.9], [-span / 4, Math.sin(dih) * span / 4, zc - 0.9], [span / 4, Math.sin(dih) * span / 4, zc - 0.9]];
    wires(g, [...tips.map((p) => [top, p]), ...tips.map((p) => [bot, p]), [top, [0, 0, zc + 2.6]], [top, [0, 0, zc - 2.6]]], '#2a2622', 0.85);
  }
  // engine block + the pilot's car under the front wing pair
  g.add(mesh(geo.rbox(0.7, 0.55, 0.9, 0.08), dark, { at: [0, -0.35, 0.4] }));
  const car = group(g, [0, -0.85, 2.2]);
  car.add(mesh(geo.rbox(0.75, 0.5, 2.2, 0.15), toon('#6e5a44'), { at: [0, 0, 0] }));
  car.add(mesh(geo.rbox(0.62, 0.1, 1.9, 0.04), dark, { at: [0, 0.26, 0] }));
  g.userData.car = car;
  if (o.pilot !== false) { const head = mesh(geo.sphere(0.13, 14, 10), toon('#d9c2a8'), { at: [0, 0.45, 0.3] }); car.add(head); car.add(mesh(geo.sphere(0.135, 14, 10), toon('#3a3430'), { at: [0, 0.5, 0.29], scale: [1, 0.6, 1.05] })); car.add(mesh(geo.rbox(0.4, 0.35, 0.3, 0.08), toon('#2f2b28'), { at: [0, 0.25, 0.3] })); }
  // two pusher propellers on outriggers between the wing pairs
  const props = [];
  for (const s of [-1, 1]) {
    g.add(mesh(geo.cyl(0.035, 0.035, 1.6, 6), tube, { at: [s * 0.85, 0, -0.2], rot: [0, 0, Math.PI / 2] }));
    g.add(mesh(geo.cyl(0.04, 0.04, 1.4, 6), tube, { at: [s * 1.6, 0, -0.6], rot: [Math.PI / 2, 0, 0] }));
    const hub = group(g, [s * 1.6, 0, -1.35]);
    for (const a of [0, Math.PI]) { const b = mesh(geo.box(0.16, 1.3, 0.04), toon('#7a5a3a'), { at: [0, 0.65, 0] }); const arm = group(hub); arm.rotation.z = a; arm.add(b); b.rotation.y = 0.35; }
    props.push(hub);
  }
  // cross tail at the back
  const tailFab = toon({ color: '#e4ddcc', side: THREE.DoubleSide, rough: 0.95 });
  const tz = -L / 2 + 0.6;
  g.add(mesh(geo.box(3.2, 0.03, 1.6), tailFab, { at: [0, 0, tz] }));
  g.add(mesh(geo.box(0.03, 2.4, 1.6), tailFab, { at: [0, 0.2, tz] }));
  wires(g, [[[0, 1.4, tz], [1.6, 0, tz]], [[0, 1.4, tz], [-1.6, 0, tz]], [[0, -1.0, tz], [1.6, 0, tz]], [[0, -1.0, tz], [-1.6, 0, tz]]], '#2a2622', 0.8);
  g.userData.spin = (t, rate = 22) => props.forEach((p, i) => { p.rotation.z = t * rate * (i ? -1 : 1); });
  // fold(k): 0 = normal, 1 = the rear wings folded up and back (the December 8 failure)
  g.userData.fold = (k, which = rear) => which.forEach((w) => { w.rotation.z = w.userData.side * (w.userData.dih + k * 1.25); w.rotation.x = -k * 0.35; });
  g.userData.rear = rear; g.userData.front = front;
  g.scale.setScalar(o.scale ?? 1);
  if (o.at) g.position.set(...o.at); if (o.face != null) g.rotation.y = o.face * Math.PI / 180;
  if (o.add !== false) S.scene.add(g);
  return g;
}

// ---------- the houseboat with the catapult track on its roof ----------
export function houseboat(S, o = {}) {
  const g = new THREE.Group(), wood = toon('#7c6a55'), dark = toon('#3b332b'), roof = toon('#5a5048'), white = toon('#d8d2c4');
  const L = o.len ?? 16, B = o.beam ?? 9;
  g.add(mesh(geo.box(B, 1.2, L), dark, { at: [0, 0.1, 0] }));            // scow hull
  g.add(mesh(geo.box(B - 0.6, 3.2, L - 2), wood, { at: [0, 2.3, 0] }));   // the boathouse
  for (let i = 0; i < 5; i++) for (const s of [-1, 1]) g.add(mesh(geo.box(0.05, 0.9, 1.1), white, { at: [s * (B / 2 - 0.28), 2.5, -L / 2 + 2.5 + i * 2.8], cast: false }));
  g.add(mesh(geo.box(B - 0.2, 0.25, L - 1.6), roof, { at: [0, 4.0, 0] }));
  g.add(mesh(geo.box(B - 1, 0.9, B - 1), wood, { at: [0, 4.5, 0] }));      // turntable house
  // the launch track: two rails on a long trestle running the length of the roof (and over the bow)
  const trackLen = o.track ?? 18, ty = 5.3;
  for (const s of [-1, 1]) g.add(mesh(geo.box(0.18, 0.22, trackLen), toon('#4a4038'), { at: [s * 0.55, ty, 1.5] }));
  for (let z = -trackLen / 2 + 1.5; z <= trackLen / 2 + 1.5; z += 1.8) { g.add(mesh(geo.box(1.5, 0.16, 0.2), toon('#5a4e42'), { at: [0, ty - 0.18, z] })); if (z > L / 2 - 1) g.add(mesh(geo.cyl(0.08, 0.08, ty - 0.6, 6), toon('#5a4e42'), { at: [0, (ty - 0.6) / 2 + 0.5, z] })); }
  g.add(mesh(geo.box(1.6, 0.5, 0.6), dark, { at: [0, ty + 0.25, -trackLen / 2 + 1.5] })); // spring housing
  g.userData.trackTop = ty + 0.2; g.userData.trackStart = -trackLen / 2 + 2.5; g.userData.trackEnd = trackLen / 2 + 1.5;
  if (o.at) g.position.set(...o.at); if (o.face != null) g.rotation.y = o.face * Math.PI / 180;
  S.scene.add(g); return g;
}

// ---------- water with soft moving waves + far shore ----------
export function river(S, o = {}) {
  const size = o.size ?? 600, seg = o.seg ?? 140;
  const gm = new THREE.PlaneGeometry(size, size, seg, seg); gm.rotateX(-Math.PI / 2);
  const base = gm.attributes.position.array.slice();
  // a painted sky to reflect (bright overhead, soft at the horizon): water reads as water in black and white
  const env = canvasTex(`riverEnv|${o.envTop || ''}`, 512, 256, (x, W, H) => { const gr = x.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, o.envTop || '#d9d6cc'); gr.addColorStop(0.5, o.envHorizon || '#bdb9ae'); gr.addColorStop(0.52, '#5a5a55'); gr.addColorStop(1, '#3a3a36'); x.fillStyle = gr; x.fillRect(0, 0, W, H); }, { repeat: [1, 1] });
  env.mapping = THREE.EquirectangularReflectionMapping; env.wrapS = env.wrapT = THREE.ClampToEdgeWrapping;
  const m = new THREE.MeshStandardMaterial({ color: new THREE.Color(o.color || '#5d666b'), roughness: o.rough ?? 0.22, metalness: 0.35, envMap: env, envMapIntensity: o.env ?? 0.9 });
  const w = new THREE.Mesh(gm, m); w.receiveShadow = true; S.scene.add(w);
  const amp = o.amp ?? 0.12;
  S.every((t) => { const p = gm.attributes.position.array; for (let i = 0; i < p.length; i += 3) { const x = base[i], z = base[i + 2]; p[i + 1] = amp * (Math.sin(x * 0.35 + t * 1.3) * 0.6 + Math.sin(z * 0.27 - t * 1.1 + x * 0.1) * 0.5 + Math.sin((x + z) * 0.9 + t * 2.3) * 0.18); } gm.attributes.position.needsUpdate = true; gm.computeVertexNormals(); });
  if (o.shore !== false) shore(S, { z: o.shoreZ ?? -90, ...o.shoreOpts });
  return w;
}
export function shore(S, o = {}) {
  const g = new THREE.Group(), R = RNG('shore', S.key, o.z);
  const land = mesh(geo.box(700, 3, 60), toon(o.land || '#59604f'), { at: [0, -0.6, o.z - 28], cast: false }); g.add(land);
  for (let i = 0; i < (o.trees ?? 90); i++) { const t = S.tree(R.f() < 0.4 ? 'pine' : 'round', { scale: R.r(2.2, 3.8), seed: R.i(0, 99) }); t.position.set(R.r(-300, 300), 0.8, o.z - R.r(2, 40)); g.add(t); }
  S.scene.add(g); return g;
}

// ---------- splash: spray + rings, triggered at t0 (local seconds) at a point ----------
export function splash(S, o = {}) {
  const n = o.count ?? 420, R = RNG('splash', S.key), at = new THREE.Vector3(...(o.at || [0, 0, 0])), t0 = o.t0 ?? 0, size = o.size ?? 1;
  const pos = new Float32Array(n * 3), seed = []; for (let i = 0; i < n; i++) { const a = R.f() * Math.PI * 2, sp = R.r(0.3, 1); seed.push([Math.cos(a) * sp * R.r(2, 7), R.r(5, 14) * sp, Math.sin(a) * sp * R.r(2, 7), R.r(0, 0.25)]); }
  const gm = new THREE.BufferGeometry(); gm.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const sprite = canvasTex('drop', 64, 64, (x) => { const gr = x.createRadialGradient(32, 32, 0, 32, 32, 30); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.8)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, 64, 64); });
  const m = new THREE.PointsMaterial({ size: 0.7 * size, map: sprite, transparent: true, depthWrite: false, color: '#f4f2ec', opacity: 0.95 });
  const pts = new THREE.Points(gm, m); pts.frustumCulled = false; S.scene.add(pts);
  const rings = []; for (let k = 0; k < 3; k++) { const r = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.15, 48), new THREE.MeshBasicMaterial({ color: '#e9e6de', transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide })); r.rotation.x = -Math.PI / 2; r.position.copy(at); r.position.y += 0.25; S.scene.add(r); rings.push(r); }
  S.every((t) => {
    const lt = t - t0;
    for (let i = 0; i < n; i++) { const [vx, vy, vz, d] = seed[i], tt = lt - d; if (tt < 0 || tt > 2.4) { pos[i * 3 + 1] = -50; continue; } pos[i * 3] = at.x + vx * tt * size; pos[i * 3 + 1] = Math.max(-2, at.y + (vy * tt - 4.9 * tt * tt) * size); pos[i * 3 + 2] = at.z + vz * tt * size; }
    gm.attributes.position.needsUpdate = true;
    rings.forEach((r, k) => { const tt = lt - k * 0.25; const on = tt > 0 && tt < 3; r.material.opacity = on ? 0.6 * (1 - tt / 3) : 0; r.scale.setScalar(on ? (1 + tt * 1.6) * size : 0.001); });
  });
  return pts;
}

// ---------- the Wright Flyer (1903) ----------
export function flyer(S, o = {}) {
  const g = new THREE.Group();
  const fabric = toon({ color: '#ece6d6', side: THREE.DoubleSide, rough: 0.95 }), wood = toon('#8b6d4a'), dark = toon('#2a2622');
  const span = 12.3, chord = 1.98, gap = 1.85, y0 = 0.55;
  const ribC = toon('#e2dccb');
  for (const y of [y0, y0 + gap]) { const w = wingPanel(span, chord, { fabric, rib: ribC, ribs: 18, camber: 0.05, round: false }); w.position.set(-span / 2, y, 0); g.add(w); }
  for (let i = 0; i <= 6; i++) { const x = -span / 2 + 0.3 + (i / 6) * (span - 0.6); for (const z of [-chord * 0.42, chord * 0.42]) g.add(mesh(geo.box(0.05, gap, 0.04), wood, { at: [x, y0 + gap / 2, z] })); }
  const bays = []; for (let i = 0; i < 6; i++) { const xa = -span / 2 + 0.3 + (i / 6) * (span - 0.6), xb = -span / 2 + 0.3 + ((i + 1) / 6) * (span - 0.6); bays.push([[xa, y0, chord * 0.42], [xb, y0 + gap, chord * 0.42]], [[xb, y0, chord * 0.42], [xa, y0 + gap, chord * 0.42]], [[xa, y0, -chord * 0.42], [xb, y0 + gap, -chord * 0.42]], [[xb, y0, -chord * 0.42], [xa, y0 + gap, -chord * 0.42]]); }
  wires(g, bays, '#3a332c', 0.6);
  // front elevator (biplane canard) on outriggers
  for (const y of [y0 + 0.5, y0 + 1.25]) g.add(mesh(geo.box(4.0, 0.03, 0.8), fabric, { at: [0, y, 3.1] }));
  for (const s of [-1, 1]) { g.add(mesh(geo.box(0.05, 0.05, 2.6), wood, { at: [s * 0.35, y0 + 0.2, 2.0] })); g.add(mesh(geo.box(0.05, 0.05, 2.6), wood, { at: [s * 0.35, y0 + 1.5, 2.0], rot: [-0.18, 0, 0] })); }
  // twin rudders at the back
  for (const s of [-1, 1]) g.add(mesh(geo.box(0.03, 1.8, 0.6), fabric, { at: [s * 0.3, y0 + 0.9, -3.0] }));
  for (const s of [-1, 1]) g.add(mesh(geo.box(0.05, 0.05, 2.1), wood, { at: [s * 0.3, y0 + 0.2, -1.9] }));
  // skids, engine, the pilot lying left of centre
  for (const s of [-1, 1]) g.add(mesh(geo.box(0.07, 0.1, 4.6), wood, { at: [s * 0.45, 0.1, 0.9] }));
  g.add(mesh(geo.rbox(0.5, 0.35, 0.6, 0.05), dark, { at: [0.55, y0 + 0.25, -0.1] }));
  if (o.pilot !== false) { const p = group(g, [-0.45, y0 + 0.2, 0.1]); p.add(mesh(geo.capsule(0.17, 1.1, 4, 10), toon('#2f2b28'), { rot: [Math.PI / 2, 0, 0] })); p.add(mesh(geo.sphere(0.12, 12, 10), toon('#d9c2a8'), { at: [0, 0.08, 0.78] })); p.add(mesh(geo.sphere(0.125, 12, 10), toon('#3a3430'), { at: [0, 0.13, 0.76], scale: [1, 0.6, 1.05] })); }
  // two pusher propellers behind the wings
  const props = [];
  for (const s of [-1, 1]) { const hub = group(g, [s * 1.6, y0 + gap * 0.5, -1.15]); for (const a of [0, Math.PI]) { const arm = group(hub); arm.rotation.z = a; const b = mesh(geo.box(0.16, 1.3, 0.04), toon('#7a5a3a'), { at: [0, 0.65, 0] }); b.rotation.y = 0.35; arm.add(b); } props.push(hub); }
  g.userData.spin = (t, rate = 20) => props.forEach((p, i) => { p.rotation.z = t * rate * (i ? 1 : -1); });
  if (o.at) g.position.set(...o.at); if (o.face != null) g.rotation.y = o.face * Math.PI / 180;
  if (o.add !== false) S.scene.add(g);
  return g;
}
// the wooden launch rail on the sand
export function rail(S, o = {}) { const g = new THREE.Group(), len = o.len ?? 18; g.add(mesh(geo.box(0.16, 0.12, len), toon('#6b5236'), { at: [0, 0.06, 0] })); g.add(mesh(geo.box(0.05, 0.03, len), toon('#3a3a3a'), { at: [0, 0.135, 0] })); if (o.at) g.position.set(...o.at); if (o.face != null) g.rotation.y = o.face * Math.PI / 180; S.scene.add(g); return g; }

// ---------- sand dunes with dune grass ----------
export function dunes(S, o = {}) {
  const size = o.size ?? 500, seg = 120, R = RNG('dunes', o.seed ?? 1);
  const gm = new THREE.PlaneGeometry(size, size, seg, seg); gm.rotateX(-Math.PI / 2);
  const p = gm.attributes.position;
  const h = (x, z) => { const d = Math.hypot(x - (o.hillAt?.[0] ?? 40), z - (o.hillAt?.[1] ?? -90)); return Math.max(0, (o.hill ?? 26) * Math.exp(-(d * d) / 1800)) + 1.4 * Math.sin(x * 0.06 + 1.3) * Math.sin(z * 0.05) + 0.8 * Math.sin(x * 0.13 + z * 0.07); };
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), flat0 = clamp((Math.hypot(x, z) - (o.flat ?? 16)) / 30); p.setY(i, h(x, z) * flat0); }
  gm.computeVertexNormals();
  const map = blotchTex('sand-reel2', '#a69d89', ['#958c78', '#b8af9b', '#8a816d'], { n: 160, rMin: 10, rMax: 60, alpha: 0.3, repeat: [size / 14, size / 14], streaks: 40 });
  const m = new THREE.Mesh(gm, toon({ color: '#ffffff', map })); m.receiveShadow = true; S.scene.add(m);
  // grass tufts
  const tuft = toon('#6f7357');
  for (let i = 0; i < (o.grass ?? 160); i++) { const x = R.r(-80, 80), z = R.r(-90, 20); if (Math.hypot(x, z) < (o.clear ?? 9)) continue; const t = new THREE.Group(); for (let k = 0; k < 5; k++) { const b = mesh(geo.cone(0.03, R.r(0.4, 0.8), 4), tuft, { cast: false }); b.position.y = 0.25; b.rotation.set(R.r(-0.5, 0.5), 0, R.r(-0.5, 0.5)); t.add(b); } t.position.set(x, h(x, z) * clamp((Math.hypot(x, z) - (o.flat ?? 16)) / 30), z); S.scene.add(t); }
  return m;
}
// the Wrights' wooden camp building
export function shed(S, o = {}) { const g = new THREE.Group(), wood = toon('#8a7a62'), dark = toon('#3b342c'); g.add(mesh(geo.box(9, 2.6, 4.8), wood, { at: [0, 1.3, 0] })); for (const s of [-1, 1]) { const r = mesh(geo.box(9.4, 0.12, 2.8), dark, { at: [0, 3.0, s * 1.15] }); r.rotation.x = s * 0.42; g.add(r); } g.add(mesh(geo.box(2.2, 2.0, 0.08), dark, { at: [-1.5, 1.05, 2.42] })); if (o.at) g.position.set(...o.at); if (o.face != null) g.rotation.y = o.face * Math.PI / 180; S.scene.add(g); return g; }

// ---------- the Smithsonian 'Castle' (simplified: towers, arched windows, battlements) ----------
export function castle(S, o = {}) {
  const g = new THREE.Group(), stone = toon(o.stone || '#8a6f66'), roofC = toon('#4a3f3c'), win = toon('#2c2725');
  g.add(mesh(geo.box(40, 9, 12), stone, { at: [0, 4.5, 0] }));
  for (let i = 0; i < 10; i++) for (const y of [2.6, 6.4]) g.add(mesh(geo.box(1.1, 2.0, 0.1), win, { at: [-18 + i * 4, y, 6.05], cast: false }));
  for (let i = 0; i < 26; i++) g.add(mesh(geo.box(0.8, 0.8, 12.2), stone, { at: [-19.6 + i * 1.57, 9.4, 0] }));
  const tower = (x, z, w, h, cap) => { g.add(mesh(geo.box(w, h, w), stone, { at: [x, h / 2, z] })); for (const y of [h * 0.45, h * 0.75]) g.add(mesh(geo.box(w * 0.3, h * 0.12, 0.1), win, { at: [x, y, z + w / 2 + 0.05], cast: false })); if (cap) g.add(mesh(geo.cone(w * 0.78, h * 0.35, 4), roofC, { at: [x, h + h * 0.175, z], rot: [0, Math.PI / 4, 0] })); else for (let i = 0; i < 4; i++) for (const s of [-1, 1]) g.add(mesh(geo.box(0.7, 0.8, 0.7), stone, { at: [x + s * (w / 2 - 0.35), h + 0.4, z - w / 2 + 0.35 + i * (w - 0.7) / 3] })); };
  tower(-6, 2, 5, 22, true); tower(4, 3, 4, 18, false); tower(-20, 0, 6, 13, true); tower(20, 0, 6, 13, false); tower(11, 4, 3, 26, true);
  if (o.at) g.position.set(...o.at); if (o.face != null) g.rotation.y = o.face * Math.PI / 180;
  S.scene.add(g); return g;
}

// a newspaper lying open on the ground, the front page up; flap(t) lifts its corner in the wind
export function lyingPaper(S, o = {}) {
  const tex = canvasTex(`lypaper|${o.head}`, 768, 1024, (x, W, H) => {
    x.fillStyle = '#e9e2cf'; x.fillRect(0, 0, W, H); x.fillStyle = '#1d1a16'; x.textAlign = 'center';
    x.font = `400 70px ReelDisplay`; x.fillText(o.masthead || 'THE DAILY REPORT', W / 2, 96);
    x.fillRect(30, 118, W - 60, 4); x.font = `500 24px ReelSans`; x.fillText(o.date || 'NEW YORK, FRIDAY, OCTOBER 9, 1903', W / 2, 150); x.fillRect(30, 164, W - 60, 2);
    x.font = `700 84px ReelSans`; let y = 260; for (const l of (o.head || 'FLYING MACHINES WHICH DO NOT FLY').split('|')) { x.fillText(l, W / 2, y); y += 92; }
    const R = RNG('lyp'); x.globalAlpha = 0.55; for (let c = 0; c < 4; c++) for (let r = 0; r < 26; r++) { const cx = 40 + c * ((W - 80) / 4); x.fillRect(cx + 6, y + 10 + r * 24, ((W - 80) / 4 - 20) * R.r(0.6, 1), 8); } x.globalAlpha = 1;
  });
  const gm = new THREE.PlaneGeometry(0.75, 1.0, 16, 16); gm.rotateX(-Math.PI / 2);
  const base = gm.attributes.position.array.slice();
  const m = new THREE.Mesh(gm, toon({ color: '#ffffff', map: tex, side: THREE.DoubleSide })); m.receiveShadow = true; m.castShadow = true;
  if (o.at) m.position.set(...o.at); if (o.face != null) m.rotation.y = o.face * Math.PI / 180;
  S.scene.add(m);
  S.every((t) => { const p = gm.attributes.position.array; for (let i = 0; i < p.length; i += 3) { const x = base[i], z = base[i + 2]; const lift = Math.max(0, (x + 0.375) / 0.75) ** 2 * Math.max(0, (-z + 0.5) / 1.0) ** 2; p[i + 1] = 0.01 + lift * (0.12 + 0.1 * Math.sin(t * 9) + 0.05 * Math.sin(t * 23)); } gm.attributes.position.needsUpdate = true; gm.computeVertexNormals(); });
  return m;
}
// bundles of banknotes and a letter on a desk top (y = top surface)
export function money(S, o = {}) {
  const g = new THREE.Group(), note = toon('#ece8dc'), band = toon('#5a524a');
  const R = RNG('money', S.key);
  for (let i = 0; i < (o.n ?? 10); i++) { const b = new THREE.Group(); b.add(mesh(geo.box(0.16, 0.035, 0.07), note)); b.add(mesh(geo.box(0.03, 0.037, 0.072), band)); b.position.set(R.r(-0.25, 0.25) + (i % 3) * 0.17 - 0.17, 0.0175 + Math.floor(i / 5) * 0.036, R.r(-0.1, 0.1)); b.rotation.y = R.r(-0.25, 0.25); g.add(b); }
  const letter = canvasTex('wdletter', 512, 680, (x, W, H) => { x.fillStyle = '#eee8d8'; x.fillRect(0, 0, W, H); x.fillStyle = '#1d1a16'; x.textAlign = 'center'; x.font = '600 34px ReelSans'; x.fillText('WAR DEPARTMENT', W / 2, 70); x.font = '400 22px ReelSans'; x.fillText('BOARD OF ORDNANCE AND FORTIFICATION', W / 2, 104); x.fillRect(40, 122, W - 80, 2); const RR = RNG('lt'); x.globalAlpha = 0.5; for (let r = 0; r < 18; r++) x.fillRect(50, 170 + r * 26, (W - 100) * RR.r(0.5, 1), 7); x.globalAlpha = 1; x.font = '400 40px ReelType'; x.fillText('$50,000', W / 2, 650); });
  const lp = mesh(geo.plane(0.34, 0.45), toon({ color: '#ffffff', map: letter }), { cast: false }); lp.rotation.x = -Math.PI / 2; lp.rotation.z = 0.12; lp.position.set(0.42, 0.004, 0.05); g.add(lp);
  if (o.at) g.position.set(...o.at); S.scene.add(g); return g;
}
// flat chunks of ice on the water
export function ice(S, o = {}) { const R = RNG('ice', S.key), g = new THREE.Group(), m = toon({ color: '#e8e8e4', rough: 0.4 }); for (let i = 0; i < (o.n ?? 40); i++) { const s = R.r(0.4, 1.6), c = mesh(geo.cyl(s, s * 1.1, 0.12, R.i(5, 8)), m, { cast: false }); c.scale.set(1, 1, R.r(0.5, 1)); c.position.set(R.r(-(o.w ?? 20), o.w ?? 20), 0.05, R.r(-(o.d ?? 20), o.d ?? 6)); c.rotation.y = R.r(0, 3); g.add(c); } if (o.at) g.position.set(...o.at); S.scene.add(g); return g; }
// a row of plain riverfront buildings (warehouses, sheds) along a far bank
export function riverfront(S, o = {}) { const R = RNG('rf', S.key), g = new THREE.Group(); for (let i = 0; i < (o.n ?? 16); i++) { const w = R.r(6, 16), h = R.r(5, 14), d = R.r(6, 12); g.add(mesh(geo.box(w, h, d), toon(shade('#7a7068', R.r(-0.12, 0.1))), { at: [-120 + i * 15 + R.r(-2, 2), h / 2, (o.z ?? -80) - R.r(0, 10)], cast: false })); if (R.f() < 0.4) g.add(mesh(geo.cyl(0.5, 0.6, h + 8, 8), toon('#4a4440'), { at: [-120 + i * 15 + 3, (h + 8) / 2, (o.z ?? -80) - 4], cast: false })); } S.scene.add(g); return g; }

// a small rowboat with people (reporters, rescuers)
export function rowboat(S, o = {}) { const g = new THREE.Group(); const hull = mesh(geo.sphere(1, 16, 8), toon(o.color || '#5c4b3a'), { scale: [0.75, 0.38, 2.1] }); hull.position.y = 0.1; g.add(hull); g.add(mesh(geo.box(1.3, 0.06, 3.6), toon('#7a654d'), { at: [0, 0.32, 0] })); if (o.at) g.position.set(...o.at); if (o.face != null) g.rotation.y = o.face * Math.PI / 180; S.scene.add(g); return g; }
