// silver-reel music: an original newsreel score and a projector sound bed, synthesized in code.
// Nothing is sampled or transcribed. Melodies come from a seeded motif generator over a few stock chord
// progressions; instruments are oscillators, filtered noise and a little physical modelling; the music bus goes
// through an "optical sound" chain (soft saturation, a small room, band-limited to about 90 Hz - 6.8 kHz) and gets a
// touch of film wow and flutter. Everything is seeded, so the same piece always gets the same WAV.
//
// renderScore(duration, opts, extra) -> base64 16-bit stereo 48 kHz WAV, `duration` seconds long.
//   opts (piece.json "music"): {
//     mood: 'march' (default) | 'fanfare' (brass fanfare for a title card, then a lighter march) | 'somber' |
//           'wonder' | 'none' (projector sound only),
//     seed: any string or number (default: made from the duration and the cut times, so every piece gets its own tune),
//     fadeIn: 0.8, fadeOut: 1.8 (seconds),
//     projector: true (default) | false | a dB offset for the projector bed (it sits near -28 dBFS RMS),
//     level: dB offset for the music (default 0: about -15.5 LUFS march, -16.5 fanfare, -17.5 somber, -17 wonder),
//     bpm, key ('C', 'Eb', 'F#', ...): pin the tempo or the key,
//     cutAccents: false (no soft cymbal swells / timpani / bells on cuts), flutter: false (no wow and flutter) }
//   extra (from the runtime): { fps: 24, cuts: [shot start times in seconds], stats: {} (optional, filled with numbers) }
import { RNG, clamp } from './core.js';

const SR = 48000, TAU = Math.PI * 2;
const MOODS = ['march', 'fanfare', 'somber', 'wonder', 'none'];
const TARGET = { march: -15.5, fanfare: -16.5, somber: -17.5, wonder: -17 }; // LUFS of the music on its own
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
const dbToGain = (x) => Math.pow(10, x / 20);
const toDb = (x) => (x > 0 ? 20 * Math.log10(x) : -Infinity);
const mod = (a, n) => ((a % n) + n) % n;

// ---------------------------------------------------------------- harmony
const MAJOR = [0, 2, 4, 5, 7, 9, 11], MINOR = [0, 2, 3, 5, 7, 8, 10], HARM = [0, 2, 3, 5, 7, 8, 11];
const PCS = { C: 0, 'C#': 1, DB: 1, D: 2, 'D#': 3, EB: 3, E: 4, F: 5, 'F#': 6, GB: 6, G: 7, 'G#': 8, AB: 8, A: 9, 'A#': 10, BB: 10, B: 11 };
const keyPc = (k) => (typeof k === 'number' && Number.isFinite(k) ? mod(Math.round(k), 12) : typeof k === 'string' && PCS[k.trim().toUpperCase()] != null ? PCS[k.trim().toUpperCase()] : null);
const NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
// a chord on scale degree r (0 = tonic), optional seventh, chromatic alterations { degree: semitones } and its own scale
const chord = (r, o = {}) => ({ r, sev: !!o.sev, alt: o.alt || null, scale: o.scale || null });
// MIDI pitch of diatonic degree d (0 = tonic, 7 = an octave up) in a key, with the chord's scale/alterations
const degMidi = (key, d, ch) => { const sc = (ch && ch.scale) || key.scale, k = mod(d, 7); return key.tonic + 12 * Math.floor(d / 7) + sc[k] + ((ch && ch.alt && ch.alt[k]) || 0); };
const toneDegs = (ch) => { const t = [ch.r, ch.r + 2, ch.r + 4]; if (ch.sev) t.push(ch.r + 6); return t.map((d) => mod(d, 7)); };
// nearest chord-tone degree to d (ties go up when bias >= 0)
function nearTone(d, ch, bias = 0) {
  const T = toneDegs(ch);
  for (let k = 0; k < 7; k++) { const a = bias >= 0 ? d + k : d - k, b = bias >= 0 ? d - k : d + k; if (T.includes(mod(a, 7))) return a; if (T.includes(mod(b, 7))) return b; }
  return d;
}
const chordPcs = (key, ch) => [ch.r, ch.r + 2, ch.r + 4, ...(ch.sev ? [ch.r + 6] : [])].map((d) => mod(degMidi(key, d, ch), 12));
const nearPc = (pc, m) => { m = Math.round(m); const base = m - mod(m - pc, 12); return m - base <= 6 ? base : base + 12; };
const inRange = (m, lo, hi) => { while (m < lo) m += 12; while (m > hi) m -= 12; return m; };
const bassNote = (pc, prev, lo, hi) => inRange(nearPc(pc, prev ?? (lo + hi) / 2), lo, hi);
const below = (m, pc) => { let x = m - 1; while (mod(x, 12) !== pc) x--; return x; };
// three-note close voicing in [lo, hi], moving as little as possible from the previous one (7ths: 3rd, 7th, root)
function voicing(key, ch, prev, lo, hi) {
  const pcs = chordPcs(key, ch), set = ch.sev ? [pcs[1], pcs[3], pcs[0]] : pcs.slice(0, 3);
  let best = null, bc = Infinity;
  for (let b = lo; b <= hi; b++) {
    const inv = set.indexOf(mod(b, 12)); if (inv < 0) continue;
    const v = [b];
    for (let j = 1; j < 3; j++) { let x = v[j - 1] + 1; while (mod(x, 12) !== set[(inv + j) % 3]) x++; v.push(x); }
    if (v[2] > hi + 2) continue;
    const c = prev ? v.reduce((s, x, j) => s + Math.abs(x - prev[j]), 0) : Math.abs(v[0] + v[2] - lo - hi);
    if (c < bc) { bc = c; best = v; }
  }
  return best || [lo, lo + 4, lo + 7];
}
function timelineAt(tl) { return (t) => { let r = tl[0]; for (const e of tl) { if (e.t <= t + 1e-6) r = e; else break; } return r; }; }

// ---------------------------------------------------------------- melody
// rhythm cells in 16ths (negative = rest); a motif = a cell + the steps (in scale degrees) between its notes
const POOL = [[4, 2, 2], [3, 1, 4], [2, 2, 4], [3, 1, 2, 2], [2, 2, 2, 2], [6, 2], [4, 4], [3, 1, 3, 1], [2, 1, 1, 4], [4, 1, 1, 2]];
const LYRIC = [[8], [6, 2], [4, 4], [4, 2, 2], [2, 2, 4], [6, 1, 1], [3, 1, 4]];
const SLOW = [[8, 8], [12, 4], [4, 4, 8], [16], [6, 2, 8], [8, 4, 4]];
const GENTLE = [[8, 8], [4, 4, 8], [12, 4], [4, 4, 4, 4], [6, 2, 8], [8, 4, 4]];
const TEMPLATES = ['abacabdE', 'aabcaabE', 'abcbabdE', 'abadabcE'];
const STEPS = [-2, -1, -1, 0, 1, 1, 2, 3, -3, 1, -1];
function motif(R, pool, avoid) { let cell = R.pick(pool); if (avoid && cell === avoid) cell = R.pick(pool); const steps = []; for (let i = 1; i < cell.length; i++) steps.push(R.pick(STEPS)); return { cell, steps }; }
// one melody phrase over P.chords (one chord per bar). Notes { bar, pos, len, deg, acc }, pos/len in 16ths.
// Strong beats land on chord tones, the motif's steps fill in between, the line arches up and comes home at the cadence.
function phrase(P) {
  const out = [], n = P.chords.length; let prev = P.prev;
  for (let b = 0; b < n; b++) {
    const ch = P.chords[b], L = P.letters[b] || 'a';
    const arch = P.lo + (P.hi - P.lo) * (0.3 + 0.5 * Math.sin(Math.PI * Math.min(1, (b + 0.5) / (n * 0.9))));
    if (L === 'E') {
      let d;
      if (P.cad === 'full') { const opt = [-7, 0, 7, 14].filter((x) => x >= P.lo && x <= P.hi); d = opt.reduce((a, x) => (Math.abs(x - prev) < Math.abs(a - prev) ? x : a), opt[0] ?? 0); }
      else d = nearTone(prev, ch);
      let pos = 0; for (const len of P.end) { if (len > 0) out.push({ bar: b, pos, len, deg: d, acc: pos === 0 ? 1 : 0.82 }); pos += Math.abs(len); }
      prev = d; continue;
    }
    const m = P.M[L];
    let start = nearTone(Math.round(prev * 0.55 + arch * 0.45), ch), degs = [];
    for (let tries = 0; tries < 5; tries++) {
      degs = [start]; let pos = m.cell[0];
      for (let i = 0; i < m.steps.length; i++) { let d = degs[i] + m.steps[i]; if (pos % P.beat === 0) d = nearTone(d, ch, m.steps[i]); degs.push(d); pos += m.cell[i + 1]; }
      const top = Math.max(...degs), bot = Math.min(...degs);
      if (top > P.hi) start = nearTone(start - 2, ch, -1); else if (bot < P.lo) start = nearTone(start + 2, ch, 1); else break;
    }
    let pos = 0;
    m.cell.forEach((len, i) => { if (len > 0) out.push({ bar: b, pos, len, deg: degs[i], acc: pos === 0 ? 1 : pos % P.beat === 0 ? 0.9 : 0.78 }); pos += Math.abs(len); });
    prev = degs[degs.length - 1];
  }
  return out;
}

// ---------------------------------------------------------------- march + fanfare
// 2/4 street march: intro, strains A and B in the home key, a softer trio in the subdominant, a big last strain,
// tuba oom-pah, horn after-beats, a cornet tune (clarinets an octave up), trombone counter-line, snare, bass drum,
// clash cymbals, rolls into phrase ends, a crash at each strain and a stinger chord to finish.
function composeMarch(R, D, o, mood) {
  const light = mood === 'fanfare', ev = [], J = RNG('march-human', R.f());
  const add = (i, t, d, m, v, x) => ev.push({ i, t: Math.max(0, t), d, m, v: v * (0.96 + J.f() * 0.08), ...x });
  const jt = () => (J.f() - 0.5) * 0.008, kk = (n) => Math.floor(J.f() * n);
  const bpm = o.bpm ?? R.i(112, 120), beat = 60 / bpm, s16 = beat / 4, bar = 2 * beat;
  const tpc = keyPc(o.key) ?? R.pick([10, 0, 3, 5]);
  const HOME = { tonic: 58 + mod(tpc - 58, 12), scale: MAJOR }, SUB = { tonic: 56 + mod(HOME.tonic + 5 - 56, 12), scale: MAJOR };
  const N = Math.max(3, Math.floor((D - clamp(o.fadeOut ?? 1.8, 1.3, 2.2)) / bar)); // the stinger lands on bar N
  const T = (b, pos = 0) => b * bar + pos * s16;
  const I = chord(0), ii = chord(1), IV = chord(3), V = chord(4), V7 = chord(4, { sev: true }), vi = chord(5);
  const II7 = chord(1, { sev: true, alt: { 3: 1 } }), VI7 = chord(5, { sev: true, alt: { 0: 1 } });
  const PAIRS = { // [antecedent (ends on V), consequent (ends on I)], sharing their first four bars
    A: [[[I, I, V7, V7, I, IV, II7, V], [I, I, V7, V7, I, IV, V7, I]], [[I, IV, I, V7, I, vi, II7, V], [I, IV, I, V7, IV, I, V7, I]], [[I, V7, V7, I, I, IV, ii, V], [I, V7, V7, I, IV, I, V7, I]]],
    B: [[[IV, IV, I, I, II7, II7, V, V7], [IV, IV, I, I, ii, V7, I, I]], [[vi, vi, II7, II7, V, V, I, V7], [vi, vi, II7, II7, V7, V7, I, I]], [[I, VI7, ii, ii, V7, V7, I, V], [I, VI7, ii, ii, IV, V7, I, I]]],
    T: [[[I, I, IV, I, ii, V7, I, V], [I, I, IV, I, IV, V7, I, I]], [[I, vi, ii, V7, I, IV, II7, V], [I, vi, ii, V7, IV, V7, I, I]]],
  };
  const mats = {};
  const mat = (s) => {
    if (mats[s]) return mats[s];
    const key = s === 'T' ? SUB : HOME, pair = R.pick(PAIRS[s]), pool = s === 'T' ? LYRIC : POOL;
    const M = {}; let last = null; for (const L of 'abcd') { M[L] = motif(R, pool, last); last = M[L].cell; }
    const base = { M, letters: R.pick(TEMPLATES).split(''), lo: -2, hi: 9, beat: 4, prev: s === 'A' ? 6 : s === 'B' ? 4 : 2 };
    return (mats[s] = { key, pair, mel: { ant: phrase({ ...base, chords: pair[0], cad: 'half', end: [8] }), cons: phrase({ ...base, chords: pair[1], cad: 'full', end: s === 'T' ? [6, -2] : [4, -4] }) } });
  };
  const VARS = {
    A: { dyn: 0.85, drums: 'full', crash: true }, A2: { dyn: 0.8, drums: 'full', reed: true }, B: { dyn: 0.82, drums: 'full', crash: true, counter: true },
    T: { dyn: 0.55, drums: 'trio', lead: 'reed', horns: 'pad' }, T2: { dyn: 0.92, drums: 'full', crash: true, counter: true, reed: true }, A3: { dyn: 1, drums: 'full', crash: true, counter: true, reed: true },
  };
  const variant = (vn) => { const v = { ...VARS[vn] }; if (light) { v.dyn *= 0.8; if (v.drums === 'full') v.drums = 'light'; v.reed = true; } return v; };
  const timeline = [];
  let prevBass = null, prevVoi = null, prevCtr = 57;
  const snare = (b, pos, v) => add('snare', T(b, pos) + jt(), 0, null, v, { k: kk(4) });
  const tubaNote = (b, pos, len, pc, v, art = 0.62) => { const m = bassNote(pc, prevBass ?? 46, 38, 53); prevBass = m; add('tuba', T(b, pos) + jt(), len * s16 * art, m, v); return m; };
  const timpPitch = (key, ch) => bassNote(chordPcs(key, ch)[0], 50, 45, 56);

  // ---- intro
  const intro = Math.min(light ? 4 : 2, N);
  if (!light) {
    timeline.push({ t: 0, key: HOME, ch: V7 });
    add('roll', 0, 8 * s16, null, 0.85, { k: 0, shape: 'cres' });
    if (intro > 1) {
      const voi = voicing(HOME, V7, null, 55, 68); prevVoi = voi;
      add('horns', T(1), 2 * s16 * 0.6, voi, 0.95);
      tubaNote(1, 0, 4, mod(degMidi(HOME, 4), 12), 1);
      add('brass', T(1), 4 * s16 * 0.55, degMidi(HOME, 4), 1);
      add('bd', T(1), 0, null, 0.9, { k: 0 }); add('ching', T(1), 0, null, 0.5, { k: 0 }); snare(1, 0, 0.95);
      let p = prevBass;
      for (const [pos, len, d] of [[4, 2, 4], [6, 1, 5], [7, 1, 6]]) {
        add('brass', T(1, pos), len * s16 * 0.8, degMidi(HOME, d), 0.9); add('reed', T(1, pos), len * s16 * 0.8, degMidi(HOME, d) + 12, 0.5);
        p = pos === 4 ? bassNote(mod(degMidi(HOME, d), 12), p, 38, 50) : (() => { let x = p + 1; while (mod(x, 12) !== mod(degMidi(HOME, d), 12)) x++; return x; })();
        add('tuba', T(1, pos), len * s16 * 0.7, p, 0.85); snare(1, pos, 0.7);
      }
      prevBass = p;
    }
  } else {
    const K = HOME, tri = 4 / 3, voi = voicing(K, I, null, 55, 68); prevVoi = voi;
    timeline.push({ t: 0, key: K, ch: I });
    for (let q = 0; q < 3; q++) add('brass', T(0, q * tri), tri * s16 * 0.7, degMidi(K, 0), 0.85);
    add('brass', T(0, 4), 4 * s16 * 0.92, degMidi(K, 4), 1);
    add('timp', T(0, 4), 0, timpPitch(K, I), 0.7); tubaNote(0, 4, 4, mod(K.tonic, 12), 0.8, 0.9);
    add('horns', T(0, 4), 4 * s16 * 0.9, voi, 0.7, { pad: true });
    if (intro > 1) {
      for (let q = 0; q < 3; q++) add('brass', T(1, q * tri), tri * s16 * 0.7, degMidi(K, 2), 0.9);
      add('brass', T(1, 4), 12 * s16 * 0.95, degMidi(K, 7), 1); add('brass', T(1, 4), 12 * s16 * 0.95, degMidi(K, 4), 0.75);
      add('horns', T(1, 4), 12 * s16 * 0.95, voi, 0.9, { pad: true }); tubaNote(1, 4, 12, mod(K.tonic, 12), 0.9, 0.95);
      add('crash', T(1, 4), 0, null, 0.85, { k: 0 }); add('bd', T(1, 4), 0, null, 0.9, { k: 0 });
    }
    if (intro > 2) add('troll', T(2), 8 * s16, timpPitch(K, I), 0.6, { k: 0 });
    if (intro > 3) {
      add('horns', T(3), 2 * s16 * 0.6, voi, 0.8); tubaNote(3, 0, 2, mod(K.tonic, 12), 0.85); add('bd', T(3), 0, null, 0.7, { k: 1 }); snare(3, 0, 0.8);
      add('roll', T(3, 4), 4 * s16, null, 0.55, { k: 1, shape: 'cres' });
      let p = prevBass; for (const [pos, d] of [[2, 4], [4, 5], [6, 6]]) { const pc = mod(degMidi(K, d), 12); p = pos === 2 ? bassNote(pc, p, 38, 50) : (() => { let x = p + 1; while (mod(x, 12) !== pc) x++; return x; })(); add('tuba', T(3, pos), 2 * s16 * 0.7, p, 0.8); }
      prevBass = p;
    }
  }

  // ---- strains
  const order = light ? ['A', 'T', 'B', 'T2', 'A3'] : ['A', 'B', 'A2', 'T', 'T2', 'A3'];
  const plan = []; let b = intro, si = 0;
  while (b < N) { const vn = order[si++ % order.length]; for (const half of ['ant', 'cons']) { const rem = N - b; if (rem <= 0) break; const len = Math.min(8, rem); plan.push({ vn, s: vn[0], half: len < 8 ? 'cons' : half, b0: b, skip: 8 - len }); b += len; } }
  plan.forEach((P, pi) => {
    const m = mat(P.s), Vr = variant(P.vn), key = m.key, chords = P.half === 'ant' ? m.pair[0] : m.pair[1], mel = m.mel[P.half], nx = plan[pi + 1];
    for (let j = P.skip; j < 8; j++) {
      const gb = P.b0 + j - P.skip; if (gb >= N) break;
      const ch = chords[j], pcs = chordPcs(key, ch), dyn = Vr.dyn * (0.93 + 0.07 * Math.sin((Math.PI * j) / 7)), first = j === P.skip, lastBar = gb === N - 1;
      timeline.push({ t: T(gb), key, ch });
      // tune
      for (const nt of mel) {
        if (nt.bar !== j) continue;
        const art = Vr.lead === 'reed' ? 0.95 : nt.len >= 8 ? 0.93 : nt.len >= 4 ? 0.86 : nt.len === 3 ? 0.8 : 0.7;
        const mm = degMidi(key, nt.deg, ch), tt = T(gb, nt.pos) + jt(), d = nt.len * s16 * art, v = nt.acc * dyn;
        if (Vr.lead === 'reed') add('reed', tt, d, mm + 12, v);
        else { add('brass', tt, d, mm, v); if (Vr.reed) add('reed', tt, d, mm + 12, v * 0.55); }
      }
      // tuba: oom-pah, with a scale run into the next phrase when it stays in the same key
      const nm = j === 7 && nx ? mat(nx.s) : null;
      const runTo = nm && nm.key === key && Vr.drums !== 'trio' ? (nx.half === 'ant' ? nm.pair[0] : nm.pair[1])[nx.skip] : null;
      if (runTo) {
        tubaNote(gb, 0, 2, pcs[0], dyn, 0.7);
        const tgt = bassNote(mod(degMidi(key, runTo.r, runTo), 12), prevBass, 40, 53);
        const x3 = below(tgt, mod(degMidi(key, runTo.r - 1), 12)), x2 = below(x3, mod(degMidi(key, runTo.r - 2), 12)), x1 = below(x2, mod(degMidi(key, runTo.r - 3), 12));
        for (const [pos, mm] of [[2, x1], [4, x2], [6, x3]]) add('tuba', T(gb, pos) + jt(), 2 * s16 * 0.7, mm, dyn * 0.9);
        prevBass = x3;
      } else {
        const r = tubaNote(gb, 0, 4, pcs[0], dyn);
        add('tuba', T(gb, 4) + jt(), 4 * s16 * 0.62, Vr.drums === 'trio' ? r : inRange(nearPc(pcs[2], r - 5), 36, 55), dyn * 0.85);
        prevBass = r;
      }
      // horns: after-beats (pads in the trio)
      const voi = voicing(key, ch, prevVoi, 55, 68); prevVoi = voi;
      if (Vr.horns === 'pad') add('horns', T(gb), bar * 0.97, voi, 0.75 * dyn + 0.1, { pad: true });
      else { add('horns', T(gb, 2) + jt(), 2 * s16 * 0.55, voi, 0.8 * dyn); add('horns', T(gb, 6) + jt(), 2 * s16 * 0.55, voi, 0.74 * dyn); }
      // trombone counter-line on 3rds and 7ths
      if (Vr.counter) {
        const cand = []; for (let x = 50; x <= 64; x++) { const k = pcs.indexOf(mod(x, 12)); if (k >= 0) cand.push({ x, w: k === 1 || k === 3 ? 0 : k === 0 ? 2.5 : 1.5 }); }
        const pick = (ref, not) => cand.filter((c) => c.x !== not).reduce((a, c) => (Math.abs(c.x - ref) + c.w < Math.abs(a.x - ref) + a.w ? c : a)).x;
        const c1 = pick(prevCtr);
        if (j === 7) add('trom', T(gb), 4 * s16 * 0.8, c1, 0.7 * dyn);
        else if (j % 2) { add('trom', T(gb), 4 * s16 * 0.92, c1, 0.68 * dyn); const c2 = pick(c1 + (c1 > 57 ? -2 : 2), c1); add('trom', T(gb, 4), 4 * s16 * 0.92, c2, 0.62 * dyn); }
        else add('trom', T(gb), 8 * s16 * 0.95, c1, 0.68 * dyn);
        prevCtr = c1;
      }
      // drums
      const dv = 0.72 + 0.28 * Vr.dyn;
      let crash = 0;
      if (first && pi === 0) crash = 0.85;
      else if (first && P.skip === 0 && Vr.crash) crash = P.half === 'ant' ? 0.85 : Vr.drums === 'full' ? 0.45 : 0;
      if (crash) add('crash', T(gb), 0, null, crash, { k: kk(3) });
      if (Vr.drums === 'full') {
        if (j === 7 || lastBar) { snare(gb, 0, 0.95 * dv); add('roll', T(gb, 2), 6 * s16, null, 0.85 * dv, { k: kk(3), shape: 'cres' }); }
        else if (j === 3) { for (const p of [0, 2, 3]) snare(gb, p, (p === 0 ? 0.95 : 0.6) * dv); add('roll', T(gb, 4), 4 * s16, null, 0.55 * dv, { k: kk(3), shape: 'cres' }); }
        else for (const p of j % 2 ? [0, 2, 4, 5, 6, 7] : [0, 2, 3, 4, 6]) snare(gb, p, (p % 4 === 0 ? 0.95 : p % 2 ? 0.5 : 0.66) * dv);
        add('bd', T(gb), 0, null, 0.9 * dv, { k: kk(2) }); add('bd', T(gb, 4), 0, null, 0.7 * dv, { k: kk(2) });
        if (!crash) add('ching', T(gb), 0, null, 0.55 * dv, { k: kk(3) });
        add('ching', T(gb, 4), 0, null, 0.45 * dv, { k: kk(3) });
      } else if (Vr.drums === 'light') {
        snare(gb, 2, 0.45); snare(gb, 6, 0.4); add('bd', T(gb), 0, null, 0.65, { k: kk(2) });
        if (j === 7 || lastBar) add('roll', T(gb, 4), 4 * s16, null, 0.5, { k: kk(3), shape: 'cres' });
      } else {
        snare(gb, 2, 0.28); snare(gb, 6, 0.25); add('bd', T(gb), 0, null, 0.45, { k: kk(2) });
        if ((j === 7 && P.half === 'cons' && nx && nx.s !== 'T') || lastBar) add('roll', T(gb), 8 * s16, null, 0.9, { k: 2, shape: 'cres' });
      }
    }
  });

  // ---- stinger
  const lastP = plan[plan.length - 1], K = lastP ? mat(lastP.s).key : HOME, Tf = T(N);
  timeline.push({ t: Tf, key: K, ch: I });
  add('horns', Tf, 0.42, voicing(K, I, prevVoi, 55, 68), 1);
  add('brass', Tf, 0.5, degMidi(K, 7), 1); add('brass', Tf, 0.5, degMidi(K, 4), 0.8); add('reed', Tf, 0.5, degMidi(K, 7) + 12, 0.7);
  add('tuba', Tf, 0.5, bassNote(mod(K.tonic, 12), prevBass, 38, 53), 1); add('trom', Tf, 0.5, bassNote(mod(degMidi(K, 2), 12), 57, 50, 64), 0.85);
  add('bd', Tf, 0, null, 1, { k: 0 }); add('crash', Tf, 0, null, 0.95, { k: 0 }); add('snare', Tf, 0, null, 1, { k: 0 });
  return { events: ev, end: Tf, timeline, bpm, keyName: NAMES[mod(HOME.tonic, 12)] + ' major', bars: N + 1, wet: 0.2, room: 1.5, drive: 1.4 };
}

// ---------------------------------------------------------------- somber + wonder (4/4, strings)
// groups of four bars; the last group is the tail of a phrase that ends on V, so the final chord resolves it
function barGroups(R, N, PH, first, endV) {
  const groups = []; let b = 0;
  while (b < N) { const rem = N - b; const p = rem <= 4 ? R.pick(endV).slice(4 - rem) : b === 0 ? first : R.pick(PH); groups.push({ b0: b, chords: p }); b += p.length; }
  return groups;
}
function composeSomber(R, D, o) {
  const ev = [], J = RNG('somber-human', R.f());
  const add = (i, t, d, m, v, x) => ev.push({ i, t: Math.max(0, t), d, m, v: v * (0.96 + J.f() * 0.08), ...x });
  const bpm = o.bpm ?? R.i(58, 66), beat = 60 / bpm, s16 = beat / 4, bar = 4 * beat;
  const tpc = keyPc(o.key) ?? R.pick([9, 0, 2, 4]), key = { tonic: 55 + mod(tpc - 55, 12), scale: MINOR };
  const i = chord(0), iv = chord(3), V = chord(4, { scale: HARM }), V7 = chord(4, { sev: true, scale: HARM }), VI = chord(5), III = chord(2), VII = chord(6);
  const PH = [[i, iv, V7, i], [VI, III, iv, V], [i, VII, VI, V], [iv, i, V7, i]], OPEN = [i, VI, iv, V];
  const N = Math.max(2, Math.floor((D - clamp(o.fadeOut ?? 1.8, 1.3, 2.2) - 0.6) / bar));
  const T = (b, pos = 0) => b * bar + pos * s16;
  const groups = barGroups(R, N, PH, OPEN, [OPEN, PH[1], PH[2]]);
  const M = { a: motif(R, SLOW), b: motif(R, SLOW), c: motif(R, SLOW) };
  const melStart = N >= 7 ? 4 : N >= 3 ? 1 : 99, timeline = [];
  const timp = (ch) => bassNote(chordPcs(key, ch)[0], 50, 45, 56);
  let prevVoi = null, prevCello = 48, melPrev = 4;
  groups.forEach((g, gi) => {
    const n = g.chords.length, letters = (n === 4 ? R.pick(['abaE', 'abcE', 'aabE']) : 'abcE'.slice(4 - n)).split('');
    const cad = g.chords[n - 1].r === 0 ? 'full' : 'half';
    const mel = g.b0 + n - 1 >= melStart ? phrase({ chords: g.chords, letters, M, cad, end: [16], lo: -2, hi: 8, beat: 8, prev: melPrev }) : [];
    if (mel.length) melPrev = mel[mel.length - 1].deg;
    g.chords.forEach((ch, j) => {
      const gb = g.b0 + j, t = T(gb), sw = 0.62 + 0.25 * Math.sin((Math.PI * (j + 0.5)) / 4);
      timeline.push({ t, key, ch });
      const voi = voicing(key, ch, prevVoi, 55, 70); prevVoi = voi;
      const cello = bassNote(chordPcs(key, ch)[0], prevCello, 40, 52); prevCello = cello;
      add('strings', t, bar + 0.1, [cello, ...voi], sw, { atk: 0.75, rel: 1.4 });
      if (gb >= melStart) for (const nt of mel) if (nt.bar === j) add('horn', T(gb, nt.pos), nt.len * s16 * 0.96, degMidi(key, nt.deg, ch), 0.75 * nt.acc);
      if (j === n - 1) { // timpani roll into the next phrase (or the last chord)
        const nextCh = groups[gi + 1] ? groups[gi + 1].chords[0] : i;
        add('troll', T(gb, 8), 8 * s16, timp(chord(4)), 0.5, { k: gi % 3 });
        add('timp', T(gb + 1), 0, timp(nextCh), groups[gi + 1] ? 0.45 : 0.8);
      }
    });
  });
  const Tf = T(N), hold = clamp(D - Tf, 1.5, 4.4);
  timeline.push({ t: Tf, key, ch: i });
  add('strings', Tf, hold, [bassNote(mod(key.tonic, 12), prevCello, 40, 52), ...voicing(key, i, prevVoi, 55, 70)], 0.85, { atk: 0.35, rel: 1.6 });
  if (melStart < 99) add('horn', Tf, hold * 0.9, degMidi(key, [0, 7].reduce((a, x) => (Math.abs(x - melPrev) < Math.abs(a - melPrev) ? x : a))), 0.8);
  return { events: ev, end: Tf, timeline, bpm, keyName: NAMES[mod(key.tonic, 12)] + ' minor', bars: N + 1, wet: 0.3, room: 2.2, drive: 1.7, stringLp: 1900 };
}
const GLOCK_PATS = [[0, 1, 2, 3, 2, 1, 2, 3], [0, 2, 1, 3, 2, 4, 3, 1], [0, 1, 2, 3, 4, 3, 2, 1], [2, 1, 0, 1, 2, 3, 4, 3]];
function composeWonder(R, D, o) {
  const ev = [], J = RNG('wonder-human', R.f());
  const add = (i, t, d, m, v, x) => ev.push({ i, t: Math.max(0, t), d, m, v: v * (0.96 + J.f() * 0.08), ...x });
  const bpm = o.bpm ?? R.i(76, 86), beat = 60 / bpm, s16 = beat / 4, bar = 4 * beat;
  const tpc = keyPc(o.key) ?? R.pick([0, 2, 5, 7]), key = { tonic: 57 + mod(tpc - 57, 12), scale: MAJOR };
  const I = chord(0), ii = chord(1), iii = chord(2), IV = chord(3), V = chord(4), V7 = chord(4, { sev: true }), vi = chord(5);
  const OPEN = [I, vi, IV, V], PH = [[I, iii, IV, I], [IV, V, iii, vi], [ii, V7, I, I], [I, V, vi, IV], [IV, I, ii, V]];
  const N = Math.max(2, Math.floor((D - clamp(o.fadeOut ?? 1.8, 1.3, 2.2) - 0.4) / bar));
  const T = (b, pos = 0) => b * bar + pos * s16;
  const groups = barGroups(R, N, PH, OPEN, [OPEN, PH[4]]);
  const M = { a: motif(R, GENTLE), b: motif(R, GENTLE), c: motif(R, GENTLE) }, pat = R.pick(GLOCK_PATS);
  const melStart = N >= 6 ? 2 : N >= 3 ? 1 : 99, timeline = [];
  let prevVoi = null, prevCello = 48, prevHarp = 52, melPrev = 4;
  const glockTones = (ch) => { const pcs = chordPcs(key, ch), out = []; for (let x = 74; x <= 93; x++) if (pcs.includes(mod(x, 12))) out.push(x); return out; };
  groups.forEach((g) => {
    const n = g.chords.length, letters = (n === 4 ? R.pick(['abaE', 'abcE', 'aabE']) : 'abcE'.slice(4 - n)).split('');
    const cad = g.chords[n - 1].r === 0 ? 'full' : 'half';
    const mel = g.b0 + n - 1 >= melStart ? phrase({ chords: g.chords, letters, M, cad, end: [12, -4], lo: 2, hi: 11, beat: 8, prev: melPrev }) : [];
    if (mel.length) melPrev = mel[mel.length - 1].deg;
    g.chords.forEach((ch, j) => {
      const gb = g.b0 + j, t = T(gb), sw = 0.55 + 0.2 * Math.sin((Math.PI * (j + 0.5)) / 4), pcs = chordPcs(key, ch);
      timeline.push({ t, key, ch });
      const voi = voicing(key, ch, prevVoi, 57, 72); prevVoi = voi;
      const cello = bassNote(pcs[0], prevCello, 43, 55); prevCello = cello;
      add('strings', t, bar + 0.1, [cello, ...voi], sw, { atk: 0.5, rel: 1.1 });
      const gt = glockTones(ch);
      for (let q = 0; q < 8; q++) { if (gb === 0 && q % 2) continue; const m = gt[Math.min(gt.length - 1, pat[q])]; add('glock', T(gb, q * 2) + (J.f() - 0.5) * 0.006, 0, m, q % 4 === 0 ? 0.62 : 0.48); }
      const root = bassNote(pcs[0], prevHarp, 48, 60); prevHarp = root;
      add('harp', T(gb), 0, root, 0.7); add('harp', T(gb, 8), 0, inRange(nearPc(pcs[2], root + 7), 48, 64), 0.55);
      if (j === 0) [root + 12, ...voi].forEach((m, q) => add('harp', T(gb) + 0.04 * (q + 1), 0, m, 0.45));
      if (gb >= melStart) for (const nt of mel) if (nt.bar === j) add('flute', T(gb, nt.pos), nt.len * s16 * 0.95, degMidi(key, nt.deg, ch), 0.75 * nt.acc);
    });
  });
  const Tf = T(N), hold = clamp(D - Tf, 1.5, 4.4), voi = voicing(key, I, prevVoi, 57, 72);
  timeline.push({ t: Tf, key, ch: I });
  add('swell', Math.max(0, Tf - 1.1), 1.1, null, 0.45, { k: 1 });
  add('strings', Tf, hold, [bassNote(mod(key.tonic, 12), prevCello, 43, 55), ...voi], 0.75, { atk: 0.3, rel: 1.4 });
  [bassNote(mod(key.tonic, 12), prevHarp, 48, 60), ...voi, voi[2] + 12].forEach((m, q) => add('harp', Tf + 0.045 * q, 0, m, 0.6));
  add('glock', Tf, 0, inRange(key.tonic + 24, 79, 91), 0.75); add('glock', Tf + 0.012, 0, inRange(key.tonic + 31, 79, 93), 0.5);
  if (melStart < 99) add('flute', Tf, hold * 0.85, degMidi(key, [7, 14].reduce((a, x) => (Math.abs(x - melPrev) < Math.abs(a - melPrev) ? x : a))), 0.7);
  return { events: ev, end: Tf, timeline, bpm, keyName: NAMES[mod(key.tonic, 12)] + ' major', bars: N + 1, wet: 0.34, room: 2.2, drive: 1.7, stringLp: 2700 };
}
const COMPOSE = { march: composeMarch, fanfare: composeMarch, somber: composeSomber, wonder: composeWonder };

// soft accents on picture cuts: at most one every 4 s, about two thirds of the eligible cuts
function cutAccents(song, cuts, mood, R, D) {
  const crashes = song.events.filter((e) => e.i === 'crash').map((e) => e.t);
  let last = -Infinity;
  for (const c of cuts) {
    if (c < 1.2 || c > D - 2.5 || c - last < 4 || Math.abs(c - song.end) < 1.2 || crashes.some((x) => Math.abs(x - c) < 0.9)) continue;
    if (R.f() > 0.65) continue;
    last = c;
    const at = song.chordAt(c);
    if (mood === 'march' || mood === 'fanfare') song.events.push({ i: 'swell', t: Math.max(0, c - 0.7), d: 0.7, m: null, v: 0.5, k: 0 });
    else if (mood === 'somber') song.events.push({ i: 'timp', t: c, d: 0, m: bassNote(chordPcs(at.key, at.ch)[0], 50, 45, 56), v: 0.4 });
    else song.events.push({ i: 'glock', t: c, d: 0, m: bassNote(R.pick(chordPcs(at.key, at.ch)), 84, 79, 91), v: 0.55 });
  }
}

// ---------------------------------------------------------------- DSP helpers (plain JS, seeded)
function biq(type, f, Q) { // RBJ cookbook, linear Q; bp = constant 0 dB peak gain
  const w = (TAU * f) / SR, c = Math.cos(w), s = Math.sin(w), al = s / (2 * Q), a0 = 1 + al;
  let b0, b1, b2;
  if (type === 'lp') { b0 = (1 - c) / 2; b1 = 1 - c; b2 = (1 - c) / 2; } else if (type === 'hp') { b0 = (1 + c) / 2; b1 = -(1 + c); b2 = (1 + c) / 2; } else { b0 = al; b1 = 0; b2 = -al; }
  return { b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: (-2 * c) / a0, a2: (1 - al) / a0 };
}
function filt(x, k) {
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) { const x0 = x[i]; let y0 = k.b0 * x0 + k.b1 * x1 + k.b2 * x2 - k.a1 * y1 - k.a2 * y2; if (y0 < 1e-25 && y0 > -1e-25) y0 = 0; x2 = x1; x1 = x0; y2 = y1; y1 = y0; x[i] = y0; }
  return x;
}
function noise(n, ...seed) { const N = RNG('nz', ...seed), a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = N.f() * 2 - 1; return a; }
function normPeak(a, p = 1) { let m = 0; for (let i = 0; i < a.length; i++) { const v = Math.abs(a[i]); if (v > m) m = v; } if (m > 0) { const g = p / m; for (let i = 0; i < a.length; i++) a[i] *= g; } return a; }
const RAW = new Map();
const memo = (k, f) => { if (!RAW.has(k)) { if (RAW.size > 300) RAW.clear(); RAW.set(k, f()); } return RAW.get(k); };

// ---------------------------------------------------------------- one-shot instruments (JS synthesis)
function snareArr(k) {
  return memo(`snare|${k}`, () => {
    const n = Math.round(0.34 * SR), out = new Float32Array(n), R = RNG('snare', k);
    const nz = noise(n, 'sn', k), bp = filt(nz.slice(), biq('bp', 2300 + R.r(-200, 200), 0.7)), hi = filt(nz.slice(), biq('hp', 5200, 0.7));
    let ph = 0; const f0 = 182 + R.r(-8, 8);
    for (let i = 0; i < n; i++) { const t = i / SR; ph += (TAU * f0 * (1 + 0.55 * Math.exp(-t / 0.012))) / SR; out[i] = Math.min(1, t / 0.0006) * (0.5 * Math.sin(ph) * Math.exp(-t / 0.05) + 2.0 * bp[i] * Math.exp(-t / 0.06) + 0.6 * hi[i] * Math.exp(-t / 0.13)); }
    return normPeak(out);
  });
}
function rollArr(dur, k, shape) {
  return memo(`roll|${dur.toFixed(3)}|${k}|${shape}`, () => {
    const n = Math.round((dur + 0.15) * SR), env = new Float32Array(n), R = RNG('roll', k, dur.toFixed(3));
    const rate = 30 + R.r(-2, 2); let t = 0, j = 0;
    while (t < dur) {
      const i0 = Math.round(t * SR), u = t / dur, a = (shape === 'flat' ? 0.8 : shape === 'swell' ? Math.sin(Math.PI * u) : 0.2 + 0.8 * u * u) * (j % 2 ? 0.86 : 1) * R.r(0.85, 1.05);
      for (let i = i0; i < Math.min(n, i0 + Math.round(0.06 * SR)); i++) env[i] += a * Math.exp(-(i - i0) / (0.016 * SR));
      t += (1 / rate) * R.r(0.9, 1.1); j++;
    }
    const nz = noise(n, 'rl', k), bp = filt(nz.slice(), biq('bp', 2500, 0.8)), hi = filt(nz.slice(), biq('hp', 4800, 0.7)), out = new Float32Array(n);
    for (let i = 0; i < n; i++) out[i] = env[i] * (2.0 * bp[i] + 0.5 * hi[i]);
    return normPeak(out);
  });
}
function bdArr(k) {
  return memo(`bd|${k}`, () => {
    const n = Math.round(0.8 * SR), out = new Float32Array(n), R = RNG('bd', k), nz = filt(noise(n, 'bd', k), biq('lp', 1100, 0.7));
    let p1 = 0, p2 = 0; const f0 = 74 + R.r(-4, 4);
    for (let i = 0; i < n; i++) { const t = i / SR, f = f0 * (1 + 0.8 * Math.exp(-t / 0.035)); p1 += (TAU * f) / SR; p2 += (TAU * f * 1.5) / SR; out[i] = Math.min(1, t / 0.002) * (Math.sin(p1) * Math.exp(-t / 0.3) + 0.35 * Math.sin(p2) * Math.exp(-t / 0.12) + 1.5 * nz[i] * Math.exp(-t / 0.008)); }
    return normPeak(out);
  });
}
function cymArr(kind, k, dur) { // crash, ching (clash cymbals, choked) or swell (rolled cymbal crescendo of `dur` s)
  return memo(`cym|${kind}|${k}|${(dur || 0).toFixed(3)}`, () => {
    const R = RNG('cym', kind, k), len = kind === 'crash' ? 3.4 : kind === 'ching' ? 0.6 : dur + 1.4, n = Math.round(len * SR);
    const nz = noise(n, 'cy', kind, k); filt(nz, biq('hp', 2800, 0.54)); filt(nz, biq('hp', 2800, 1.31));
    const parts = []; for (let j = 0; j < 14; j++) parts.push([TAU * R.r(2600, 9000), R.r(0, TAU), R.r(0.4, 1)]);
    const out = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const t = i / SR; let env, envP;
      if (kind === 'crash') { env = 1.6 * Math.exp(-t / 0.06) + Math.exp(-t / 1.0); envP = Math.exp(-t / 1.4); }
      else if (kind === 'ching') { env = 1.2 * Math.exp(-t / 0.03) + Math.exp(-t / 0.13); envP = Math.exp(-t / 0.18); }
      else { env = t < dur ? Math.pow(t / dur, 2.4) : Math.exp(-(t - dur) / 0.35); envP = env; }
      let m = 0; for (const [w, ph, a] of parts) m += a * Math.sin(w * t + ph);
      out[i] = (kind === 'swell' ? 1 : Math.min(1, t / 0.0015)) * (nz[i] * env + 0.07 * m * envP);
    }
    return normPeak(out);
  });
}
function timpArr(m) {
  return memo(`timp|${m}`, () => {
    const f = mtof(m), n = Math.round(2.4 * SR), out = new Float32Array(n), nz = filt(noise(n, 'tp', m), biq('lp', 900, 0.7));
    const P = [[1, 1, 1.0], [1.5, 0.55, 0.6], [1.99, 0.4, 0.45], [2.44, 0.22, 0.32], [2.94, 0.14, 0.25]];
    for (let i = 0; i < n; i++) { const t = i / SR, gl = 1 + 0.025 * Math.exp(-t / 0.06); let s = 0; for (const [r, a, tau] of P) s += a * Math.sin(TAU * f * r * gl * t) * Math.exp(-t / tau); out[i] = Math.min(1, t / 0.003) * (s + 1.2 * nz[i] * Math.exp(-t / 0.015)); }
    return normPeak(out);
  });
}
function trollArr(m, dur, k) {
  return memo(`troll|${m}|${dur.toFixed(3)}|${k}`, () => {
    const hit = timpArr(m), n = Math.round((dur + 1.6) * SR), out = new Float32Array(n), R = RNG('troll', k, m);
    let t = 0;
    while (t < dur) { const a = (0.15 + 0.85 * Math.pow(t / dur, 1.6)) * 0.35 * R.r(0.85, 1.1), i0 = Math.round(t * SR), L = Math.min(hit.length, n - i0); for (let i = 0; i < L; i++) out[i0 + i] += a * hit[i]; t += 0.058 * R.r(0.85, 1.15); }
    for (let i = n - 4800; i < n; i++) if (i >= 0) out[i] *= (n - i) / 4800;
    return normPeak(out);
  });
}
function glockArr(m) {
  return memo(`glock|${m}`, () => {
    const f = mtof(m), n = Math.round(1.8 * SR), out = new Float32Array(n), P = [[1, 1, 1.2], [2.76, 0.3, 0.32], [5.4, 0.1, 0.12]];
    for (let i = 0; i < n; i++) { const t = i / SR; let s = 0; for (const [r, a, tau] of P) s += a * Math.sin(TAU * f * r * t) * Math.exp(-t / tau); out[i] = Math.min(1, t / 0.0008) * s * (i > n - 2400 ? (n - i) / 2400 : 1); }
    return normPeak(out);
  });
}
function harpArr(m) { // Karplus-Strong plucked string with an allpass for exact tuning
  return memo(`harp|${m}`, () => {
    const f = mtof(m), n = Math.round(2.6 * SR), out = new Float32Array(n);
    const total = SR / f - 0.5; let L = Math.floor(total), fr = total - L; if (fr < 0.1) { L -= 1; fr += 1; }
    const C = (1 - fr) / (1 + fr), line = filt(noise(L, 'harp', m), biq('lp', Math.min(6000, f * 6), 0.7));
    let idx = 0, prev = 0, ax = 0, ay = 0;
    for (let i = 0; i < n; i++) { const x = line[idx]; out[i] = x; const avg = 0.5 * (x + prev) * 0.9965; prev = x; const y = C * avg + ax - C * ay; ax = avg; ay = y; line[idx] = y; idx = idx + 1 === L ? 0 : idx + 1; }
    for (let i = 0; i < n; i++) out[i] *= Math.min(1, i / (0.002 * SR)) * (i > n - 2400 ? (n - i) / 2400 : 1);
    return normPeak(out);
  });
}
const LEVEL = { snare: 0.3, roll: 0.22, bd: 0.25, ching: 0.26, crash: 0.5, swell: 0.3, timp: 0.45, troll: 0.4, glock: 0.1, harp: 0.17 };
const SAMPLED = new Set(Object.keys(LEVEL));
function sampleArr(e) {
  let a = null;
  switch (e.i) {
    case 'snare': a = snareArr(e.k | 0); break;
    case 'roll': a = rollArr(e.d, e.k | 0, e.shape || 'cres'); break;
    case 'bd': a = bdArr(e.k | 0); break;
    case 'crash': case 'ching': a = cymArr(e.i, e.k | 0, 0); break;
    case 'swell': a = cymArr('swell', e.k | 0, e.d); break;
    case 'timp': a = timpArr(e.m); break;
    case 'troll': a = trollArr(e.m, e.d, e.k | 0); break;
    case 'glock': a = glockArr(e.m); break;
    case 'harp': a = harpArr(e.m); break;
  }
  return a;
}

// ---------------------------------------------------------------- pitched instruments (Web Audio)
const BRASS = { gain: 0.125, bright: 5.2, floor: 1.3, q: 1, atk: 0.028, sus: 0.8, rel: 0.07, swell: 0.07, dets: [-6, 5], scoop: 24, vib: 9, rate: 5.4 };
const TROM = { gain: 0.08, bright: 3.4, floor: 1.2, q: 0.8, atk: 0.04, sus: 0.85, rel: 0.09, swell: 0.09, dets: [-4, 4], scoop: 14, vib: 5, rate: 5.0 };
const FHORN = { gain: 0.1, bright: 2.6, floor: 1.15, q: 0, atk: 0.09, sus: 0.9, rel: 0.28, swell: 0.18, dets: [-4, 3], scoop: 10, vib: 6, rate: 4.9 };
function vibrato(ctx, params, t, end, rate, cents, from) {
  const l = ctx.createOscillator(), g = ctx.createGain(); l.frequency.value = rate;
  g.gain.setValueAtTime(0, t); g.gain.setValueAtTime(0, t + from); g.gain.linearRampToValueAtTime(cents, t + from + 0.3);
  l.connect(g); for (const p of params) g.connect(p); l.start(t); l.stop(end);
}
// brass: two detuned saws through a lowpass that opens on the attack (the "swell"), a small pitch scoop, late vibrato
function brass(ctx, dest, t, d, m, v, P) {
  d = Math.max(d, P.atk + 0.02);
  const f = mtof(m), peak = P.gain * v, end = t + d + P.rel * 4 + 0.03;
  const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + P.atk); g.gain.setTargetAtTime(peak * P.sus, t + P.atk, 0.12); g.gain.setTargetAtTime(0, t + d, P.rel / 2.5);
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = P.q;
  const lo = Math.min(8000, f * P.floor + 220), hi = Math.min(9000, Math.max(lo * 1.05, f * P.bright * (0.6 + 0.4 * v)));
  lp.frequency.setValueAtTime(lo, t); lp.frequency.exponentialRampToValueAtTime(hi, t + P.swell); lp.frequency.setTargetAtTime(Math.max(lo, hi * 0.7), t + P.swell, 0.2); lp.frequency.setTargetAtTime(lo, t + d, P.rel / 2);
  lp.connect(g); g.connect(dest);
  const oscs = P.dets.map((det) => { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.setValueAtTime(det - P.scoop, t); o.detune.linearRampToValueAtTime(det, t + 0.06); o.connect(lp); o.start(t); o.stop(end); return o; });
  if (d > 0.45 && P.vib) vibrato(ctx, oscs.map((o) => o.detune), t, end, P.rate, P.vib, 0.25);
}
function tuba(ctx, dest, t, d, m, v) {
  const f = mtof(m), peak = 0.085 * v, dd = Math.max(d, 0.04), end = t + dd + 0.25;
  const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + 0.018); g.gain.setTargetAtTime(peak * 0.72, t + 0.018, 0.12); g.gain.setTargetAtTime(0, t + dd, 0.025);
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 2;
  lp.frequency.setValueAtTime(200, t); lp.frequency.exponentialRampToValueAtTime(420 + 700 * v, t + 0.03); lp.frequency.setTargetAtTime(320 + 220 * v, t + 0.03, 0.1);
  lp.connect(g); g.connect(dest);
  for (const [type, det] of [['sawtooth', -3], ['triangle', 3]]) { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.detune.value = det; o.connect(lp); o.start(t); o.stop(end); }
}
// Every summing point in these graphs has at most two live inputs: Chromium sums a node's inputs in an
// address-dependent order, and with three or more the float rounding (and so the WAV bytes) would change run to run.
const sum3 = (ctx, a, b, c, g) => { const m = ctx.createGain(); a.connect(m); b.connect(m); m.connect(g); c.connect(g); };
// horn section chord: short after-beat stab, or a soft pad
function stab(ctx, dest, t, d, ms, v, pad) {
  const atk = pad ? 0.1 : 0.012, rel = pad ? 0.22 : 0.05, peak = (pad ? 0.05 : 0.07) * v, dd = Math.max(d, atk + 0.02), end = t + dd + rel * 4 + 0.02;
  const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + atk); g.gain.setTargetAtTime(peak * (pad ? 0.85 : 0.62), t + atk, pad ? 0.3 : 0.05); g.gain.setTargetAtTime(0, t + dd, rel / 3); g.connect(dest);
  const os = ms.slice(0, 3).map((m, j) => { const o = ctx.createOscillator(); o.type = j === 1 ? 'sawtooth' : 'square'; o.frequency.value = mtof(m); o.detune.value = (j - 1) * 4; o.start(t); o.stop(end); return o; });
  if (os.length === 3) sum3(ctx, os[0], os[1], os[2], g); else os.forEach((o) => o.connect(g));
}
function reed(ctx, dest, t, d, m, v) {
  const f = mtof(m), peak = 0.045 * v, dd = Math.max(d, 0.05), end = t + dd + 0.3;
  const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + 0.025); g.gain.setTargetAtTime(peak * 0.85, t + 0.025, 0.15); g.gain.setTargetAtTime(0, t + dd, 0.03); g.connect(dest);
  const os = [['square', -4], ['triangle', 4]].map(([type, det]) => { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.detune.value = det; o.connect(g); o.start(t); o.stop(end); return o; });
  if (dd > 0.4) vibrato(ctx, os.map((o) => o.detune), t, end, 5.8, 7, 0.2);
}
function flute(ctx, dest, t, d, m, v) {
  const f = mtof(m), peak = 0.06 * v, dd = Math.max(d, 0.1), end = t + dd + 0.5;
  const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + 0.08); g.gain.setTargetAtTime(peak * 0.85, t + 0.08, 0.2); g.gain.setTargetAtTime(0, t + dd, 0.06); g.connect(dest);
  const o1 = ctx.createOscillator(); o1.type = 'triangle'; o1.frequency.value = f;
  const o2 = ctx.createOscillator(); o2.type = 'sine'; o2.frequency.value = f * 2; const g2 = ctx.createGain(); g2.gain.value = 0.18;
  o1.connect(g); o2.connect(g2); g2.connect(g); o1.start(t); o2.start(t); o1.stop(end); o2.stop(end);
  if (dd > 0.4) vibrato(ctx, [o1.detune, o2.detune], t, end, 5.1, 8, 0.3);
}
// string section note: three detuned saws, slow bow attack, long release, gentle vibrato (chords are split into notes)
function strings(ctx, dest, t, d, m, v, e) {
  const atk = e.atk ?? 0.6, rel = e.rel ?? 1.2, peak = 0.026 * v, dd = Math.max(d, atk + 0.05), end = t + dd + rel * 2.5;
  const f = mtof(m), g = ctx.createGain();
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak * (m < 55 ? 1.25 : 1), t + atk); g.gain.setTargetAtTime(0, t + dd, rel / 3); g.connect(dest);
  const os = [-9, -1, 8].map((det) => { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = det; o.start(t); o.stop(end); return o; });
  sum3(ctx, os[0], os[1], os[2], g);
  vibrato(ctx, os.map((o) => o.detune), t, end, 4.8 + mod(m, 5) * 0.12, 6, 0.3);
}
// how long an event keeps its nodes busy (stop time + a margin), for packing events into lanes
function busyFor(e) {
  switch (e.i) {
    case 'brass': return Math.max(e.d, BRASS.atk + 0.02) + BRASS.rel * 4 + 0.08;
    case 'trom': return Math.max(e.d, TROM.atk + 0.02) + TROM.rel * 4 + 0.08;
    case 'horn': return Math.max(e.d, FHORN.atk + 0.02) + FHORN.rel * 4 + 0.08;
    case 'tuba': return Math.max(e.d, 0.04) + 0.3;
    case 'horns': return Math.max(e.d, (e.pad ? 0.1 : 0.012) + 0.02) + (e.pad ? 0.22 : 0.05) * 4 + 0.07;
    case 'reed': return Math.max(e.d, 0.05) + 0.35;
    case 'flute': return Math.max(e.d, 0.1) + 0.55;
    case 'strings': return Math.max(e.d, (e.atk ?? 0.6) + 0.05) + (e.rel ?? 1.2) * 2.5 + 0.05;
  }
  return e.d + 1;
}
const GROUP = { brass: 'brass', trom: 'brass', horn: 'brass', tuba: 'low', horns: 'horns', reed: 'reed', flute: 'reed', strings: 'strings' };
// pack events into lanes (one instrument group each) so that no more than two events sound at once in a lane
function packLanes(events) {
  const lanes = [];
  for (const e of events) {
    const grp = GROUP[e.i];
    let lane = null;
    for (const l of lanes) { if (l.group !== grp) continue; l.ends = l.ends.filter((x) => x > e.t); if (l.ends.length < 2) { lane = l; break; } }
    if (!lane) { lane = { group: grp, ends: [], evs: [] }; lanes.push(lane); }
    lane.ends.push(e.t + busyFor(e)); lane.evs.push(e);
  }
  return lanes;
}

// ---------------------------------------------------------------- the optical sound bus
let CURVE = null;
const shaperCurve = () => { if (CURVE) return CURVE; const n = 4097, c = new Float32Array(n), k = 1.6; for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; c[i] = Math.tanh(k * x) / k; } return (CURVE = c); };
const IRS = new Map();
function irBuffer(sec) { // a small seeded room: early reflections + a decaying noise tail that darkens as it fades
  const key = sec.toFixed(2); if (IRS.has(key)) return IRS.get(key);
  const len = Math.round(sec * SR), buf = new AudioBuffer({ numberOfChannels: 2, length: len, sampleRate: SR });
  for (let c = 0; c < 2; c++) {
    const N = RNG('ir', key, c), d = new Float32Array(len), pre = Math.round(0.011 * SR); let lp = 0;
    for (let i = pre; i < len; i++) { const u = (i - pre) / (len - pre); lp += ((N.f() * 2 - 1) * Math.exp(-u * 6.2) - lp) * (0.85 - 0.68 * u); d[i] = lp; }
    for (let r = 0; r < 7; r++) { const at = pre + Math.round(N.r(0.002, 0.045) * SR); d[at] += (N.f() < 0.5 ? -1 : 1) * (0.55 - r * 0.06); }
    buf.copyToChannel(d, c);
  }
  IRS.set(key, buf); return buf;
}
const bq = (ctx, type, freq, qDb) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = freq; b.Q.value = qDb; return b; }; // Web Audio lowpass/highpass Q is in dB
// a lane's group filter (horn section, reeds, strings) in front of the lane's output
function laneDest(ctx, group, song) {
  const f = group === 'horns' ? 1500 : group === 'reed' ? 3400 : group === 'strings' ? song.stringLp ?? 2200 : 0;
  if (!f) return ctx.destination;
  const b = bq(ctx, 'lowpass', f, -3.01); b.connect(ctx.destination); return b;
}
function play(ctx, dest, e, t) {
  switch (e.i) {
    case 'brass': return brass(ctx, dest, t, e.d, e.m, e.v, BRASS);
    case 'trom': return brass(ctx, dest, t, e.d, e.m, e.v, TROM);
    case 'horn': return brass(ctx, dest, t, e.d, e.m, e.v, FHORN);
    case 'tuba': return tuba(ctx, dest, t, e.d, e.m, e.v);
    case 'horns': return stab(ctx, dest, t, e.d, e.m, e.v, e.pad);
    case 'reed': return reed(ctx, dest, t, e.d, e.m, e.v);
    case 'flute': return flute(ctx, dest, t, e.d, e.m, e.v);
    case 'strings': return strings(ctx, dest, t, e.d, e.m, e.v, e);
  }
}
async function renderLane(lane, r0, len, song) {
  const ctx = new OfflineAudioContext(1, len, SR), dest = laneDest(ctx, lane.group, song);
  for (const e of lane.evs) play(ctx, dest, e, e.t - r0);
  return (await ctx.startRendering()).getChannelData(0);
}
// the optical sound bus on the mono dry mix: a small room (stereo), soft saturation, then a 4th-order
// Butterworth band-limit from 90 Hz to 6.8 kHz, like an optical track
async function busPass(dry, song) {
  const ctx = new OfflineAudioContext(2, dry.length, SR), buf = new AudioBuffer({ numberOfChannels: 1, length: dry.length, sampleRate: SR });
  buf.copyToChannel(dry, 0);
  const src = ctx.createBufferSource(); src.buffer = buf;
  const dg = ctx.createGain(), sum = ctx.createGain(); sum.gain.value = song.drive ?? 1.5;
  const conv = ctx.createConvolver(); conv.normalize = true; conv.buffer = irBuffer(song.room ?? 1.6);
  const wet = ctx.createGain(); wet.gain.value = song.wet ?? 0.22;
  src.connect(dg); dg.connect(sum); src.connect(conv); conv.connect(wet); wet.connect(sum);
  const shaper = ctx.createWaveShaper(); shaper.curve = shaperCurve(); shaper.oversample = '2x';
  const chain = [shaper, bq(ctx, 'highpass', 90, -5.33), bq(ctx, 'highpass', 90, 2.32), bq(ctx, 'lowpass', 6800, -5.33), bq(ctx, 'lowpass', 6800, 2.32)];
  sum.connect(chain[0]); for (let k = 1; k < chain.length; k++) chain[k - 1].connect(chain[k]); chain[chain.length - 1].connect(ctx.destination);
  src.start(0);
  const out = await ctx.startRendering();
  return [out.getChannelData(0), out.getChannelData(1)];
}
// render the events. One-shots (drums, cymbals, timpani, bells, harp) are mixed in JS; pitched instruments render
// in lanes (Web Audio, a few at a time) that are added in a fixed order, then the mix goes through the optical bus.
// Long pieces go in 45 s segments with a 7 s pre-roll (reverb and long notes carry over) and a 50 ms crossfade;
// every event is shorter than the pre-roll, so the seams are clean.
async function renderMusic(song, D, n) {
  const L = new Float32Array(n), Rr = new Float32Array(n), PRE = 7, SEG = 45, XF = Math.round(0.05 * SR);
  const segs = []; if (D <= 75) segs.push([0, D]); else for (let a = 0; a < D; a += SEG) segs.push([a, Math.min(D, a + SEG)]);
  if (segs.length > 1 && segs[segs.length - 1][1] - segs[segs.length - 1][0] < 10) { const last = segs.pop(); segs[segs.length - 1][1] = last[1]; }
  const evs = song.events.flatMap((e) => (e.i === 'strings' && Array.isArray(e.m) ? e.m.map((m) => ({ ...e, m })) : [e])).sort((a, b) => a.t - b.t);
  for (const [a, b] of segs) {
    const r0 = Math.max(0, a - PRE), r1 = b + (b < D ? XF / SR : 0), len = Math.max(128, Math.ceil((r1 - r0) * SR) + 1);
    const seg = evs.filter((e) => e.t >= r0 && e.t < r1), dry = new Float32Array(len);
    for (const e of seg) {
      if (!SAMPLED.has(e.i)) continue;
      const arr = sampleArr(e); if (!arr) continue;
      const g = e.v * LEVEL[e.i], i0 = Math.round((e.t - r0) * SR), m = Math.min(arr.length, len - i0);
      for (let i = 0; i < m; i++) dry[i0 + i] += g * arr[i];
    }
    const lanes = packLanes(seg.filter((e) => GROUP[e.i]));
    for (let k = 0; k < lanes.length; k += 6) {
      const outs = await Promise.all(lanes.slice(k, k + 6).map((l) => renderLane(l, r0, len, song)));
      for (const o of outs) for (let i = 0; i < len; i++) dry[i] += o[i];
    }
    song.lanes = (song.lanes || 0) + lanes.length;
    const [bl, br] = await busPass(dry, song);
    const s0 = Math.round(a * SR), s1 = Math.min(n, Math.round(b * SR) + (b < D ? XF : 0)), off = Math.round(r0 * SR);
    for (let c = 0; c < 2; c++) {
      const src = c ? br : bl, dst = c ? Rr : L;
      for (let s = s0; s < s1; s++) { const v = src[s - off] || 0; if (a > 0 && s - s0 < XF) { const k = (s - s0) / XF; dst[s] = dst[s] * (1 - k) + v * k; } else dst[s] = v; }
    }
  }
  return [L, Rr];
}

// ---------------------------------------------------------------- film wow and flutter, loudness, limiter, fades
function wowDelay(n, seed) { // delay curve in samples: slow wow (~0.55 Hz, +-0.7 ms) + flutter (~7.5 Hz, +-0.03 ms)
  const R = RNG('wow', seed), d = new Float32Array(n), f1 = R.r(0.45, 0.65), f2 = R.r(6.5, 8.5), p1 = R.r(0, TAU), p2 = R.r(0, TAU);
  for (let i = 0; i < n; i++) { const t = i / SR; d[i] = (0.0012 + 0.0007 * Math.sin(TAU * f1 * t + p1) + 0.00003 * Math.sin(TAU * f2 * t + p2)) * SR; }
  return d;
}
function warp(x, dl) { // read x at i - dl[i] with cubic interpolation
  const n = x.length, y = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const p = i - dl[i], k = Math.floor(p), fr = p - k;
    const xm1 = k >= 1 ? x[k - 1] : 0, x0 = k >= 0 ? x[k] : 0, x1 = k + 1 >= 0 && k + 1 < n ? x[k + 1] : 0, x2 = k + 2 >= 0 && k + 2 < n ? x[k + 2] : 0;
    const c1 = 0.5 * (x1 - xm1), c2 = xm1 - 2.5 * x0 + 2 * x1 - 0.5 * x2, c3 = 0.5 * (x2 - xm1) + 1.5 * (x0 - x1);
    y[i] = ((c3 * fr + c2) * fr + c1) * fr + x0;
  }
  return y;
}
function integratedLufs(chs) { // ITU-R BS.1770 (K-weighting at 48 kHz, 400 ms blocks, absolute + relative gates)
  const n = chs[0].length, blk = Math.round(0.4 * SR), hop = Math.round(0.1 * SR), nb = n >= blk ? Math.floor((n - blk) / hop) + 1 : 0;
  if (!nb) return -Infinity;
  const K1 = { b0: 1.53512485958697, b1: -2.69169618940638, b2: 1.19839281085285, a1: -1.69065929318241, a2: 0.73248077421585 }, K2 = { b0: 1, b1: -2, b2: 1, a1: -1.99004745483398, a2: 0.99007225036621 };
  const pw = new Float64Array(nb);
  for (const x of chs) {
    const y = filt(filt(Float32Array.from(x), K1), K2), cs = new Float64Array(n + 1);
    for (let i = 0; i < n; i++) cs[i + 1] = cs[i] + y[i] * y[i];
    for (let j = 0; j < nb; j++) pw[j] += (cs[j * hop + blk] - cs[j * hop]) / blk;
  }
  const Lk = (p) => -0.691 + 10 * Math.log10(p);
  let s = 0, c = 0; for (const p of pw) if (p > 0 && Lk(p) > -70) { s += p; c++; }
  if (!c) return -Infinity;
  const rel = Lk(s / c) - 10; s = 0; c = 0; for (const p of pw) if (p > 0 && Lk(p) > -70 && Lk(p) > rel) { s += p; c++; }
  return c ? Lk(s / c) : -Infinity;
}
function limiter(chs, ceil) { // look-ahead peak limiter: gain ramps down ~3 ms before a peak, recovers over ~80 ms
  const n = chs[0].length, la = Math.round(0.003 * SR), relK = Math.exp(-1 / (0.08 * SR)), step = 0.3 / la, g = new Float32Array(n);
  let hits = 0;
  for (let i = 0; i < n; i++) { let m = 0; for (const x of chs) { const v = Math.abs(x[i]); if (v > m) m = v; } g[i] = m > ceil ? ceil / m : 1; if (m > ceil) hits++; }
  if (!hits) return 0;
  for (let i = n - 2; i >= 0; i--) g[i] = Math.min(g[i], g[i + 1] + step);
  for (let i = 1; i < n; i++) if (g[i] > g[i - 1]) g[i] = Math.min(g[i], g[i - 1] + (1 - g[i - 1]) * (1 - relK));
  for (const x of chs) for (let i = 0; i < n; i++) x[i] *= g[i];
  return hits;
}
function fades(chs, fadeIn, fadeStart) {
  const n = chs[0].length, fi = Math.round(fadeIn * SR), fs = Math.max(0, Math.round(fadeStart * SR));
  for (const x of chs) {
    for (let i = 0; i < Math.min(fi, n); i++) { const s = Math.sin(((i / fi) * Math.PI) / 2); x[i] *= s * s; }
    for (let i = fs; i < n; i++) { const c = Math.cos((((i - fs) / Math.max(1, n - fs)) * Math.PI) / 2); x[i] *= c * c; }
  }
}

// ---------------------------------------------------------------- the projector
// mechanical whir (band-passed noise whose level flutters at the frame rate and its harmonics, on a slowly drifting
// motor), a tiny claw tick per frame, sparse crackle and pops, soft clicks, and a "bloop" where each splice (cut) passes
function projectorBed(D, n, fps, cuts, seed, offDb) {
  const R = RNG('bed', seed), out = new Float32Array(n);
  const w = noise(n, 'whir', seed);
  filt(w, biq('hp', 200, 0.54)); filt(w, biq('hp', 200, 1.31)); filt(w, biq('lp', 1500, 0.54)); filt(w, biq('lp', 1500, 1.31));
  const p1 = R.r(0, TAU), p2 = R.r(0, TAU), p3 = R.r(0, TAU), p4 = R.r(0, TAU), wr = R.r(0.25, 0.45), tick = new Float32Array(n), TN = RNG('tick', seed);
  let ph = 0;
  for (let i = 0; i < n; i++) {
    ph += (TAU * fps * (1 + 0.006 * Math.sin((TAU * wr * i) / SR + p4))) / SR;
    if (ph >= TAU) { ph -= TAU; const a = 0.5 + 0.5 * TN.f(); for (let j = 0; j < 160 && i + j < n; j++) tick[i + j] += a * (TN.f() * 2 - 1) * Math.exp(-j / 40); }
    out[i] = w[i] * (1 + 0.36 * Math.sin(ph + p1) + 0.16 * Math.sin(2 * ph + p2) + 0.08 * Math.sin(3 * ph + p3));
  }
  filt(tick, biq('hp', 1800, 0.7));
  const imp = new Float32Array(n), low = new Float32Array(n);
  const bump = (i, f, tau, a) => { for (let j = 0; j < Math.round(tau * 6 * SR) && i + j < n; j++) { const t = j / SR; low[i + j] += a * Math.sin(TAU * f * t) * Math.exp(-t / tau) * (1 - Math.exp(-t / 0.0015)); } };
  let t = R.r(0, 0.3);
  while (t < D) { const i = Math.floor(t * SR), big = R.f() < 0.05, a = (big ? R.r(0.6, 1) : 0.1 + 0.5 * Math.pow(R.f(), 3)) * (R.f() < 0.5 ? -1 : 1); imp[i] += a; if (big) bump(i, R.r(80, 140), 0.01, Math.abs(a) * 0.3); t += -Math.log(1 - R.f() * 0.999) / 6; }
  t = R.r(0.2, 1.5);
  while (t < D) { const i = Math.floor(t * SR), a = R.r(0.3, 0.6) * (R.f() < 0.5 ? -1 : 1); for (let j = 0; j < 3 && i + j < n; j++) imp[i + j] += a * (1 - j / 3); t += R.r(0.5, 2.2); }
  for (const c of cuts) if (c > 0.05 && c < D - 0.05) { const i = Math.floor(c * SR); bump(i, 110, 0.022, 0.35); imp[i] += 0.5; }
  filt(imp, biq('bp', 2400, 0.8));
  for (let i = 0; i < n; i++) out[i] += 0.5 * tick[i] + 2.0 * imp[i] + low[i];
  filt(out, biq('lp', 7000, 0.54)); filt(out, biq('lp', 7000, 1.31)); // the same top end as the optical music bus
  let sq = 0; for (let i = 0; i < n; i++) sq += out[i] * out[i];
  const g = dbToGain(-28 + offDb) / Math.max(1e-9, Math.sqrt(sq / n));
  for (let i = 0; i < n; i++) out[i] *= g;
  return out;
}

// ---------------------------------------------------------------- entry point
export async function renderScore(duration, opts = {}, extra = {}) {
  const T0 = performance.now();
  opts = opts || {}; extra = extra || {};
  const D = Math.max(0.5, Number(duration) || 0), n = Math.ceil(D * SR);
  const mood = MOODS.includes(opts.mood) ? opts.mood : 'march';
  const cuts = (Array.isArray(extra.cuts) ? extra.cuts : []).map(Number).filter(Number.isFinite).sort((a, b) => a - b);
  const seed = String(opts.seed ?? `${D.toFixed(2)}|${cuts.map((c) => c.toFixed(2)).join(',')}`);
  const fadeIn = Math.max(0, Number(opts.fadeIn ?? 0.8)), fadeOut = Math.max(0.05, Number(opts.fadeOut ?? 1.8)), fps = Number(extra.fps) || 24;
  const L = new Float32Array(n), Rr = new Float32Array(n), st = { mood, seed };
  let song = null;
  if (mood !== 'none') {
    song = COMPOSE[mood](RNG('score', mood, seed), D, { ...opts, fadeOut }, mood);
    song.timeline.sort((a, b) => a.t - b.t); song.chordAt = timelineAt(song.timeline);
    if (opts.cutAccents !== false) cutAccents(song, cuts, mood, RNG('cuts', seed), D);
    if (Array.isArray(opts._only)) song.events = song.events.filter((e) => opts._only.includes(e.i)); // stems, for testing
    const T1 = performance.now();
    let [mL, mR] = await renderMusic(song, D, n);
    const T2 = performance.now();
    if (opts.flutter !== false) { const dl = wowDelay(n, seed); mL = warp(mL, dl); mR = warp(mR, dl); }
    let pk = 0; for (let i = 0; i < n; i++) { const a = Math.abs(mL[i]), b = Math.abs(mR[i]); if (a > pk) pk = a; if (b > pk) pk = b; }
    const I = integratedLufs([mL, mR]), target = (TARGET[mood] ?? -16) + (Number(opts.level) || 0), g = Number.isFinite(I) ? dbToGain(target - I) : 0;
    for (let i = 0; i < n; i++) { L[i] = mL[i] * g; Rr[i] = mR[i] * g; }
    Object.assign(st, { lanes: song.lanes, bpm: song.bpm, key: song.keyName, bars: song.bars, end: +song.end.toFixed(2), events: song.events.length, rawLufs: +I.toFixed(2), rawPeakDb: +toDb(pk).toFixed(2), gainDb: +(target - I).toFixed(2), composeMs: Math.round(T1 - T0), renderMs: Math.round(T2 - T1) });
  }
  if (opts.projector !== false) {
    const bed = projectorBed(D, n, fps, cuts, seed, typeof opts.projector === 'number' ? opts.projector : 0);
    for (let i = 0; i < n; i++) { L[i] += bed[i]; Rr[i] += bed[i]; }
  }
  fades([L, Rr], fadeIn, Math.min(D - 0.25, Math.max(D - fadeOut, song ? song.end + 0.45 : 0)));
  st.limited = limiter([L, Rr], dbToGain(-1.8));
  st.totalMs = Math.round(performance.now() - T0);
  if (extra.stats && typeof extra.stats === 'object') Object.assign(extra.stats, st);
  return encodeWav(L, Rr, SR, n);
}

function encodeWav(L, Rr, sr, n) {
  n = Math.min(n, L.length);
  const buf = new ArrayBuffer(44 + n * 4), v = new DataView(buf);
  const ws = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  ws(0, 'RIFF'); v.setUint32(4, 36 + n * 4, true); ws(8, 'WAVE'); ws(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 2, true);
  v.setUint32(24, sr, true); v.setUint32(28, sr * 4, true); v.setUint16(32, 4, true); v.setUint16(34, 16, true); ws(36, 'data'); v.setUint32(40, n * 4, true);
  let o = 44; for (let i = 0; i < n; i++) { v.setInt16(o, Math.round(clamp(L[i], -1, 1) * 32767), true); v.setInt16(o + 2, Math.round(clamp(Rr[i], -1, 1) * 32767), true); o += 4; }
  const bytes = new Uint8Array(buf); let s = ''; const CH = 0x8000;
  for (let i = 0; i < bytes.length; i += CH) s += String.fromCharCode.apply(null, bytes.subarray(i, i + CH));
  return btoa(s);
}
