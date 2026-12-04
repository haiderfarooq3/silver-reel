// The flying machine that fell into the Potomac nine days before the Wrights flew (December 8, 1903).
// silver-reel example: 19 shots from 11 voice lines. Sources: sources.md. Models: models.js (all primitives, real sizes).
import { aerodrome, houseboat, river, splash, flyer, rail, dunes, shed, castle, rowboat, lyingPaper, money, ice, riverfront } from './models.js';
const { scenes, split, THREE, core } = REEL;
const { toon, mesh, geo, group, clamp, lerp, smooth, EASE, RNG } = core;
// a kneeling reach (rescuers leaning over the side of a boat)
REEL.ACTIONS.reachDown = (t, o = {}) => { const p = REEL.ACTIONS.kneel(t, o); p.armL = p.armR = 1.25 + 0.08 * Math.sin(t * 3 + (o.phase || 0)); p.elbowL = p.elbowR = 0.25; p.armLz = p.armRz = 0.18; p.lean = 0.55; p.nod = 0.25; return p; };

split('hook', 'the', 2, 'hook_b');
split('hook', 'fell', 1, 'hook_c');
split('grant', 'built', 1, 'grant_b');
split('first', 'plunged', 1, 'first_b');
split('second', 'trapped', 1, 'second_b');
split('rescue', 'Langley', 1, 'rescue_b');
split('flyer', 'It', 1, 'flyer_b');
split('payoff', 'It', 1, 'payoff_b');

// ---------- shared helpers ----------
const winter = (S, o = {}) => S.sky({ palette: 'storm', top: '#9aa0a4', bottom: '#d6d6d2', fog: [70, 330], sunDir: [-0.4, 0.8, 0.5], shadowSize: o.shadow ?? 24, focus: o.focus || [0, 4, 4] });
const autumn = (S, o = {}) => S.sky({ palette: 'day', top: '#7f9cbc', bottom: '#e6e2d6', fog: [90, 380], sunDir: [0.6, 0.9, 0.4], shadowSize: o.shadow ?? 24, focus: o.focus || [0, 4, 4] });
// the launch: u = seconds since the catapult fired. mode 'plunge' (October 7: off the end, nose down into the river)
// or 'rear' (December 8: the rear wings fold, it rears up and topples into the water). Returns true once it is in the water.
function launch(a, hb, u, mode) {
  const y0 = hb.userData.trackTop + 1.25, z0 = hb.userData.trackStart + 5.5, zEnd = hb.userData.trackEnd + 2;
  const T = mode === 'rear' ? 0.55 : 0.9, v = (2 * (zEnd - z0)) / T;
  let y = y0, z = z0, pitch = 0, roll = 0, fold = 0, wet = false, sinkT = 0;
  if (u > 0 && u <= T) { const k = u / T; z = z0 + (zEnd - z0) * k * k; if (mode === 'rear') { fold = smooth((u - 0.12) / 0.3); pitch = -0.45 * smooth((u - 0.2) / 0.35); } }
  else if (u > T) {
    const tau = u - T;
    if (mode === 'plunge') {
      const ti = Math.sqrt((y0 - 0.5) / 3.5), tt = Math.min(tau, ti);
      z = zEnd + v * tt * 0.8; y = y0 - 3.5 * tt * tt; pitch = Math.min(0.95, 0.12 + tt * 0.65);
      if (tau > ti) { wet = true; sinkT = tau - ti; z += 1.6 * smooth(sinkT / 0.8); y = 0.5 - 1.7 * smooth(sinkT / 1.6); pitch = 0.95 + 0.15 * smooth(sinkT / 1.2); }
    } else {
      const a6 = 6, ti = (2.5 + Math.sqrt(6.25 + 4 * a6 * (y0 - 0.6))) / (2 * a6), tt = Math.min(tau, ti);
      fold = 1; z = zEnd + 5 * tt - 2 * tt * tt; y = y0 + 2.5 * tt - a6 * tt * tt; pitch = -0.45 - 1.15 * smooth(tt / 0.7); roll = 1.3 * smooth((tt - 0.35) / 0.8);
      if (tau > ti) { wet = true; sinkT = tau - ti; y = 0.6 - 1.2 * smooth(sinkT / 1.5); roll = 1.3 + 0.4 * smooth(sinkT / 1.2); pitch = -1.6 + 0.6 * smooth(sinkT / 1.5); }
    }
  }
  a.position.set(0, y, z); a.rotation.set(pitch, 0, roll, 'ZXY'); a.userData.fold(fold);
  return { wet, sinkT, at: [0, Math.min(y, 0.2), z] };
}
// when (seconds since launch) and where (z) the machine hits the water
function impact(hb, mode) {
  const y0 = hb.userData.trackTop + 1.25, z0 = hb.userData.trackStart + 5.5, zEnd = hb.userData.trackEnd + 2, T = mode === 'rear' ? 0.55 : 0.9, v = (2 * (zEnd - z0)) / T;
  if (mode === 'plunge') { const ti = Math.sqrt((y0 - 0.5) / 3.5); return { u: T + ti, z: zEnd + v * ti * 0.8 }; }
  const ti = (2.5 + Math.sqrt(6.25 + 24 * (y0 - 0.6))) / 12; return { u: T + ti, z: zEnd + 5 * ti - 2 * ti * ti };
}
// spectators and press in rowboats around the houseboat
function boats(S, list) { list.forEach(([x, z, face, n], i) => { const b = rowboat(S, { at: [x, 0, z], face }); for (let k = 0; k < (n ?? 2); k++) { const h = S.human({ outfit: k % 2 ? 'suit' : 'casual', hat: k % 2 ? 'bowler' : 'flatcap', at: [x + Math.sin(face * Math.PI / 180) * (k - 0.5) * 1.2, 0.3, z + Math.cos(face * Math.PI / 180) * (k - 0.5) * 1.2], face: face + 180, skin: 'fair' }); h.act('sit', { seat: 0.32, phase: i + k }); } }); }
function bob(S, obj, amp = 0.06, rate = 1.4, ph = 0) { const y = obj.position.y, rx = obj.rotation.x; S.every((t) => { obj.position.y = y + Math.sin(t * rate + ph) * amp; obj.rotation.x = rx + Math.sin(t * rate * 0.8 + ph) * 0.02; }); }

// ---------- hook: title card, the machine on its boat, the fall ----------
scenes.hook = (S) => {
  S.card({ kicker: 'December 8, 1903', title: "The Army's Flying Machine", sub: 'Nine days before Kitty Hawk' });
};
scenes.hook_b = (S) => { // "the Army's flying machine"
  winter(S, { focus: [0, 6, 2] });
  river(S, { color: '#535b60', shoreZ: -110 });
  riverfront(S, { z: -150 });
  const hb = houseboat(S, { at: [0, 0, 0] });
  const a = aerodrome(S, {}); hb.add(a);
  S.every((t) => { a.userData.spin(t); launch(a, hb, t - 1.0, 'rear'); });
  S.cam.move({ from: { pos: [-9, 2.2, 34], look: [0, 7.5, 4], fov: 44 }, to: { pos: [-7, 2.0, 30], look: [0, 7.8, 5], fov: 44 } }).shake(0.012);
};
scenes.hook_c = (S) => { // "fell into a river."
  winter(S, { focus: [0, 4, 14] });
  river(S, { color: '#535b60', shoreZ: -110 });
  riverfront(S, { z: -150 });
  const hb = houseboat(S, { at: [0, 0, 0] });
  const a = aerodrome(S, {}); hb.add(a);
  const I = impact(hb, 'rear'), U0 = 0.85;
  S.every((t) => { a.userData.spin(t * 0.5); launch(a, hb, t + U0, 'rear'); });
  splash(S, { at: [1.2, 0, I.z], t0: I.u - U0, size: 1.3 });
  S.cam.move({ from: { pos: [16, 3, 40], look: [0, 6, 12], fov: 42 }, to: { pos: [15, 2.5, 38], look: [0, 4, 13], fov: 42 } }).shake(0.02);
};

// ---------- grant: Langley at the Smithsonian, the money ----------
scenes.grant = (S) => { // "Samuel Langley, head of the Smithsonian,"
  autumn(S, { focus: [0, 6, 6], shadow: 40 });
  S.ground('grass');
  castle(S, { at: [0, 0, -14] });
  S.scatter((R) => S.tree('round', { scale: R.r(2.4, 3.6), seed: R.i(0, 99) }), { count: 16, area: [-60, 60, -60, -30] });
  const p = S.human({ outfit: 'suit', hat: 'tophat', beard: 'white', mustache: 'white', hair: 'white', at: [1.6, 0, 9], face: -10, skin: 'fair' });
  p.act('idle');
  S.cam.move({ from: { pos: [5, 1.6, 24], look: [0, 6, -4], fov: 46 }, to: { pos: [3.4, 1.65, 13.2], look: [1.4, 1.7, 8], fov: 44 } });
  S.callout('SAMUEL LANGLEY', { at: 'Samuel', style: 'label', y: 0.16 });
};
scenes.grant_b = (S) => { // "built it with a $50,000 grant."
  S.sky({ palette: 'indoor', fog: false, shadowSize: 2, focus: [0, 0.8, 0], sunDir: [0.5, 1, 0.3], sunI: 1.1, ambI: 0.55 });
  S.room({ floor: 'wood', wall: '#5a534b', wainscot: '#3a332c', window: false, width: 8, depth: 8 });
  S.prop('table', { at: [0, 0, 0] });
  const felt = mesh(geo.box(1.3, 0.01, 0.8), toon('#3b3631'), { cast: false }); felt.position.set(0, 0.765, 0); S.scene.add(felt);
  const top = 0.76;
  money(S, { at: [-0.32, top, 0.02] });
  const lamp = new THREE.PointLight('#fff2d6', 1.4, 5, 2); lamp.position.set(0.7, 1.7, 0.6); S.scene.add(lamp);
  S.cam.fn((t) => { const k = EASE.inOut(t / S.dur); return { pos: [lerp(0.42, 0.3, k), top + lerp(0.62, 0.5, k), lerp(0.7, 0.55, k)], look: [-0.02, top + 0.02, 0.02], fov: 40 }; });
  S.callout('$50,000', { at: '$50,000', y: 0.2 });
};

// ---------- boat: the houseboat and its catapult (October, Widewater, Virginia) ----------
scenes.boat = (S) => { // "It launched by catapult from a houseboat on the Potomac."
  autumn(S, { focus: [0, 4, 0], shadow: 26 });
  river(S, { shoreZ: -100 });
  const hb = houseboat(S, { at: [0, 0, 0] });
  const a = aerodrome(S, {}); hb.add(a); launch(a, hb, 0, 'plunge');
  boats(S, [[-14, 18, 30, 2], [16, 22, -20, 2], [22, -6, -70, 1]]);
  S.every((t) => a.userData.spin(t));
  S.cam.move({ from: { pos: [30, 14, 34], look: [0, 4.5, 2], fov: 42 }, to: { pos: [20, 11, 38], look: [0, 5, 3], fov: 42 } });
  S.callout('POTOMAC RIVER', { at: 'Potomac', style: 'label', y: 0.17 });
};

// ---------- first: October 7, the plunge ----------
const T_FIRST = 1.9; // seconds into the 'first' shot when the catapult fires
scenes.first = (S) => { // "On the first try, in October 1903,"
  autumn(S, { focus: [0, 5, 6] });
  river(S, { shoreZ: -100 });
  const hb = houseboat(S, { at: [0, 0, 0] });
  const a = aerodrome(S, {}); hb.add(a);
  boats(S, [[18, 10, -60, 2]]);
  S.every((t) => { a.userData.spin(t); launch(a, hb, t - T_FIRST, 'plunge'); });
  S.cam.move({ from: { pos: [26, 6, 14], look: [0, 6, 2], fov: 46 }, to: { pos: [25, 6, 17], look: [0, 6.2, 7], fov: 46 } }).shake(0.01);
  S.callout('OCT. 7, 1903', { at: 'October', y: 0.17 });
};
scenes.first_b = (S) => { // "it plunged into the river."
  autumn(S, { focus: [0, 3, 26] });
  river(S, { shoreZ: -100 });
  const hb = houseboat(S, { at: [0, 0, 0] });
  const a = aerodrome(S, {}); hb.add(a);
  // local time -> seconds since the catapult fired in the 'first' shot
  const u0 = S.t0 - (REEL.voice.lines.find((l) => l.id === 'first').t0 - 0.06 + T_FIRST), I = impact(hb, 'plunge');
  S.every((t) => { a.userData.spin(t); launch(a, hb, u0 + t, 'plunge'); });
  splash(S, { at: [0, 0, I.z + 1], t0: Math.max(0.05, I.u - u0), size: 1.4 });
  S.cam.move({ from: { pos: [-22, 1.8, I.z + 26], look: [0, 4, I.z - 6], fov: 40 }, to: { pos: [-20, 1.6, I.z + 24], look: [0, 2.5, I.z - 2], fov: 40 } }).shake(0.015);
};

// ---------- mortar: the reporter and the wreck ----------
scenes.mortar = (S) => { // "A reporter said it went in like a handful of mortar."
  autumn(S, { focus: [0, 1, 0], shadow: 14 });
  river(S, { shoreZ: -90 });
  const a = aerodrome(S, { at: [0, -0.4, -16] }); a.rotation.set(1.05, 0.5, 0.25);
  splash(S, { at: [0, 0, -12], t0: -0.8, size: 1.2 });
  const b = rowboat(S, { at: [0, 0, 3], face: 0 }); bob(S, b, 0.05);
  const rep = S.human({ outfit: 'suit', hat: 'bowler', mustache: 'black', at: [0, 0.3, 2.6], face: 180, skin: 'fair' });
  rep.act('sit', { seat: 0.32 });
  rep.act('hold', { reach: 0.55 });
  const pad = mesh(geo.box(0.16, 0.22, 0.015), toon('#ece6d6')); pad.position.set(0, -0.06, 0.06); pad.rotation.x = -0.9; rep.rig.J.wrL.add(pad);
  S.cam.move({ from: { pos: [0.9, 2.0, 6.9], look: [-0.3, 0.7, -10], fov: 46 }, to: { pos: [0.8, 1.85, 6.2], look: [-0.3, 0.7, -12], fov: 46 } }).shake(0.008);
};

// ---------- paper: the editorial ----------
scenes.paper = (S) => { // "The New York Times guessed real flight was 1 to 10 million years away."
  S.paper({ masthead: 'THE DAILY REPORT', date: 'NEW YORK, FRIDAY, OCTOBER 9, 1903', head: 'FLYING MACHINES WHICH DO NOT FLY', deck: 'An editorial', at: 0.9 });
  S.callout('1 TO 10 MILLION YEARS', S.wide ? { at: 'million', y: 0.76, size: 0.065 } : { at: 'million', y: 0.6, x: 0.455, size: 0.08 });
};

// ---------- second: December 8, the collapse ----------
const T_SECOND = 0.3;
scenes.second = (S) => { // "On December 8, it broke apart"
  winter(S, { focus: [0, 7, 8] });
  river(S, { color: '#535b60', shoreZ: -110 });
  riverfront(S, { z: -150 });
  ice(S, { at: [0, 0, 20], n: 26, w: 30, d: 12 });
  const hb = houseboat(S, { at: [0, 0, 0] });
  const a = aerodrome(S, {}); hb.add(a);
  boats(S, [[-16, 26, 20, 2]]);
  S.every((t) => { a.userData.spin(t); launch(a, hb, t - T_SECOND, 'rear'); });
  const I = impact(hb, 'rear');
  splash(S, { at: [1, 0, I.z], t0: T_SECOND + I.u, size: 1.2 });
  S.cam.move({ from: { pos: [30, 3, 44], look: [0, 8, 8], fov: 42 }, to: { pos: [28, 3, 42], look: [0, 7, 10], fov: 42 } }).shake(0.012);
  S.callout('DEC. 8, 1903', { at: 'December', y: 0.15 });
};
scenes.second_b = (S) => { // "and trapped its pilot in icy water."
  winter(S, { focus: [0, 0, 0], shadow: 12 });
  river(S, { color: '#4a5257', shoreZ: -110, amp: 0.16 });
  riverfront(S, { z: -150 });
  ice(S, { n: 50, w: 22, d: 16 });
  const a = aerodrome(S, { at: [0, 0.2, -6], pilot: false }); a.rotation.set(-1.4, 0.4, 1.6, 'ZXY'); a.userData.fold(1);
  splash(S, { at: [-1.5, 0, -8], t0: -0.9, size: 0.6 });
  // the pilot in the water by the wreck: head and an arm
  const m = S.human({ outfit: 'suit', hat: 'cap', at: [2.2, -1.3, 5.2], face: 200, skin: 'fair' });
  m.act('wave', { at: 0.3 });
  bob(S, m.root, 0.08, 2.2);
  S.cam.move({ from: { pos: [4.2, 1.1, 12.5], look: [0.4, 0.6, -3], fov: 44 }, to: { pos: [3.8, 1.0, 11.2], look: [0.8, 0.4, -2], fov: 44 } }).shake(0.018);
};

// ---------- rescue: Manly pulled out; Langley alone ----------
scenes.rescue = (S) => { // "Charles Manly was pulled out safe."
  winter(S, { focus: [0, 0, 0], shadow: 10 });
  river(S, { color: '#4a5257', shoreZ: -110 });
  riverfront(S, { z: -150 });
  ice(S, { n: 30, w: 18, d: 14 });
  const b = rowboat(S, { at: [0, 0, 0], face: 0 }); bob(S, b, 0.05);
  for (const [z, ph] of [[-0.7, 0], [0.6, 1.3]]) { const r = S.human({ outfit: 'sailor', hat: 'cap', at: [0.3, 0.3, z], face: 90, skin: 'fair' }); r.act('reachDown', { phase: ph }); }
  const m = S.human({ outfit: 'suit', hairStyle: 'short', at: [1.55, -1.35, 0], face: -90, skin: 'fair' });
  m.act('cheer');
  m.move({ from: [1.55, -1.35, 0], to: [1.4, -1.0, 0], t0: 0.2, t1: S.dur, ease: 'out', face: false });
  S.cam.move({ from: { pos: [4.8, 1.0, 1.5], look: [0.5, 0.55, 0], fov: 46 }, to: { pos: [4.3, 0.9, 1.2], look: [0.6, 0.6, 0], fov: 46 } }).shake(0.012);
  S.callout('CHARLES MANLY', { at: 'Manly', style: 'label', y: 0.17 });
};
scenes.rescue_b = (S) => { // "Langley was mocked and never tried again."
  S.sky({ palette: 'indoor', fog: false, shadowSize: 4, focus: [0, 1, 0], sunDir: [-0.5, 0.9, 0.6] });
  S.room({ floor: 'wood', wall: '#6e675e', wainscot: '#3e3832', window: true, view: '#a8a8a2', width: 7, depth: 7 });
  S.prop('table', { at: [0, 0, 0] });
  S.prop('chair', { at: [0, 0, -0.75] });
  const p = S.human({ outfit: 'suit', beard: 'white', mustache: 'white', hair: 'white', at: [0, 0, -0.75], face: 0, skin: 'fair' });
  p.act('sit', { seat: 0.46 });
  const R = RNG('papers');
  for (let i = 0; i < 9; i++) { const pp = mesh(geo.box(0.42, 0.012, 0.3), toon(i % 2 ? '#e4dcc8' : '#d6cdb8')); pp.position.set(R.r(-0.5, 0.5), 0.77 + i * 0.012, R.r(-0.1, 0.25)); pp.rotation.y = R.r(-0.5, 0.5); S.scene.add(pp); }
  const lamp = new THREE.PointLight('#fff0d0', 5, 6, 2); lamp.position.set(-0.8, 1.5, 0.4); S.scene.add(lamp);
  S.cam.move({ from: { pos: [0.4, 1.5, 3.4], look: [0, 1.0, -0.4], fov: 44 }, to: { pos: [0.2, 1.35, 2.5], look: [0, 1.05, -0.5], fov: 44 } });
  S.iris({ out: 0.7, at: [0.5, 0.45] });
};

// ---------- nine: the map, Washington to Kitty Hawk ----------
scenes.nine = (S) => { // "Nine days later, two bicycle makers flew in North Carolina."
  S.map({ region: [0.08, 0.2, 0.84, 0.66], bbox: [-79.6, 34.6, -74.6, 39.6], rivers: ['Potomac'], routes: [{ path: [[-77.03, 38.88], [-76.6, 37.6], [-76.1, 36.6], [-75.67, 36.02]], from: 'later', to: 'flew' }], pins: [{ at: [-77.03, 38.88], label: 'WASHINGTON', when: 0.2 }, { at: [-75.67, 36.02], label: 'KITTY HAWK', when: 'North' }] });
  S.callout('9 DAYS LATER', { at: 'Nine', y: S.wide ? 0.135 : 0.12, size: 0.1 });
  S.iris({ in: 0.45 });
};

// ---------- flyer: Kill Devil Hills, December 17 ----------
function sandScene(S, o = {}) {
  S.sky({ palette: 'storm', top: '#a9aeb0', bottom: '#e2e0d8', fog: [60, 300], sunDir: [0.5, 0.7, -0.4], shadowSize: o.shadow ?? 14, focus: o.focus || [0, 1, 2] });
  dunes(S, { hillAt: [30, -70], hill: 22 });
  shed(S, { at: [-16, 0, -14], face: 15 }); shed(S, { at: [-6, 0, -20], face: 5 });
  S.dust({ count: 700, color: '#efe9da', wind: [6, 0, 1], box: [40, 3, 40], size: 0.06, opacity: 0.5 });
}
const FLY0 = 0.35; // seconds into flyer_b when the Flyer starts its run
function flyerPath(t) { // t = seconds since the run started: 40 ft of rail, lift, low flight for 12 s
  const z = -6 + 3.2 * t + 1.1 * t * t, y = 0.2 + Math.max(0, z - 3) * 0.22 * (1 - Math.exp(-Math.max(0, z - 3) / 8)) * 1.2;
  return { z, y: Math.min(y, 3.2), pitch: z > 3 ? -0.08 : 0 };
}
scenes.flyer = (S) => { // "Their plane cost under $1,000."
  sandScene(S, {});
  rail(S, { at: [0, 0, 0] });
  const f = flyer(S, { at: [0, 0.2, -6] });
  const w = S.human({ outfit: 'suit', hat: 'flatcap', at: [6.6, 0, -6], face: 0, skin: 'fair' }); w.act('idle');
  S.every((t) => f.userData.spin(t * 0.4));
  S.cam.move({ from: { pos: [-10.5, 4.6, -17], look: [0.8, 1.0, -5], fov: 44 }, to: { pos: [-9, 4.0, -15.5], look: [0.8, 1.0, -5], fov: 44 } });
  S.callout('UNDER $1,000', { at: '$1,000', y: 0.17 });
};
scenes.flyer_b = (S) => { // "It flew for 12 seconds."
  sandScene(S, { focus: [0, 1, 4] });
  rail(S, { at: [0, 0, 0] });
  const f = flyer(S, { at: [0, 0.2, -6] });
  const w = S.human({ outfit: 'suit', hat: 'flatcap', at: [6.6, 0, -6], face: 0, skin: 'fair' });
  w.act('run', { speed: 3.5 }).move({ from: [6.6, 0, -6], to: [6.6, 0, 6], t0: FLY0, t1: S.dur });
  S.every((t) => { f.userData.spin(t); const u = Math.max(0, t - FLY0), p = flyerPath(u); f.position.set(0, p.y, p.z); f.rotation.x = p.pitch; });
  S.cam.fn((t) => { const u = Math.max(0, t - FLY0), p = flyerPath(u); return { pos: [-14, 4.2, p.z * 0.75 - 4], look: [0, 1.4 + p.y * 0.5, p.z], fov: 44 }; });
  S.callout('12 SECONDS', { at: '12', y: 0.17 });
};

// ---------- payoff: the editorial on the sand, the Flyer goes by ----------
scenes.payoff = (S) => { // "The Times had guessed millions of years."
  sandScene(S, { focus: [0, 0, 0], shadow: 8 });
  lyingPaper(S, { at: [0, 0.02, 0], face: 20, head: 'FLYING MACHINES|WHICH DO NOT FLY' });
  // the Flyer passes overhead: only its shadow sweeps across the headline (sun from +x, -z)
  const f = flyer(S, { at: [0, 0, 0] });
  const sd = S.sun.position.clone().sub(S.sun.target.position).normalize(), H = 3.0, sx = H * sd.x / sd.y, sz = H * sd.z / sd.y;
  S.every((t) => { f.userData.spin(t); f.position.set(sx + 11 * (t - 1.25), H, sz); f.rotation.y = Math.PI / 2; });
  S.cam.move({ from: { pos: [0.05, 1.85, 0.6], look: [0, 0.02, -0.02], fov: 46 }, to: { pos: [0.05, 1.65, 0.5], look: [0, 0.02, -0.02], fov: 46 } });
};
scenes.payoff_b = (S) => { // "It took 69 days."
  sandScene(S, { focus: [0, 1, -6] });
  rail(S, { at: [0, 0, 0] });
  const f = flyer(S, {});
  S.every((t) => { f.userData.spin(t); const p = flyerPath(2.4 + t); f.position.set(0, p.y, p.z); f.rotation.x = p.pitch; });
  S.cam.fn((t) => { const p = flyerPath(2.4 + t); return { pos: [3.2, 1.3, -15 + t * 0.6], look: [0, 1.8 + p.y * 0.5, p.z], fov: 42 }; });
  S.callout('69 DAYS', { at: '69', y: 0.17, size: 0.14 });
};
