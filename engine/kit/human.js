// cel-story people: a jointed low-poly figure built from primitives, dressed by an outfit spec,
// posed per frame by actions (idle, walk, run, sit, kneel, point, wave, hold, mush, cheer, lie, salute, carry).
// Faces +z. Units are metres; a grown-up is about 1.75 m tall.
import * as THREE from 'three';
import { toon, geo, mesh, group, camoTex, shade, clamp, lerp, smooth, RNG } from './core.js';

export const SKIN = { light: '#f1c7a3', fair: '#f6d6bd', tan: '#d9a074', brown: '#a8693f', dark: '#6e4429' };
export const HAIR = { black: '#1f1a17', brown: '#5a3a22', blond: '#d8b25a', red: '#a4472a', gray: '#9a9a9a', white: '#eeeeee' };

// outfit presets; any field can be overridden per person
export const OUTFITS = {
  casual: { top: '#e8562a', bottom: '#2f5fb0', shoes: '#f2f2f2', sleeves: 'long' },
  tee: { top: '#3d8bd9', bottom: '#2c3e66', shoes: '#f2f2f2', sleeves: 'short' },
  labcoat: { top: '#3c78d8', coat: '#f4f4f0', bottom: '#2b4f8f', shoes: '#ededed', sleeves: 'long' },
  doctor1925: { top: '#2f2f35', coat: '#4a3b30', bottom: '#2a2a2e', shoes: '#1d1712', sleeves: 'long', hat: 'fedora', hatColor: '#3a2e26', glasses: true },
  soldier: { top: 'camo', bottom: 'camo', camo: ['#b39a6a', '#8c7550', '#6d5a3c', '#cdb88a'], shoes: '#5e4329', vest: '#7c6c45', hat: 'helmet', hatColor: '#8a7a50', sleeves: 'long' },
  parka: { top: '#7b4a2c', bottom: '#3b2f28', shoes: '#4a3526', sleeves: 'long', hat: 'hood', hatColor: '#7b4a2c', fur: '#efe3cf', gloves: '#5a3a24', coat: '#7b4a2c', coatLen: 0.32 },
  'parka-blue': { top: '#355a8a', bottom: '#2d2a28', shoes: '#3b2c20', sleeves: 'long', hat: 'hood', hatColor: '#355a8a', fur: '#efe3cf', gloves: '#3b2c20', coat: '#355a8a', coatLen: 0.32 },
  worker: { top: '#d9832b', bottom: '#3b4c66', shoes: '#4b3423', sleeves: 'long', hat: 'hardhat', hatColor: '#f2c230', gloves: '#c9a368' },
  suit: { top: '#2e3440', bottom: '#2e3440', shoes: '#151515', sleeves: 'long', tie: '#a8322d', shirt: '#f4f4f4' },
  pilot: { top: '#5b6b3c', bottom: '#5b6b3c', shoes: '#2b2118', sleeves: 'long', hat: 'cap', hatColor: '#4a5530' },
  farmer: { top: '#c84c3c', bottom: '#3d5a8c', shoes: '#5a3e28', sleeves: 'long', hat: 'straw', hatColor: '#dcc07a' },
  sailor: { top: '#f2f2f2', bottom: '#20335c', shoes: '#151515', sleeves: 'long', hat: 'cap', hatColor: '#f2f2f2', collar: '#20335c' },
  kid: { top: '#f2b632', bottom: '#4a7bd0', shoes: '#e4e4e4', sleeves: 'short', scale: 0.62 },
  medieval: { top: '#7d2a2a', bottom: '#5a4632', shoes: '#3a2a1c', sleeves: 'long', belt: '#3a2a1c', coat: '#7d2a2a', coatLen: 0.42 },
  knight: { top: '#9aa3ad', bottom: '#8a929c', shoes: '#6f7780', sleeves: 'long', hat: 'helm', hatColor: '#a9b2bc', vest: '#3b5aa8', armor: true },
  robe: { top: '#d8d0bf', bottom: '#d8d0bf', shoes: '#7a5a3a', sleeves: 'long', coat: '#d8d0bf', coatLen: 0.78 },
};

// the figure ------------------------------------------------------------------------------------------
export function makeHuman(spec = {}) {
  const o = { ...(OUTFITS[spec.outfit || 'casual'] || OUTFITS.casual), ...spec };
  const R = RNG('human', spec.seed ?? spec.name ?? 'p');
  const skinC = SKIN[o.skin] || o.skin || SKIN.light;
  const hairC = HAIR[o.hair] || o.hair || HAIR.brown;
  const camo = o.camo ? camoTex(o.camo.join(''), o.camo, [0.7, 0.7]) : null;
  const cloth = (c) => (c === 'camo' ? toon({ color: '#ffffff', map: camo }) : toon(c));
  const mTop = cloth(o.top), mBot = cloth(o.bottom), mSkin = toon(skinC), mShoe = toon(o.shoes), mHair = toon(hairC);
  const mHand = o.gloves ? toon(o.gloves) : mSkin;
  const H = { root: new THREE.Group(), J: {}, spec: o, height: 1.75 * (o.scale || 1) };
  const J = H.J;
  const thighL = 0.43, shinL = 0.41, ankleH = 0.07;
  const hipY = thighL + shinL + ankleH + 0.02;
  H.hipY = hipY;
  J.scaler = group(H.root); J.scaler.scale.setScalar(o.scale || 1);
  J.pelvis = group(J.scaler, [0, hipY, 0]);
  J.pelvis.add(mesh(geo.rbox(0.32, 0.17, 0.2, 0.06), mBot, { at: [0, 0.01, 0] }));
  if (o.belt) J.pelvis.add(mesh(geo.rbox(0.33, 0.05, 0.21, 0.02), toon(o.belt), { at: [0, 0.08, 0] }));
  // spine + torso
  J.spine = group(J.pelvis, [0, 0.07, 0]);
  const torso = mesh(geo.cyl(0.185, 0.155, 0.5, 18), mTop, { at: [0, 0.25, 0] }); torso.scale.z = 0.66; J.spine.add(torso);
  const chest = mesh(geo.sphere(0.17, 18, 12), mTop, { at: [0, 0.42, 0.0] }); chest.scale.set(1.1, 0.55, 0.74); J.spine.add(chest);
  if (o.shirt) { const sh = mesh(geo.rbox(0.09, 0.2, 0.02, 0.008), toon(o.shirt), { at: [0, 0.37, 0.118] }); J.spine.add(sh); }
  if (o.tie) J.spine.add(mesh(geo.rbox(0.035, 0.2, 0.02, 0.008), toon(o.tie), { at: [0, 0.34, 0.126] }));
  if (o.collar) J.spine.add(mesh(geo.rbox(0.3, 0.06, 0.2, 0.02), toon(o.collar), { at: [0, 0.48, -0.03] }));
  if (o.vest) { const v = mesh(geo.rbox(0.4, 0.36, 0.28, 0.06), toon(o.vest), { at: [0, 0.3, 0.0] }); J.spine.add(v); for (const yy of [0.22, 0.34]) J.spine.add(mesh(geo.rbox(0.12, 0.08, 0.05, 0.015), toon(shade(o.vest, -0.08)), { at: [-0.08, yy, 0.15] })); }
  if (o.coat) { // a longer coat shell over the torso and hips
    const len = o.coatLen ?? 0.55;
    const shell = mesh(geo.cyl(0.2, 0.21 + len * 0.12, 0.5 + len, 18, false), toon(o.coat), { at: [0, 0.25 - len / 2, 0] }); shell.scale.z = 0.72; J.spine.add(shell);
    if (o.fur) { const hem = mesh(geo.torus(0.2 + len * 0.12, 0.035, 8, 22), toon(o.fur), { at: [0, -len + 0.01, 0], rot: [Math.PI / 2, 0, 0] }); hem.scale.y = 0.72; J.spine.add(hem); }
  }
  if (o.backpack) J.spine.add(mesh(geo.rbox(0.3, 0.38, 0.16, 0.05), toon(o.backpack), { at: [0, 0.3, -0.19] }));
  if (o.armor) { const pl = mesh(geo.sphere(0.2, 16, 10), toon('#c0c7cf'), { at: [0, 0.33, 0.04] }); pl.scale.set(1, 1.1, 0.75); J.spine.add(pl); }
  // neck + head
  J.neck = group(J.spine, [0, 0.52, 0]);
  J.neck.add(mesh(geo.cyl(0.052, 0.058, 0.12, 12), mSkin, { at: [0, 0.03, 0] }));
  J.head = group(J.neck, [0, 0.17, 0.0]);
  const skull = mesh(geo.sphere(0.112, 22, 16), mSkin); skull.scale.set(0.93, 1.1, 1.0); J.head.add(skull);
  J.head.add(mesh(geo.sphere(0.06, 14, 10), mSkin, { at: [0, -0.07, 0.04], scale: [1.15, 0.8, 1.0] })); // jaw
  for (const s of [-1, 1]) {
    J.head.add(mesh(geo.sphere(0.024, 10, 8), mSkin, { at: [s * 0.104, -0.005, -0.005], scale: [0.6, 1, 0.9] })); // ear
    const white = mesh(geo.sphere(0.018, 12, 10), toon({ color: '#fbfbf7', thick: 0.0025 }), { at: [s * 0.038, 0.012, 0.097], cast: false }); white.scale.set(1.15, 0.8, 0.5); J.head.add(white);
    J.head.add(mesh(geo.sphere(0.0095, 10, 8), toon({ color: '#1c1714', outline: false }), { at: [s * 0.038, 0.011, 0.105], cast: false }));
    const brow = mesh(geo.rbox(0.04, 0.007, 0.01, 0.003), toon({ color: hairC, outline: false }), { at: [s * 0.04, 0.041, 0.101], cast: false }); brow.rotation.z = s * -0.12; J.head.add(brow);
  }
  J.head.add(mesh(geo.sphere(0.016, 10, 8), toon({ color: shade(skinC, -0.03), thick: 0.003 }), { at: [0, -0.018, 0.11], scale: [0.85, 1.15, 1], cast: false })); // nose
  J.mouth = mesh(geo.rbox(0.042, 0.007, 0.01, 0.003), toon({ color: '#7a3b33', outline: false }), { at: [0, -0.055, 0.1], cast: false }); J.head.add(J.mouth);
  if (o.beard) { const bd = mesh(geo.sphere(0.075, 14, 10), toon(HAIR[o.beard] || o.beard || hairC), { at: [0, -0.07, 0.045] }); bd.scale.set(1.1, 0.85, 0.85); J.head.add(bd); }
  if (o.glasses) for (const s of [-1, 1]) J.head.add(mesh(geo.torus(0.024, 0.005, 6, 16), toon({ color: '#1a1a1a', outline: false }), { at: [s * 0.04, 0.012, 0.108], cast: false }));
  // hair + hats
  const style = o.hairStyle || (o.hat === 'hood' || o.hat === 'helm' ? 'none' : 'short');
  if (style !== 'none' && style !== 'bald') {
    // a partial sphere tilted back: the hairline sits high at the front and low at the back
    const cap = mesh(geo.capS(0.118, style === 'buzz' ? 1.2 : 1.42), mHair, { at: [0, style === 'buzz' ? 0.006 : 0.012, -0.006] });
    cap.scale.set(0.98, 1.12, 1.06); cap.rotation.x = -0.5; J.head.add(cap);
    if (style === 'long') J.head.add(mesh(geo.rbox(0.2, 0.26, 0.08, 0.04), mHair, { at: [0, -0.08, -0.07] }));
    if (style === 'bun') J.head.add(mesh(geo.sphere(0.05, 12, 10), mHair, { at: [0, 0.09, -0.08] }));
    if (style === 'ponytail') J.head.add(mesh(geo.capsule(0.035, 0.16, 4, 10), mHair, { at: [0, -0.02, -0.13], rot: [0.5, 0, 0] }));
  }
  const hatC = o.hatColor || '#6b5a3a';
  if (o.hat === 'helmet') { const h = mesh(geo.sphere(0.138, 20, 12, ), toon(hatC), { at: [0, 0.035, -0.005] }); h.scale.set(1.0, 0.82, 1.08); J.head.add(h); J.head.add(mesh(geo.cyl(0.15, 0.155, 0.02, 20), toon(hatC), { at: [0, -0.005, -0.005] })); }
  if (o.hat === 'cap') { const h = mesh(geo.sphere(0.125, 18, 10), toon(hatC), { at: [0, 0.04, -0.005] }); h.scale.set(1, 0.7, 1.05); J.head.add(h); J.head.add(mesh(geo.rbox(0.16, 0.014, 0.1, 0.006), toon(hatC), { at: [0, 0.035, 0.12] })); }
  if (o.hat === 'hardhat') { const h = mesh(geo.sphere(0.135, 18, 10), toon(hatC), { at: [0, 0.045, 0] }); h.scale.set(1, 0.78, 1.08); J.head.add(h); J.head.add(mesh(geo.cyl(0.165, 0.165, 0.016, 20), toon(hatC), { at: [0, 0.01, 0.01] })); }
  if (o.hat === 'fedora' || o.hat === 'straw') { J.head.add(mesh(geo.cyl(0.21, 0.21, 0.014, 22), toon(hatC), { at: [0, 0.07, 0] })); J.head.add(mesh(geo.cyl(0.095, 0.115, 0.11, 18), toon(hatC), { at: [0, 0.125, 0] })); J.head.add(mesh(geo.cyl(0.117, 0.117, 0.03, 18), toon(o.hat === 'straw' ? '#a8382b' : shade(hatC, -0.15)), { at: [0, 0.095, 0] })); }
  if (o.hat === 'hood') { // a shell open at the front, framed by a fur ruff
    const hood = mesh(geo.hood(0.158), toon({ color: hatC, side: THREE.DoubleSide }), { at: [0, 0.015, -0.03] }); hood.scale.set(1, 1.1, 1.05); J.head.add(hood);
    const ring = mesh(geo.torus(0.112, 0.048, 10, 26), toon(o.fur || '#efe3cf'), { at: [0, 0.0, 0.088] }); ring.scale.set(0.98, 1.18, 0.8); J.head.add(ring);
  }
  if (o.hat === 'helm') { const h = mesh(geo.sphere(0.14, 18, 12), toon(hatC), { at: [0, 0.01, 0] }); h.scale.set(1, 1.15, 1.08); J.head.add(h); J.head.add(mesh(geo.rbox(0.16, 0.025, 0.02, 0.008), toon('#222'), { at: [0, 0.015, 0.145] })); }
  // period hats (silver-reel): bowler, top hat, flat cap
  const dark = o.hatColor || '#1c1a18';
  if (o.hat === 'bowler') { const h = mesh(geo.sphere(0.122, 20, 12), toon(dark), { at: [0, 0.075, 0] }); h.scale.set(1, 0.95, 1.06); J.head.add(h); J.head.add(mesh(geo.cyl(0.175, 0.175, 0.012, 22), toon(dark), { at: [0, 0.07, 0] })); J.head.add(mesh(geo.cyl(0.124, 0.124, 0.022, 20), toon(shade(dark, 0.08)), { at: [0, 0.085, 0] })); }
  if (o.hat === 'tophat') { J.head.add(mesh(geo.cyl(0.19, 0.19, 0.012, 22), toon(dark), { at: [0, 0.075, 0] })); J.head.add(mesh(geo.cyl(0.108, 0.1, 0.24, 20), toon(dark), { at: [0, 0.195, 0] })); J.head.add(mesh(geo.cyl(0.103, 0.103, 0.03, 20), toon(shade(dark, 0.1)), { at: [0, 0.1, 0] })); }
  if (o.hat === 'flatcap') { const h = mesh(geo.sphere(0.128, 18, 10), toon(o.hatColor || '#4a4440'), { at: [0, 0.045, 0.01] }); h.scale.set(1.04, 0.55, 1.12); J.head.add(h); J.head.add(mesh(geo.rbox(0.17, 0.012, 0.08, 0.006), toon(o.hatColor || '#4a4440'), { at: [0, 0.04, 0.125], rot: [0.12, 0, 0] })); }
  if (o.mustache) { const mu = mesh(geo.capsule(0.012, 0.05, 4, 8), toon(HAIR[o.mustache] || o.mustache || hairC), { at: [0, -0.038, 0.104], rot: [0, 0, Math.PI / 2] }); J.head.add(mu); }
  // arms
  const sleeveLong = o.sleeves !== 'short';
  const armMat = o.coat ? toon(o.coat) : mTop;
  for (const [s, k] of [[1, 'L'], [-1, 'R']]) {
    const sh = group(J.spine, [s * 0.215, 0.46, 0]); J['sh' + k] = sh;
    sh.add(mesh(geo.sphere(0.072, 14, 10), armMat));
    sh.add(mesh(geo.capsule(0.056, 0.2, 5, 12), armMat, { at: [0, -0.13, 0] }));
    const el = group(sh, [0, -0.27, 0]); J['el' + k] = el;
    el.add(mesh(geo.capsule(0.047, 0.19, 5, 12), sleeveLong ? armMat : mSkin, { at: [0, -0.11, 0] }));
    if (o.fur && o.hat === 'hood') el.add(mesh(geo.torus(0.05, 0.02, 6, 14), toon(o.fur), { at: [0, -0.21, 0], rot: [Math.PI / 2, 0, 0] }));
    const wr = group(el, [0, -0.245, 0]); J['wr' + k] = wr;
    wr.add(mesh(geo.sphere(0.05, 12, 10), mHand, { at: [0, -0.035, 0.005], scale: [0.85, 1.1, 0.75] }));
  }
  // legs
  for (const [s, k] of [[1, 'L'], [-1, 'R']]) {
    const hp = group(J.pelvis, [s * 0.092, -0.04, 0]); J['hip' + k] = hp;
    hp.add(mesh(geo.capsule(0.076, thighL - 0.1, 5, 12), mBot, { at: [0, -thighL / 2, 0] }));
    const kn = group(hp, [0, -thighL, 0]); J['kn' + k] = kn;
    kn.add(mesh(geo.capsule(0.06, shinL - 0.06, 5, 12), mBot, { at: [0, -shinL / 2, 0] }));
    const an = group(kn, [0, -shinL, 0]); J['an' + k] = an;
    an.add(mesh(geo.rbox(0.11, 0.08, 0.25, 0.035), mShoe, { at: [0, -0.035, 0.055] }));
  }
  H.pose = blankPose();
  H.apply = (p) => applyPose(H, p);
  H.apply(H.pose);
  H.root.traverse((m) => { if (m.isMesh) { m.castShadow = m.castShadow !== false; } });
  return H;
}

// poses ------------------------------------------------------------------------------------------------
export function blankPose() {
  return { drop: 0, bob: 0, pitch: 0, twist: 0, roll: 0, lean: 0, spineTwist: 0, side: 0, nod: 0, look: 0, tilt: 0,
    legL: 0, legR: 0, legLz: 0, legRz: 0, kneeL: 0, kneeR: 0, ankleL: 0, ankleR: 0,
    armL: 0.05, armR: 0.05, armLz: 0.1, armRz: 0.1, armLy: 0, armRy: 0, elbowL: 0.15, elbowR: 0.15, mouth: 0 };
}
function applyPose(H, p) {
  const J = H.J;
  J.pelvis.position.y = H.hipY + p.bob - p.drop;
  J.pelvis.rotation.set(p.pitch, p.twist, p.roll);
  J.spine.rotation.set(p.lean, p.spineTwist, p.side);
  J.neck.rotation.set(p.nod * 0.5, p.look * 0.5, p.tilt * 0.5);
  J.head.rotation.set(p.nod * 0.5, p.look * 0.5, p.tilt * 0.5);
  J.hipL.rotation.set(-p.legL, 0, p.legLz); J.knL.rotation.x = p.kneeL; J.anL.rotation.x = p.ankleL - (p.legL - p.kneeL) * 0.15;
  J.hipR.rotation.set(-p.legR, 0, -p.legRz); J.knR.rotation.x = p.kneeR; J.anR.rotation.x = p.ankleR - (p.legR - p.kneeR) * 0.15;
  J.shL.rotation.set(-p.armL, p.armLy, p.armLz); J.elL.rotation.x = -p.elbowL;
  J.shR.rotation.set(-p.armR, -p.armRy, -p.armRz); J.elR.rotation.x = -p.elbowR;
  J.mouth.scale.y = 1 + p.mouth * 4;
}
export function mixPose(a, b, k) { const o = {}; for (const key in a) o[key] = lerp(a[key], b[key] ?? a[key], k); return o; }

// actions: (t local seconds, opts) -> pose. Each starts from blankPose().
export const ACTIONS = {
  idle(t, o = {}) { const p = blankPose(); const b = Math.sin(t * 1.6 + (o.phase || 0)); p.bob = 0.004 * b; p.lean = 0.02 * b; p.armL = 0.04 + 0.02 * b; p.armR = 0.04 - 0.02 * b; p.look = o.look ?? 0; p.nod = o.nod ?? 0; return p; },
  stand(t, o) { return ACTIONS.idle(t, o); },
  walk(t, o = {}) {
    const sp = o.speed ?? 1.4, f = o.cadence ?? 0.55 + sp * 0.25, ph = 2 * Math.PI * f * t + (o.phase || 0), s = Math.sin(ph), c = Math.cos(ph), A = 0.42 * (o.stride ?? 1);
    const p = blankPose();
    p.legL = A * s; p.legR = -A * s; p.kneeL = 0.08 + 0.7 * Math.max(0, c) ** 1.3; p.kneeR = 0.08 + 0.7 * Math.max(0, -c) ** 1.3;
    p.armL = -0.4 * s; p.armR = 0.4 * s; p.elbowL = 0.3 + 0.15 * Math.max(0, -s); p.elbowR = 0.3 + 0.15 * Math.max(0, s);
    p.bob = 0.022 * Math.cos(2 * ph); p.twist = 0.09 * s; p.spineTwist = -0.14 * s; p.lean = 0.04 + (o.lean || 0); p.look = o.look || 0;
    return p;
  },
  run(t, o = {}) {
    const sp = o.speed ?? 4, f = o.cadence ?? 1.15 + sp * 0.06, ph = 2 * Math.PI * f * t + (o.phase || 0), s = Math.sin(ph), c = Math.cos(ph);
    const p = blankPose();
    p.legL = 0.75 * s + 0.1; p.legR = -0.75 * s + 0.1; p.kneeL = 0.35 + 1.25 * Math.max(0, c) ** 1.2; p.kneeR = 0.35 + 1.25 * Math.max(0, -c) ** 1.2;
    p.armL = -0.85 * s; p.armR = 0.85 * s; p.elbowL = 1.35; p.elbowR = 1.35; p.armLz = 0.15; p.armRz = 0.15;
    p.bob = 0.05 * Math.abs(Math.cos(ph)) - 0.03; p.twist = 0.12 * s; p.spineTwist = -0.2 * s; p.lean = 0.24; p.nod = -0.15; p.mouth = 0.4;
    return p;
  },
  sit(t, o = {}) { const p = ACTIONS.idle(t, o); p.drop = H_SEAT(o.seat ?? 0.46); p.legL = p.legR = 1.5; p.kneeL = p.kneeR = 1.5; p.armL = p.armR = 0.45; p.elbowL = p.elbowR = 0.9; p.lean = 0.08; return p; },
  kneel(t, o = {}) { const p = ACTIONS.idle(t, o); p.drop = 0.42; p.legL = 1.45; p.kneeL = 1.5; p.legR = -0.05; p.kneeR = 1.62; p.ankleR = -0.5; p.lean = 0.1; p.armL = 0.5; p.armR = 0.6; p.elbowL = 0.9; p.elbowR = 1.0; return p; },
  crouch(t, o = {}) { const p = ACTIONS.idle(t, o); p.drop = 0.3; p.legL = p.legR = 1.05; p.kneeL = p.kneeR = 1.75; p.lean = 0.5; p.armL = p.armR = 0.9; p.elbowL = p.elbowR = 0.5; return p; },
  point(t, o = {}) { const p = ACTIONS.idle(t, o); const k = smooth((t - (o.at ?? 0)) / 0.35); p.armR = lerp(0.05, 1.45 + (o.up ?? 0), k); p.armRy = 0.0; p.elbowR = lerp(0.15, 0.05, k); p.look = o.look ?? -0.15; p.lean = 0.03; return p; },
  wave(t, o = {}) { const p = ACTIONS.idle(t, o); const k = smooth((t - (o.at ?? 0)) / 0.3); p.armR = lerp(0.05, 0.5, k); p.armRz = lerp(0.1, 2.3, k); p.elbowR = lerp(0.15, 0.6 + 0.45 * Math.sin(t * 9), k); p.mouth = 0.5 * k; return p; },
  cheer(t, o = {}) { const p = ACTIONS.idle(t, o); const j = Math.abs(Math.sin(t * 5)); p.armL = p.armR = 0.4; p.armLz = p.armRz = 2.6; p.elbowL = p.elbowR = 0.3; p.bob = 0.06 * j; p.kneeL = p.kneeR = 0.25 * (1 - j); p.legL = p.legR = 0.12 * (1 - j); p.mouth = 0.8; return p; },
  hold(t, o = {}) { const p = ACTIONS.idle(t, o); p.armL = p.armR = o.reach ?? 0.95; p.elbowL = p.elbowR = o.bend ?? 0.75; p.armLz = p.armRz = 0.02; p.lean = 0.05; return p; },
  carry(t, o = {}) { const p = ACTIONS.walk(t, { ...o, speed: o.speed ?? 1.1 }); p.armL = p.armR = 0.75; p.elbowL = p.elbowR = 1.0; p.armLz = p.armRz = 0.05; return p; },
  mush(t, o = {}) { // standing on sled runners, holding the handlebar, knees soft, bouncing with the trail
    const p = blankPose(); const b = Math.sin(t * 7 + (o.phase || 0));
    p.drop = 0.07 + 0.015 * b; p.legL = 0.32; p.legR = 0.2; p.kneeL = 0.55; p.kneeR = 0.42; p.ankleL = -0.1; p.lean = 0.28 + 0.03 * b;
    p.armL = p.armR = 0.95; p.elbowL = p.elbowR = 0.55; p.armLz = p.armRz = 0.05; p.nod = -0.2; p.look = o.look || 0;
    if (o.shout) { const k = (Math.sin(t * 3) + 1) / 2; p.armR = lerp(0.95, 2.5, k * 0.9); p.elbowR = 0.3; p.mouth = 0.8; }
    return p;
  },
  lie(t, o = {}) { const p = blankPose(); return p; },
  salute(t, o = {}) { const p = ACTIONS.idle(t, o); const k = smooth((t - (o.at ?? 0)) / 0.3); p.armR = lerp(0.05, 1.2, k); p.armRz = lerp(0.1, 1.2, k); p.elbowR = lerp(0.15, 2.3, k); return p; },
  look(t, o = {}) { const p = ACTIONS.idle(t, o); p.look = o.look ?? 0.6; p.nod = o.nod ?? -0.1; return p; },
  shiver(t, o = {}) { const p = ACTIONS.idle(t, o); p.armL = p.armR = 0.6; p.armLz = p.armRz = -0.35; p.elbowL = p.elbowR = 2.0; p.roll = 0.015 * Math.sin(t * 40); p.nod = 0.15; return p; },
  talk(t, o = {}) { const p = ACTIONS.idle(t, o); p.mouth = 0.5 * Math.max(0, Math.sin(t * 14)) * Math.max(0, Math.sin(t * 3.1)); p.armR = 0.35 + 0.1 * Math.sin(t * 2); p.elbowR = 0.9; return p; },
};
const H_SEAT = (seat) => Math.max(0, 0.93 - seat - 0.02);
