// silver-reel runtime: loads the piece (piece.json, voice.json, story.js), cuts it into shots on the voice lines,
// builds each shot's 3D set from its scene function, renders it clean into a target, then runs the film pass
// (silver print, grain, dust, scratches, flicker, weave, iris) and draws the typewriter subtitles on top.
// Deterministic: a frame depends only on t. Exposes window.TIMELINE, window.renderFrame, window.renderAudioWav.
import * as THREE from 'three';
import * as core from './kit/core.js';
import { makeHuman, ACTIONS, OUTFITS, blankPose, mixPose } from './kit/human.js';
import { makeQuadruped, dressQuadruped, QACTIONS, blankQ, COATS, PLANS } from './kit/animal.js';
import * as world from './kit/world.js';
import PROPS from './kit/props.js';
import * as reel from './kit/reel.js';
import { makeFilm, stock, STOCKS, irisEase } from './kit/film.js';
import { buildChunks, makeOverlay, srtFromVoice, norm } from './kit/overlay.js';
import { renderScore } from './kit/audio.js';

const { RNG, EASE, clamp, lerp, v3, DEG } = core;
const QS = new URLSearchParams(location.search);
const get = async (u) => { const r = await fetch(u, { cache: 'no-store' }); if (!r.ok) throw new Error(`${u}: ${r.status}`); return r.json(); };
const PIECE = await get('/piece/piece.json');
let VOICE = null; try { VOICE = await get('/piece/voice.json'); } catch { VOICE = null; }
const FORMAT = QS.get('format') || (PIECE.formats || ['9:16'])[0];
const [W, H] = FORMAT === '16:9' ? [1920, 1080] : FORMAT === '1:1' ? [1080, 1080] : [1080, 1920];
const WIDE = W > H, FPS = PIECE.fps || 24;

// fonts (bundled, OFL / Apache-2.0): ReelDisplay = Limelight (art deco titles), ReelSans = Oswald (labels, maps),
// ReelType = Special Elite (typewriter subtitles). CelHead/CelRound are aliases so cel-story style props keep working.
for (const [fam, file] of [['ReelDisplay', 'Limelight-Regular.ttf'], ['ReelSans', 'Oswald-Variable.ttf'], ['ReelType', 'SpecialElite-Regular.ttf'], ['CelHead', 'Oswald-Variable.ttf'], ['CelRound', 'Oswald-Variable.ttf']]) {
  try { const f = new FontFace(fam, `url(/engine/fonts/${file})`, fam === 'ReelSans' || fam.startsWith('Cel') ? { weight: '200 700' } : {}); await f.load(); document.fonts.add(f); } catch (e) { console.warn('font', fam, e.message); }
}

// timeline: one shot per voice line (cut a hair before the line starts), plus optional word splits
if (!VOICE) { // no voice yet: estimate from the script so scenes can be blocked out
  let t = 0.3; const lines = [];
  const sc = await get('/piece/voice/script.json').catch(() => ({ lines: [] }));
  for (const L of sc.lines) { const words = L.text.split(/\s+/).filter(Boolean), d = words.length / 3.2; lines.push({ id: L.id, text: L.text, t0: t, t1: t + d, words: words.map((w, i) => ({ w, t0: t + (i * d) / words.length, t1: t + ((i + 1) * d) / words.length })) }); t += d + (L.after ?? 0.3); }
  VOICE = { duration: t + 0.6, lines, estimated: true };
}
const DURATION = PIECE.duration || VOICE.duration;
const FRAMES = Math.ceil(DURATION * FPS);
const REEL = { THREE, scenes: {}, splits: [], core, reel, PROPS, OUTFITS, COATS, PLANS, ACTIONS, QACTIONS, world, STOCKS, piece: PIECE, voice: VOICE, format: FORMAT, W, H, wide: WIDE, fps: FPS };
REEL.split = (line, word, n = 1, key) => REEL.splits.push({ line, word, n, key });
window.REEL = REEL; window.CEL = REEL; // CEL: so cel-story scenes can be pasted in
await import('/piece/story.js');

const LEAD = PIECE.cutLead ?? 0.06;
const cuts = VOICE.lines.map((L, i) => ({ key: L.id, t: i === 0 ? 0 : Math.max(0, L.t0 - LEAD), line: L }));
for (const sp of REEL.splits) {
  const L = VOICE.lines.find((l) => l.id === sp.line); if (!L) { console.warn('split: no line', sp.line); continue; }
  let seen = 0; const w = L.words.find((x) => norm(x.w) === norm(sp.word) && ++seen === sp.n);
  if (!w) { console.warn('split: word not found', sp.line, sp.word); continue; }
  cuts.push({ key: sp.key, t: Math.max(0, w.t0 - 0.05), line: L });
}
cuts.sort((a, b) => a.t - b.t);
const SHOTS = cuts.map((c, i) => ({ ...c, t0: c.t, t1: i + 1 < cuts.length ? cuts[i + 1].t : DURATION, index: i }));
const CHUNKS = buildChunks(VOICE, PIECE.captions || {});

// renderer -> clean target (4x MSAA) -> film pass -> canvas -> 2D compositor (subtitles, callouts)
const glCanvas = document.createElement('canvas');
const renderer = new THREE.WebGLRenderer({ canvas: glCanvas, antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(1); renderer.setSize(W, H, false);
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
const target = new THREE.WebGLRenderTarget(W, H, { samples: 4, type: THREE.HalfFloatType });
const FILM = makeFilm(W, H);
const BASE_FILM = stock(PIECE.film?.stock || 'silver', PIECE.film || {});
const out = document.getElementById('c'); out.width = W; out.height = H; out.style.width = `${Math.min(W, 540 * W / H)}px`;
const ctx = out.getContext('2d');
const OVER = makeOverlay(W, H, PIECE);
const camera = new THREE.PerspectiveCamera(45, W / H, 0.05, 900);

// ---------- actors ----------
class Actor {
  constructor(S, rig, kind, o = {}) {
    this.S = S; this.rig = rig; this.kind = kind; this.root = rig.root; this.acts = []; this.moves = []; this.o = o;
    this.base = v3(o.at || [0, 0, 0]); this.yaw = (o.face ?? 0) * DEG; this.root.position.copy(this.base); this.root.rotation.y = this.yaw;
    S.scene.add(this.root); S.actors.push(this);
  }
  // act(name, opts, from): switch to an action at local time `from` (seconds into the shot, or a word: S.at('word'))
  act(name, opts = {}, from = 0) { this.acts.push({ name, opts, from: typeof from === 'string' ? this.S.at(from) : from }); this.acts.sort((a, b) => a.from - b.from); return this; }
  // move({ to, from, t0, t1, ease, face }) or move({ path: [[x,y,z]...], t0, t1 })
  move(o) { const m = { ...o, t0: typeof o.t0 === 'string' ? this.S.at(o.t0) : o.t0 ?? 0, t1: typeof o.t1 === 'string' ? this.S.at(o.t1) : o.t1 ?? this.S.dur }; m.pts = (o.path || [o.from || this.base.toArray(), o.to]).map(v3); this.moves.push(m); return this; }
  face(deg) { this.yaw = deg * DEG; return this; }
  pos() { return this.root.position.clone(); }
  head() { const p = new THREE.Vector3(); (this.rig.J.head || this.rig.root).getWorldPosition(p); return p; }
  poseAt(t) {
    const A = this.acts.length ? this.acts : [{ name: 'stand', opts: {}, from: 0 }];
    let i = A.length - 1; while (i > 0 && A[i].from > t) i--;
    const lib = this.kind === 'human' ? ACTIONS : QACTIONS, cur = A[i];
    const f = (a) => (lib[a.name] || lib.stand || lib.idle)(t - (a.opts.local ? a.from : 0), { ...a.opts, A: this.rig });
    let p = f(cur);
    if (i > 0 && t - cur.from < 0.25) p = this.kind === 'human' ? mixPose(f(A[i - 1]), p, core.smooth((t - cur.from) / 0.25)) : mixQ(f(A[i - 1]), p, core.smooth((t - cur.from) / 0.25));
    return p;
  }
  update(t) {
    if (this.o.still) t = 0;
    this.rig.apply(this.poseAt(t));
    let pos = this.base.clone(), yaw = this.yaw;
    for (const m of this.moves) {
      if (t < m.t0) { if (m === this.moves[0]) pos = m.pts[0].clone(); continue; }
      const k = (m.ease ? EASE[m.ease] : EASE.linear)((t - m.t0) / Math.max(1e-3, m.t1 - m.t0));
      pos = along(m.pts, k);
      if (m.face !== false) { const ahead = along(m.pts, Math.min(1, k + 0.01)), back = along(m.pts, Math.max(0, k - 0.01)); const d = ahead.sub(back); if (d.lengthSq() > 1e-8) yaw = Math.atan2(d.x, d.z); }
    }
    this.root.position.copy(pos); this.root.rotation.y = yaw;
  }
}
function mixQ(a, b, k) { const o = { ...b }; for (const key in a) if (typeof a[key] === 'number') o[key] = lerp(a[key], b[key], k); o.legs = a.legs.map((l, i) => [lerp(l[0], b.legs[i][0], k), lerp(l[1], b.legs[i][1], k)]); return o; }
function along(pts, k) { if (pts.length === 1) return pts[0].clone(); const seg = (pts.length - 1) * clamp(k), i = Math.min(pts.length - 2, Math.floor(seg)); return pts[i].clone().lerp(pts[i + 1], seg - i); }

// ---------- camera ----------
function makeCam(S) {
  let fn = () => ({ pos: v3([0, 1.6, 6]), look: v3([0, 1, 0]), fov: 45 });
  let shake = 0, roll = 0;
  const ez = (o) => (o.ease ? EASE[o.ease] : EASE.inOut);
  const span = (o, t) => { const t0 = typeof o.t0 === 'string' ? S.at(o.t0) : o.t0 ?? 0, t1 = typeof o.t1 === 'string' ? S.at(o.t1) : o.t1 ?? S.dur; return ez(o)((t - t0) / Math.max(1e-3, t1 - t0)); };
  const C = {
    set(o) { const p = v3(o.pos), l = v3(o.look || [0, 1, 0]), f = o.fov ?? 45; fn = () => ({ pos: p.clone(), look: l.clone(), fov: f }); return C; },
    move(o) { const a = o.from, b = o.to; fn = (t) => { const k = span(o, t); return { pos: v3(a.pos).lerp(v3(b.pos), k), look: v3(a.look || [0, 1, 0]).lerp(v3(b.look || a.look || [0, 1, 0]), k), fov: lerp(a.fov ?? 45, b.fov ?? a.fov ?? 45, k) }; }; return C; },
    orbit(o) { const c = v3(o.center || [0, 0, 0]); fn = (t) => { const k = span({ ease: 'inOut', ...o }, t), a = lerp(o.from ?? 0, o.to ?? 30, k) * DEG, r = lerp(o.radius ?? 4, o.radiusTo ?? o.radius ?? 4, k), h = lerp(o.height ?? 1.5, o.heightTo ?? o.height ?? 1.5, k); return { pos: c.clone().add(new THREE.Vector3(Math.sin(a) * r, h, Math.cos(a) * r)), look: c.clone().add(v3(o.look || [0, 1, 0])), fov: o.fov ?? 45 }; }; return C; },
    track(actor, o = {}) { fn = (t) => { const p = actor.pos(), off = v3(o.offset || [0, 1.5, 4]), lk = v3(o.look || [0, 0.8, 0]); if (o.local) { off.applyAxisAngle(new THREE.Vector3(0, 1, 0), actor.root.rotation.y); lk.applyAxisAngle(new THREE.Vector3(0, 1, 0), actor.root.rotation.y); } const k = o.to ? span(o, t) : 0; if (o.to) off.lerp(v3(o.to), k); return { pos: p.clone().add(off), look: p.clone().add(lk), fov: o.fov ?? 45 }; }; return C; },
    push(o) { const look = v3(o.look || [0, 1, 0]), dir = v3(o.dir || [0, 0.25, 1]).normalize(); fn = (t) => { const k = span({ ease: 'out', ...o }, t), d = lerp(o.from ?? 5, o.to ?? 3, k); return { pos: look.clone().addScaledVector(dir, d), look: look.clone(), fov: o.fov ?? 45 }; }; return C; },
    // fn(t => ({ pos, look, fov })): arrays or Vector3s both work
    fn(f) { fn = (t) => { const c = f(t); return { pos: v3(c.pos), look: v3(c.look || [0, 1, 0]), fov: c.fov ?? 45 }; }; return C; },
    shake(a = 0.02) { shake = a; return C; },
    roll(r = 0) { roll = r * DEG; return C; },
    get: (t) => { const c = fn(t); if (shake) { const R = (k) => Math.sin(t * (7.3 + k)) * 0.6 + Math.sin(t * (3.1 + k * 2)) * 0.4; c.pos.add(new THREE.Vector3(R(0), R(1), R(2)).multiplyScalar(shake)); c.look.add(new THREE.Vector3(R(3), R(4), 0).multiplyScalar(shake * 0.6)); } c.roll = roll; return c; },
  };
  return C;
}

// ---------- the per-shot API handed to scenes ----------
function makeS(scene, shot) {
  const S = { THREE, scene, camera, key: shot.key, t0: shot.t0, t1: shot.t1, dur: shot.t1 - shot.t0, line: shot.line, index: shot.index, format: FORMAT, wide: WIDE, W, H, fps: FPS, actors: [], updaters: [], lateUpdaters: [], callouts: [], filmOpts: null, irisOpts: null, rng: RNG('shot', shot.key, shot.index), core, kit: { PROPS, world, OUTFITS, COATS, PLANS, reel } };
  S.every = (fn) => { S.updaters.push(fn); return S; };
  S.late = (fn) => { S.lateUpdaters.push(fn); return S; }; // runs after the camera is placed (things that follow the camera)
  // local time of the nth occurrence of a word in this shot's line (falls back to 0)
  S.at = (word, n = 1) => { let seen = 0; const w = shot.line.words.find((x) => norm(x.w) === norm(word) && ++seen === n); if (!w) { console.warn(`S.at: "${word}" not in line ${shot.line.id}`); return 0; } return Math.max(0, w.t0 - shot.t0); };
  S.word = S.at;
  S.sky = (o = {}) => { S.skySet = true; return world.setSky(S, o); };
  S.ground = (kind, o) => world.setGround(S, kind, o);
  S.clouds = (o) => world.clouds(S, o);
  S.mountains = (o) => world.mountains(S, o);
  S.night = (o) => world.nightSky(S, o);
  S.room = (o) => world.room(S, o);
  S.snow = (o = {}) => world.particles(S, { size: 0.08, fall: 1.2, ...o });
  S.dust = (o = {}) => world.particles(S, { size: 0.05, fall: -0.15, wind: [0.6, 0, 0], color: '#e8d6b0', opacity: 0.6, ...o });
  S.scatter = (make, o) => world.scatter(S, make, o);
  S.tree = (kind, o) => world.tree(kind, o);
  S.add = (obj, o = {}) => { if (o.at) obj.position.set(...o.at); if (o.face != null) obj.rotation.y = o.face * DEG; if (o.scale != null) obj.scale.setScalar(o.scale); scene.add(obj); if (obj.userData.update) S.every((t) => obj.userData.update(t)); return obj; };
  S.prop = (name, o = {}) => { const mk = PROPS[name]; if (!mk) throw new Error(`no prop "${name}"`); return S.add(mk.needsS ? mk(S, o) : mk(o), o); };
  S.human = (o = {}) => new Actor(S, makeHuman(o), 'human', o);
  S.animal = (o = {}) => { const rig = makeQuadruped(o); dressQuadruped(rig, o.gear || {}); return new Actor(S, rig, 'animal', o); };
  S.dog = (o = {}) => S.animal({ plan: 'dog', ...o });
  S.horse = (o = {}) => S.animal({ plan: 'horse', coat: 'horse', ...o });
  S.cam = makeCam(S);
  S.focus = (p) => world.sunFollow(S, v3(p));
  // callout(text, { at: word | seconds, until: word | seconds, pos: 'upper'|'center'|'lower', y, x, size, style: 'title'|'label' })
  S.callout = (text, o = {}) => { const a = typeof o.at === 'string' ? S.at(o.at) : o.at ?? 0.1, b = typeof o.until === 'string' ? S.at(o.until) : o.until ?? S.dur; S.callouts.push({ ...o, text, t0: S.t0 + a, t1: S.t0 + b }); return S; };
  // film look for this shot: S.film({ stock: 'sepia', grain: 0.12, ... }) on top of the piece's film settings
  S.film = (o = {}) => { S.filmOpts = { ...(S.filmOpts || {}), ...o }; return S; };
  // iris for this shot: S.iris({ in: 0.5, out: 0.6, at: [0.5, 0.45] }) (seconds; at = centre in frame fractions)
  S.iris = (o = {}) => { S.irisOpts = { ...(S.irisOpts || {}), ...o }; return S; };
  // newsreel kit (engine/kit/reel.js): title cards, spinning newspapers, maps, globes ...
  for (const [name, fn] of Object.entries(reel)) if (typeof fn === 'function' && !name.startsWith('_')) S[name] = (...a) => fn(S, ...a);
  return S;
}
function defaultScene(S) { S.sky(); S.ground('grass'); S.clouds(); S.cam.set({ pos: [0, 1.6, 6], look: [0, 1.2, 0] }); }

let CUR = null;
function shotAt(t) { let i = SHOTS.length - 1; while (i > 0 && SHOTS[i].t0 > t) i--; return SHOTS[i]; }
function build(shot) {
  if (CUR && CUR.shot === shot) return CUR;
  if (CUR) CUR.scene.traverse((o) => { if ((o.isMesh || o.isPoints) && o.material && !Array.isArray(o.material)) o.material.dispose(); });
  core.resetMaterials();
  const scene = new THREE.Scene(), S = makeS(scene, shot);
  const fn = REEL.scenes[shot.key];
  if (!fn) console.warn(`no scene for "${shot.key}", using a default`);
  (fn || defaultScene)(S);
  if (!S.skySet && !S.noSky) world.setSky(S, {});
  CUR = { shot, scene, S, film: stock(BASE_FILM, S.filmOpts) };
  return CUR;
}
// iris radius at global time t (1.5 = open): the piece opens and closes on an iris, shots can add their own
function irisAt(t, shot, S) {
  let r = 1.5, c = [0.5, 0.5];
  const P = PIECE.iris === false ? null : { in: 0.45, out: 0.6, ...(PIECE.iris || {}) };
  if (P && P.in && t < P.in) r = Math.min(r, 1.5 * irisEase(t / P.in));
  if (P && P.out && DURATION - t < P.out) r = Math.min(r, 1.5 * irisEase((DURATION - t) / P.out));
  const o = S.irisOpts; if (o) { const lt = t - shot.t0; if (o.at) c = o.at; if (o.in && lt < o.in) r = Math.min(r, 1.5 * irisEase(lt / o.in)); if (o.out && S.dur - lt < o.out) r = Math.min(r, 1.5 * irisEase((S.dur - lt) / o.out)); }
  return { r, c };
}
function renderFrame(t) {
  t = clamp(t, 0, DURATION - 1e-4);
  const frame = Math.round(t * FPS);
  const B = build(shotAt(t)), { shot, scene, S } = B;
  const lt = t - shot.t0;
  for (const a of S.actors) a.update(lt);
  for (const f of S.updaters) f(lt, lt / S.dur);
  const c = S.cam.get(lt);
  camera.fov = c.fov; camera.aspect = W / H; camera.updateProjectionMatrix();
  camera.position.copy(c.pos); camera.up.set(0, 1, 0); camera.lookAt(c.look); if (c.roll) camera.rotateZ(c.roll);
  camera.updateMatrixWorld();
  for (const f of S.lateUpdaters) f(lt, lt / S.dur);
  renderer.setRenderTarget(target); renderer.render(scene, camera);
  const ir = irisAt(t, shot, S);
  const sinceCut = shot.index > 0 && PIECE.splice !== false ? Math.round(lt * FPS) : 99;
  const film = S.filmLive ? stock(B.film, S.filmLive(lt)) : B.film; // S.filmLive = (t) => ({ ... }) animates the look inside a shot
  FILM.render(renderer, target.texture, film, frame, { iris: ir.r, irisC: ir.c, flash: sinceCut === 0 ? 1 : sinceCut === 1 ? 0.35 : 0 });
  ctx.drawImage(glCanvas, 0, 0, W, H);
  OVER.callouts(ctx, t, S.callouts, frame);
  OVER.captions(ctx, t, CHUNKS);
  return true;
}
window.renderFrame = renderFrame;
window.renderAudioWav = async () => (PIECE.music === false ? null : renderScore(DURATION, PIECE.music || {}, { fps: FPS, cuts: SHOTS.map((s) => s.t0) }));
window.captionsSrt = () => srtFromVoice(VOICE);
window.TIMELINE = { fps: FPS, frames: FRAMES, width: W, height: H, gpu: true, duration: DURATION, shots: SHOTS.map((s) => ({ key: s.key, t0: +s.t0.toFixed(3), t1: +s.t1.toFixed(3), hasScene: !!REEL.scenes[s.key] })), estimated: !!VOICE.estimated, chunks: CHUNKS.length };
// text boxes for the check step: subtitle + callout rectangles at time t
window.textBoxes = (t) => { const { S } = build(shotAt(t)); return OVER.boxes(ctx, t, CHUNKS, S.callouts); };
// live preview in a normal browser tab: ?t=3.2 freezes a frame, otherwise it plays (no audio)
if (!QS.has('export')) {
  if (QS.has('t')) renderFrame(parseFloat(QS.get('t')));
  else { const start = performance.now(); const tick = () => { renderFrame(((performance.now() - start) / 1000) % DURATION); requestAnimationFrame(tick); }; requestAnimationFrame(tick); }
}
window.READY = true;
