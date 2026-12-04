// cel-story animals: a jointed quadruped (dogs, wolves, horses, cats...) with gaits and poses.
// Faces +z. Coat colours are painted per vertex (back, belly, face mask), so one rig covers many breeds.
import * as THREE from 'three';
import { toon, geo, mesh, group, painted, mixCol, shade, clamp, lerp, smooth, RNG } from './core.js';

export const COATS = {
  husky: { back: '#5b616d', belly: '#f1f0ea', mask: '#f1f0ea', ears: '#454a55', nose: '#1b1b1d', eye: '#2a6fb0', tail: '#5b616d', tailTip: '#f1f0ea' },
  'husky-black': { back: '#2a2b31', belly: '#efeee8', mask: '#efeee8', ears: '#25262b', nose: '#151515', eye: '#2a1d12', tail: '#2a2b31', tailTip: '#efeee8' },
  'husky-red': { back: '#9b5a33', belly: '#f3eee4', mask: '#f3eee4', ears: '#8a4e2c', nose: '#3a2418', eye: '#4a2c16', tail: '#9b5a33', tailTip: '#f3eee4' },
  malinois: { back: '#c4823c', belly: '#ddb070', mask: '#2a1c13', ears: '#2a1c13', nose: '#151010', eye: '#3a2412', tail: '#c4823c', tailTip: '#2a1c13', muzzleDark: true },
  golden: { back: '#d69c48', belly: '#e8c07b', mask: '#e2b36a', ears: '#c98d3c', nose: '#2a1a12', eye: '#2a1a12', tail: '#d69c48', tailTip: '#e8c07b' },
  black: { back: '#232326', belly: '#2c2c30', mask: '#2a2a2e', ears: '#1e1e21', nose: '#111', eye: '#3a2412', tail: '#232326', tailTip: '#232326' },
  wolf: { back: '#7d7a72', belly: '#d9d3c4', mask: '#d9d3c4', ears: '#5e5b55', nose: '#1a1a1a', eye: '#c9a43a', tail: '#7d7a72', tailTip: '#3a3936' },
  bronze: { back: '#8a5a2b', belly: '#8a5a2b', mask: '#8a5a2b', ears: '#7a4e24', nose: '#6a4420', eye: '#6a4420', tail: '#8a5a2b', tailTip: '#8a5a2b', metal: true },
  horse: { back: '#7a4a2a', belly: '#8a5634', mask: '#7a4a2a', ears: '#6a3f23', nose: '#3a241a', eye: '#1a120d', tail: '#2a1a12', tailTip: '#2a1a12', mane: '#2a1a12' },
  'horse-white': { back: '#e9e6df', belly: '#f2efe9', mask: '#e9e6df', ears: '#dcd8cf', nose: '#9a8f86', eye: '#1a120d', tail: '#d8d2c6', tailTip: '#d8d2c6', mane: '#d8d2c6' },
  cat: { back: '#e08a3c', belly: '#f5e6d3', mask: '#f5e6d3', ears: '#d07a30', nose: '#d87a7a', eye: '#7ab04a', tail: '#e08a3c', tailTip: '#e08a3c' },
};

// body plans (metres)
export const PLANS = {
  dog: { shoulder: 0.56, len: 0.44, girth: 0.125, chest: 0.145, neck: 0.17, head: 0.105, snout: 0.12, legR: 0.03, ear: 'pointy', tail: 'curl', tailLen: 0.32 },
  shepherd: { shoulder: 0.6, len: 0.5, girth: 0.13, chest: 0.155, neck: 0.19, head: 0.105, snout: 0.14, legR: 0.032, ear: 'pointy', tail: 'low', tailLen: 0.4 },
  puppy: { shoulder: 0.27, len: 0.2, girth: 0.085, chest: 0.09, neck: 0.07, head: 0.09, snout: 0.065, legR: 0.024, ear: 'floppy', tail: 'low', tailLen: 0.12 },
  wolf: { shoulder: 0.72, len: 0.56, girth: 0.145, chest: 0.17, neck: 0.21, head: 0.115, snout: 0.17, legR: 0.036, ear: 'pointy', tail: 'low', tailLen: 0.45 },
  horse: { shoulder: 1.45, len: 1.1, girth: 0.3, chest: 0.33, neck: 0.62, head: 0.15, snout: 0.36, legR: 0.055, ear: 'pointy', tail: 'horse', tailLen: 0.75, mane: true },
  cat: { shoulder: 0.25, len: 0.28, girth: 0.08, chest: 0.085, neck: 0.06, head: 0.08, snout: 0.035, legR: 0.02, ear: 'pointy', tail: 'up', tailLen: 0.3 },
};

export function makeQuadruped(spec = {}) {
  const plan = { ...(PLANS[spec.plan || 'dog'] || PLANS.dog), ...(spec.planOverride || {}) };
  const coat = { ...(COATS[spec.coat || 'husky'] || COATS.husky), ...(spec.coatOverride || {}) };
  const S = spec.scale || 1;
  const A = { root: new THREE.Group(), J: {}, plan, coat, kind: spec.plan || 'dog' };
  const J = A.J;
  J.scaler = group(A.root); J.scaler.scale.setScalar(S);
  const sh = plan.shoulder, L = plan.len, gR = plan.girth, legLen = sh - gR * 0.35;
  A.legLen = legLen;
  const vc = toon({ color: '#ffffff', vertexColors: true });
  const solid = (c) => toon(c);
  // body: capsule along z, painted dark on the back and light underneath
  J.body = group(J.scaler, [0, sh, 0]);
  // body: a lathed profile (deep chest, tucked waist, round haunch) lying along z, painted dark on the back, light underneath
  const prof = [[0, 0], [0.04, 0.62], [0.12, 0.9], [0.24, 0.96], [0.44, 0.8], [0.6, 0.86], [0.78, 1.06], [0.9, 1.0], [0.97, 0.7], [1, 0]];
  const total = L + gR * 2, pts = prof.map(([t, r]) => new THREE.Vector2(Math.max(0.001, r * gR * 1.12), (t - 0.5) * total));
  const bodyGeo = painted(new THREE.LatheGeometry(pts, 26).rotateX(Math.PI / 2), (v) => mixCol(coat.back, coat.belly, smooth((-v.y + gR * 0.15) / (gR * 0.75))));
  const bodyM = mesh(bodyGeo, vc); bodyM.scale.set(0.9, 1.08, 1); J.body.add(bodyM);
  const chestGeo = painted(new THREE.SphereGeometry(plan.chest, 18, 14), (v) => mixCol(coat.back, coat.belly, smooth((-v.y + plan.chest * 0.45) / (plan.chest * 0.7)) + smooth((v.z - plan.chest * 0.2) / (plan.chest * 0.5)) * (coat.mask === coat.belly ? 0.9 : 0)));
  if (A.kind === 'horse') J.body.add(mesh(chestGeo, vc, { at: [0, -0.012, L * 0.36], scale: [0.88, 1, 0.95] }));
  
  // neck + head
  J.neck = group(J.body, [0, plan.chest * 0.45, L * 0.55]);
  const nk = mesh(painted(new THREE.CapsuleGeometry(plan.chest * 0.62, plan.neck, 6, 14), (v) => mixCol(coat.back, coat.mask === coat.belly ? coat.belly : coat.back, smooth((v.z + 0.02) / 0.06))), vc, { at: [0, plan.neck * 0.42, plan.neck * 0.2] });
  nk.rotation.x = 0.55; J.neck.add(nk);
  if (plan.mane) { const mn = mesh(new THREE.BoxGeometry(0.05, plan.neck * 1.05, 0.16), solid(coat.mane), { at: [0, plan.neck * 0.55, plan.neck * 0.05] }); mn.rotation.x = 0.55; J.neck.add(mn); }
  J.head = group(J.neck, [0, plan.neck * 0.85, plan.neck * 0.5]);
  const hr = plan.head;
  const skull = mesh(painted(new THREE.SphereGeometry(hr, 20, 16), (v) => (coat.muzzleDark ? mixCol(coat.back, coat.mask, smooth((v.z - hr * 0.2) / (hr * 0.6))) : mixCol(coat.back, coat.mask, smooth((v.z - hr * 0.1) / (hr * 0.5)) * 0.85 + smooth((-v.y) / hr) * 0.3))), vc);
  skull.scale.set(0.92, 0.88, 1.0); J.head.add(skull);
  const sn = plan.snout;
  const muzC = coat.muzzleDark ? coat.mask : coat.mask;
  const muz = mesh(painted(new THREE.CylinderGeometry(hr * 0.26, hr * 0.43, sn, 14).rotateX(Math.PI / 2), (v) => mixCol(muzC, coat.muzzleDark ? coat.mask : coat.belly, smooth((-v.y) / (hr * 0.35)) * 0.6)), vc, { at: [0, -hr * 0.3, hr * 0.62 + sn * 0.42] });
  muz.rotation.x = 0.1; muz.scale.set(1, 0.82, 1); J.head.add(muz);
  J.head.add(mesh(geo.sphere(hr * 0.17, 12, 10), solid(coat.nose), { at: [0, -hr * 0.27, hr * 0.62 + sn * 0.92], scale: [1.2, 0.85, 0.9] }));
  J.jaw = group(J.head, [0, -hr * 0.52, hr * 0.55]);
  const jawM = mesh(new THREE.CapsuleGeometry(hr * 0.24, sn * 0.55, 4, 10).rotateX(Math.PI / 2), solid(coat.muzzleDark ? coat.mask : coat.belly), { at: [0, 0.01, sn * 0.36] }); jawM.scale.set(1, 0.5, 1); J.jaw.add(jawM);
  J.tongue = mesh(new THREE.CapsuleGeometry(hr * 0.16, sn * 0.45, 4, 8).rotateX(Math.PI / 2), toon('#e0707a'), { at: [0, -hr * 0.05, sn * 0.65] }); J.tongue.scale.set(1.4, 0.4, 1); J.tongue.visible = false; J.jaw.add(J.tongue);
  for (const s of [-1, 1]) {
    J.head.add(mesh(geo.sphere(hr * 0.17, 10, 8), toon({ color: '#151210', outline: false }), { at: [s * hr * 0.42, hr * 0.12, hr * 0.78], cast: false }));
    J.head.add(mesh(geo.sphere(hr * 0.065, 8, 6), toon({ color: '#ffffff', outline: false }), { at: [s * hr * 0.4, hr * 0.17, hr * 0.92], cast: false }));
    const earG = group(J.head, [s * hr * 0.52, hr * 0.72, -hr * 0.1]);
    if (plan.ear === 'floppy') { const e = mesh(new THREE.CapsuleGeometry(hr * 0.22, hr * 0.5, 4, 8), solid(coat.ears), { at: [s * hr * 0.12, -hr * 0.45, 0] }); e.scale.z = 0.45; e.rotation.z = s * 0.35; earG.add(e); }
    else { const e = mesh(new THREE.ConeGeometry(hr * 0.34, hr * (A.kind === 'horse' ? 0.9 : 0.95), 4), solid(coat.ears), { at: [0, hr * 0.38, 0] }); e.rotation.set(-0.15, Math.PI / 4, s * -0.28); e.scale.z = 0.55; earG.add(e); }
    J['ear' + (s > 0 ? 'L' : 'R')] = earG;
  }
  // tail: a chain of segments so it can wag and curl
  J.tail = group(J.body, [0, gR * 0.55, -L * 0.62]);
  let parent = J.tail; const segs = 4, sl = plan.tailLen / segs;
  J.tailSegs = [];
  for (let i = 0; i < segs; i++) {
    const seg = group(parent, i === 0 ? [0, 0, 0] : [0, sl, 0]);
    const c = i === segs - 1 ? coat.tailTip : coat.tail, rr = (plan.tail === 'horse' ? 0.07 : gR * (plan.tail === 'curl' ? 0.42 : 0.3)) * (1 - i * 0.1);
    seg.add(mesh(new THREE.CapsuleGeometry(rr, sl * 0.8, 4, 10), solid(c), { at: [0, sl / 2, 0] }));
    J.tailSegs.push(seg); parent = seg;
  }
  // legs: [FL, FR, BL, BR]; hind legs angle like a hock
  J.legs = [];
  const legDefs = [[1, L * 0.42, 'F'], [-1, L * 0.42, 'F'], [1, -L * 0.45, 'B'], [-1, -L * 0.45, 'B']];
  for (const [s, z, fb] of legDefs) {
    const top = group(J.body, [s * gR * 0.55, -gR * 0.25, z]);
    const up = legLen * 0.52, lo = legLen * 0.5, lr = plan.legR * (fb === 'B' ? 1.15 : 1);
    top.add(mesh(new THREE.CapsuleGeometry(lr * (fb === 'B' ? 1.7 : 1.35), up * 0.7, 5, 12), solid(coat.back), { at: [0, -up / 2 + lr * 0.4, 0] }));
    const knee = group(top, [0, -up, 0]);
    knee.add(mesh(new THREE.CapsuleGeometry(lr, lo * 0.85, 5, 10), solid(fb === 'F' && coat.mask === coat.belly ? coat.belly : shade(coat.back, 0.02)), { at: [0, -lo / 2, 0] }));
    const paw = mesh(geo.sphere(lr * 1.25, 10, 8), solid(coat.mask === coat.belly ? coat.belly : coat.back), { at: [0, -lo + lr * 0.3, lr * 0.7] }); paw.scale.set(1, 0.62, 1.35); knee.add(paw);
    J.legs.push({ top, knee, fb, s, rest: fb === 'B' ? 0.18 : 0, kneeRest: fb === 'B' ? -0.35 : 0.02 });
  }
  A.gear = {};
  A.apply = (p) => applyQ(A, p);
  A.apply(blankQ());
  return A;
}

// dog gear: vest, harness, boots, collar
export function dressQuadruped(A, gear = {}) {
  const { J, plan } = A, gR = plan.girth, L = plan.len;
  if (gear.harness) {
    const c = toon(gear.harness === true ? '#c0392b' : gear.harness);
    for (const z of [L * 0.32, -L * 0.05]) { const band = mesh(geo.torus(gR * 1.06, 0.012, 6, 22), c, { at: [0, 0, z] }); J.body.add(band); }
    J.body.add(mesh(new THREE.BoxGeometry(0.03, 0.02, L * 0.5), c, { at: [0, gR * 1.04, L * 0.12] }));
    const chestStrap = mesh(geo.torus(plan.chest * 0.9, 0.012, 6, 20), c, { at: [0, -0.02, L * 0.5], rot: [0.5, 0, 0] }); J.body.add(chestStrap);
    A.gear.harness = true;
  }
  if (gear.vest) {
    const v = mesh(new THREE.CapsuleGeometry(gR * 1.12, L * 0.5, 6, 16).rotateX(Math.PI / 2), toon(gear.vest === true ? '#5b6b3c' : gear.vest), { at: [0, gR * 0.12, L * 0.05] });
    v.scale.set(1.04, 1.02, 1); J.body.add(v);
  }
  if (gear.collar) { const cl = mesh(geo.torus(plan.chest * 0.55, 0.018, 6, 18), toon(gear.collar === true ? '#c0392b' : gear.collar), { at: [0, plan.neck * 0.15, plan.neck * 0.05], rot: [Math.PI / 2 - 0.55, 0, 0] }); J.neck.add(cl); }
  if (gear.boots) for (const lg of J.legs) lg.knee.add(mesh(geo.cyl(plan.legR * 1.5, plan.legR * 1.6, 0.07, 10), toon(gear.boots === true ? '#c0392b' : gear.boots), { at: [0, -A.legLen * 0.47, plan.legR * 0.5] }));
  if (gear.pack) { for (const s of [-1, 1]) J.body.add(mesh(geo.rbox(0.06, 0.12, 0.2, 0.02), toon(gear.pack === true ? '#2f5a8a' : gear.pack), { at: [s * gR * 1.05, 0, 0] })); }
  return A;
}

export function blankQ() {
  return { y: 0, pitch: 0, roll: 0, yaw: 0, neck: 0, neckYaw: 0, head: 0, headYaw: 0, headTilt: 0, jaw: 0, tongue: false, wag: 0, tailUp: 0.6, ears: 0,
    legs: [[0, 0], [0, 0], [0, 0], [0, 0]] };
}
function applyQ(A, p) {
  const { J, plan } = A;
  J.body.position.y = plan.shoulder + p.y; J.body.rotation.set(-p.pitch, p.yaw, p.roll);
  J.neck.rotation.set(p.neck, p.neckYaw, 0); J.head.rotation.set(p.head, p.headYaw, p.headTilt); // positive = down
  J.jaw.rotation.x = p.jaw; J.tongue.visible = !!p.tongue;
  const curl = plan.tail === 'curl' ? 1.0 : plan.tail === 'up' ? 0.55 : plan.tail === 'horse' ? 0.08 : 0.25;
  const T = plan.tail, base = T === 'curl' ? 0.95 - 0.35 * (p.tailUp - 0.6) : T === 'up' ? 0.55 - 0.3 * (p.tailUp - 0.6) : T === 'horse' ? 2.55 : 2.25 - 0.9 * p.tailUp, bend = T === 'curl' ? 0.55 * clamp(p.tailUp + 0.3) : T === 'up' ? 0.12 : T === 'horse' ? -0.04 : -0.12;
  J.tailSegs.forEach((s, i) => { s.rotation.set(i === 0 ? -base : bend, 0, p.wag * (0.5 + i * 0.25)); });
  J.earL.rotation.x = p.ears; J.earR.rotation.x = p.ears;
  J.legs.forEach((lg, i) => { lg.top.rotation.x = lg.rest - p.legs[i][0]; lg.knee.rotation.x = lg.kneeRest + p.legs[i][1] * (lg.fb === 'B' ? -1 : 1); });
}

// gaits and poses: (t, opts) -> pose
const PH = { walk: [0.25, 0.75, 0.0, 0.5], trot: [0, 0.5, 0.5, 0], gallop: [0.0, 0.12, 0.55, 0.65] };
function gait(kind, t, o, A, amp, lift, f) {
  const p = blankQ(), ph0 = o.phase || 0, phs = PH[kind];
  for (let i = 0; i < 4; i++) {
    const ph = 2 * Math.PI * (f * t + phs[i]) + ph0, s = Math.sin(ph), c = Math.cos(ph);
    p.legs[i] = [amp * s, lift * Math.max(0, c) ** 1.2];
  }
  return p;
}
export const QACTIONS = {
  stand(t, o = {}) { const p = blankQ(); const b = Math.sin(t * 1.4 + (o.phase || 0)); p.neck = 0.05 * b; p.wag = (o.wag ?? 0.2) * Math.sin(t * 6); p.tailUp = o.tailUp ?? 0.7; p.headYaw = o.look || 0; p.jaw = o.pant ? 0.25 + 0.05 * Math.sin(t * 12) : 0; p.tongue = !!o.pant; return p; },
  walk(t, o = {}) { const f = o.cadence ?? 1.25; const p = gait('walk', t, o, null, 0.32, 0.55, f); p.y = 0.008 * Math.sin(4 * Math.PI * f * t); p.neck = 0.04 * Math.sin(4 * Math.PI * f * t); p.wag = 0.25 * Math.sin(t * 5); p.tailUp = o.tailUp ?? 0.6; p.headYaw = o.look || 0; return p; },
  trot(t, o = {}) { const f = o.cadence ?? 2.0; const p = gait('trot', t, o, null, 0.45, 0.8, f); p.y = 0.015 * Math.abs(Math.sin(2 * Math.PI * f * t)); p.wag = 0.2 * Math.sin(t * 7); p.tailUp = o.tailUp ?? 0.6; p.jaw = 0.2; p.tongue = true; return p; },
  run(t, o = {}) {
    const f = o.cadence ?? 2.6, ph = 2 * Math.PI * f * t + (o.phase || 0);
    const p = gait('gallop', t, o, null, 0.72, 1.1, f);
    p.pitch = 0.09 * Math.sin(ph + 0.6); p.y = 0.03 * Math.sin(2 * ph) - 0.06; p.neck = -0.05 + 0.1 * Math.sin(ph); p.head = 0.06 * Math.sin(ph + 1);
    p.jaw = 0.3; p.tongue = o.tongue ?? true; p.tailUp = o.tailUp ?? 0.35; p.wag = 0.1 * Math.sin(ph); p.ears = -0.25;
    return p;
  },
  pull(t, o = {}) { const p = QACTIONS.run(t, o); p.neck = 0.14 + 0.06 * Math.sin(t * 16); p.head = -0.12; p.pitch -= 0.03; return p; },
  sit(t, o = {}) {
    const p = QACTIONS.stand(t, o); const { plan } = o.A || { plan: PLANS.dog };
    p.pitch = 0.62; p.y = -plan.shoulder * 0.28; p.neck = 0.42; p.head = 0.22;
    p.legs = [[-0.6, 0.0], [-0.6, 0.0], [0.95, -2.6], [0.95, -2.6]]; p.tailUp = 0.05; return p;
  },
  lie(t, o = {}) {
    const p = QACTIONS.stand(t, o); const { plan } = o.A || { plan: PLANS.dog };
    p.y = -(plan.shoulder - plan.girth - 0.025); p.legs = [[1.42, 0.08], [1.42, 0.08], [1.45, -2.6], [1.45, -2.6]]; p.neck = -0.2; p.head = 0.18; p.tailUp = 0.0; p.wag = 0.05 * Math.sin(t * 3); return p;
  },
  sleep(t, o = {}) { const p = QACTIONS.lie(t, o); p.neck = 0.55; p.head = 0.12; p.headTilt = 0.2; return p; },
  howl(t, o = {}) { const p = QACTIONS.sit(t, o); p.neck = -0.9; p.head = -0.4; p.jaw = 0.35; return p; },
  sniff(t, o = {}) { const p = QACTIONS.walk(t, { ...o, cadence: 0.8 }); p.neck = 0.55; p.head = 0.35; return p; },
  jump(t, o = {}) { const k = clamp(t / (o.dur ?? 0.8)), p = blankQ(); p.y = Math.sin(Math.PI * k) * (o.height ?? 0.6); p.pitch = 0.4 * Math.cos(Math.PI * k); p.legs = [[0.9, 0.6], [0.9, 0.6], [-0.9, -0.4], [-0.9, -0.4]]; p.tailUp = 0.5; p.ears = -0.3; return p; },
  bark(t, o = {}) { const p = QACTIONS.stand(t, o); const k = Math.max(0, Math.sin(t * 10)); p.jaw = 0.45 * k; p.neck = -0.1 + 0.05 * k; p.ears = 0.2; return p; },
};
