// silver-reel newsreel kit: the pieces of a newsreel that are not people or sets.
// Every export without a leading underscore becomes S.<name>(...) inside a scene (runtime.js passes S first).
//   S.card({ kicker, title, sub, theme, ornament, push })                 art deco title card (intertitle)
//   S.end({ text, sub, theme, ornament, iris })                           end card
//   S.paper({ masthead, date, head, deck, spin, at, push })               the spinning front page
//   S.map({ bbox | center + span, rivers, routes, pins, labels, title })  old atlas map, routes draw on, pins pop
//   S.globe({ lon, lat, spin, mark, label })                              a turning globe
//   S.leader({ from })                                                    film-leader countdown
// Textures are drawn in greys and creams: the film pass tones everything into the silver print.
// Deterministic: every drawing depends only on the shot and its local time t (seeded RNG, no clocks).
import * as THREE from 'three';
import { RNG, clamp, EASE, lerp, flat, canvasTex } from './core.js';
import LAND from '../data/land.js';
import LAKES from '../data/lakes.js';
import RIVERS from '../data/rivers.js';

const DECO = 'ReelDisplay', SANS = 'ReelSans', TYPE = 'ReelType';
const DEG = Math.PI / 180;
const tm = (S, v, def) => (typeof v === 'string' ? S.at(v) : v ?? def);
const LS = (x, px) => { if ('letterSpacing' in x) x.letterSpacing = `${Math.round(px * 10) / 10}px`; };
const key = (...a) => a.map((v) => (typeof v === 'object' ? JSON.stringify(v) : String(v))).join('|');

// wrap text into lines that fit maxW at the current font
export function _wrap(x, text, maxW) {
  const words = String(text).split(/\s+/).filter(Boolean), lines = []; let cur = '';
  for (const w of words) { const nx = cur ? cur + ' ' + w : w; if (x.measureText(nx).width > maxW && cur) { lines.push(cur); cur = w; } else cur = nx; }
  if (cur) lines.push(cur); return lines;
}
// split text into n lines with the narrowest widest line (then the most even), at the current font
export function _balance(x, text, n) {
  const w = String(text).split(/\s+/).filter(Boolean);
  if (n <= 1 || w.length <= 1) return [w.join(' ')];
  if (w.length <= n) return w;
  let best = null;
  const tryB = (br) => {
    const lines = []; let s = 0; for (const b of [...br, w.length]) { lines.push(w.slice(s, b).join(' ')); s = b; }
    const ws = lines.map((l) => x.measureText(l).width), mx = Math.max(...ws), mean = ws.reduce((a, b) => a + b, 0) / ws.length, v = ws.reduce((a, b) => a + (b - mean) ** 2, 0);
    if (!best || mx < best.mx * 0.97 || (mx < best.mx * 1.03 && v < best.v)) best = { lines, mx, v };
  };
  if (n === 2) for (let i = 1; i < w.length; i++) tryB([i]);
  else if (n === 3) { for (let i = 1; i < w.length - 1; i++) for (let j = i + 1; j < w.length; j++) tryB([i, j]); }
  else return _wrap(x, text, x.measureText(text).width / n * 1.15);
  return best.lines;
}
// the size of a plane that exactly fills the view of a camera at `dist` (fov in degrees)
export function _fill(S, dist, fov = 40) { const h = 2 * dist * Math.tan((fov * Math.PI) / 360), w = h * (S.W / S.H); return { w, h }; }

// a canvas the scene redraws while it plays (cached per shot, so rebuilding a shot reuses it)
const LIVE = new Map();
function live(k, w, h) {
  let L = LIVE.get(k);
  if (!L) {
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.generateMipmaps = false; tex.minFilter = THREE.LinearFilter; tex.magFilter = THREE.LinearFilter;
    L = { cv, x: cv.getContext('2d'), tex, sig: null }; LIVE.set(k, L);
  }
  return L;
}
const clampTex = (t) => { t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.repeat.set(1, 1); return t; };
// a flat board that fills the frame at `dist`, plus a camera that pushes in toward a point (frame fractions) on it
function board(S, tex, { dist = 10, fov = 40, z = 0, order = 0, transparent = false } = {}) {
  const { w, h } = _fill(S, dist, fov);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), flat('#ffffff', { map: tex, fog: false, transparent, depthWrite: !transparent }));
  m.position.z = z; m.renderOrder = order; S.scene.add(m); return m;
}
function pushCam(S, { dist = 10, fov = 40, push = 0.06, focus = [0.5, 0.5], from = 0, ease = 'linear' } = {}) {
  const { w, h } = _fill(S, dist, fov), fx = (focus[0] - 0.5) * w, fy = (0.5 - focus[1]) * h;
  S.cam.fn((t) => { const k = (EASE[ease] || EASE.linear)((t - from) / Math.max(0.3, S.dur - from)), f = push * k; return { pos: [fx * f, fy * f, dist * (1 - f)], look: [fx * f, fy * f, dist * (1 - f) - 1], fov }; });
}
function mottle(x, w, h, seed, dark, n = 260) {
  const R = RNG('mottle', seed), s = Math.min(w, h) / 1080;
  for (let i = 0; i < n; i++) {
    const r = R.r(20, 170) * s, cx = R.f() * w, cy = R.f() * h, gr = x.createRadialGradient(cx, cy, 0, cx, cy, r);
    gr.addColorStop(0, dark ? `rgba(255,240,210,${R.r(0.015, 0.045).toFixed(3)})` : `rgba(120,96,60,${R.r(0.03, 0.08).toFixed(3)})`); gr.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = gr; x.fillRect(cx - r, cy - r, r * 2, r * 2);
  }
}

// ---------- title cards ----------
// art deco border: a double rule with fan corners
function decoFrame(x, w, h, ink, s) {
  x.save(); x.strokeStyle = ink; x.lineWidth = 3 * s; const m = 46 * s, m2 = 60 * s;
  x.strokeRect(m, m, w - m * 2, h - m * 2); x.lineWidth = 1.4 * s; x.strokeRect(m2, m2, w - m2 * 2, h - m2 * 2);
  for (const [cx, cy, sx, sy] of [[m2, m2, 1, 1], [w - m2, m2, -1, 1], [m2, h - m2, 1, -1], [w - m2, h - m2, -1, -1]]) {
    x.save(); x.translate(cx, cy); x.scale(sx, sy);
    for (let i = 0; i < 5; i++) { x.beginPath(); x.arc(0, 0, (22 + i * 16) * s, 0, Math.PI / 2); x.lineWidth = (i % 2 ? 1.2 : 2.4) * s; x.stroke(); }
    for (let i = 0; i <= 6; i++) { const a = (i / 6) * (Math.PI / 2); x.beginPath(); x.moveTo(Math.cos(a) * 22 * s, Math.sin(a) * 22 * s); x.lineTo(Math.cos(a) * 86 * s, Math.sin(a) * 86 * s); x.lineWidth = 1 * s; x.stroke(); }
    x.restore();
  }
  x.restore();
}
// small emblems for cards: 'wings' (a ringed diamond with stepped deco wings) or 'sunburst' (a rising half sun with rays)
const EMBLEM_H = { wings: 70, sunburst: 96 };
function emblem(x, kind, cx, top, s, ink) {
  x.save(); x.fillStyle = ink; x.strokeStyle = ink; x.lineJoin = 'round';
  if (kind === 'sunburst') {
    x.translate(cx, top + 90 * s);
    x.lineWidth = 3 * s; x.beginPath(); x.moveTo(-124 * s, 0); x.lineTo(124 * s, 0); x.stroke();
    x.fillRect(-90 * s, 9 * s, 180 * s, 2 * s);
    x.beginPath(); x.arc(0, -2 * s, 26 * s, Math.PI, Math.PI * 2); x.closePath(); x.fill();
    for (let i = 1; i < 12; i++) {
      const a = Math.PI + (i / 12) * Math.PI, r0 = 36 * s, r1 = (i % 2 ? 62 : 84) * s, wd = i % 2 ? 0.03 : 0.045;
      x.beginPath(); x.moveTo(Math.cos(a - wd) * r0, Math.sin(a - wd) * r0 - 2 * s); x.lineTo(Math.cos(a) * r1, Math.sin(a) * r1 - 2 * s); x.lineTo(Math.cos(a + wd) * r0, Math.sin(a + wd) * r0 - 2 * s); x.closePath(); x.fill();
    }
  } else {
    x.translate(cx, top + 40 * s);
    x.lineWidth = 3 * s; x.beginPath(); x.arc(0, 0, 21 * s, 0, Math.PI * 2); x.stroke();
    x.beginPath(); x.moveTo(0, -12 * s); x.lineTo(10 * s, 0); x.lineTo(0, 12 * s); x.lineTo(-10 * s, 0); x.closePath(); x.fill();
    for (const sx of [-1, 1]) {
      x.save(); x.scale(sx, 1);
      for (let i = 0; i < 4; i++) { // stepped feathers that sweep up and get shorter
        const y = -12 * s + i * 9.5 * s, x0 = 30 * s, len = (168 - i * 34) * s, th = (4.4 - i * 0.55) * s, rise = (18 - i * 4.5) * s;
        x.beginPath(); x.moveTo(x0, y - th); x.lineTo(x0 + len, y - rise - th * 0.4); x.lineTo(x0 + len - th * 5, y - rise + th * 1.3); x.lineTo(x0, y + th); x.closePath(); x.fill();
      }
      x.restore();
    }
  }
  x.restore();
}
function drawCard(x, TW, TH, o, seed) {
  const s = Math.min(TW, TH) / 1080, light = o.theme === 'light', wide = TW > TH;
  const ink = light ? '#1a1612' : '#efe6cf', bg = light ? '#e2dac6' : '#141210';
  x.fillStyle = bg; x.fillRect(0, 0, TW, TH);
  mottle(x, TW, TH, seed, !light);
  decoFrame(x, TW, TH, ink, s);
  x.fillStyle = ink; x.textAlign = 'center'; x.textBaseline = 'middle';
  const band = cardBand(TW, TH, o), room = (band[1] - band[0]) * TH, maxW = TW * (wide ? 0.68 : 0.74);
  const kick = o.kicker ? String(o.kicker).toUpperCase() : null, maxLines = o.maxLines ?? (wide ? 2 : 3), subS = Math.round(50 * s);
  const orn = o.ornament === true ? 'wings' : o.ornament || null;
  let ts = Math.round((o.titleSize ?? (wide ? 124 : 112)) * s), lines = [], hgt = 0, subLines = [];
  for (let it = 0; it < 40; it++) {
    x.font = `400 ${subS}px ${TYPE}`; subLines = o.sub ? _wrap(x, o.sub, maxW) : [];
    x.font = `400 ${ts}px ${DECO}`; lines = o.title ? _wrap(x, o.title, maxW) : []; if (lines.length > 1) lines = _balance(x, o.title, lines.length);
    hgt = (orn ? (EMBLEM_H[orn] || 70) * s + 30 * s : 0) + (kick ? 104 * s : 0) + lines.length * ts * 1.1 + (subLines.length ? 48 * s + subLines.length * 62 * s : 0);
    if ((lines.length <= maxLines && lines.every((l) => x.measureText(l).width <= maxW * 1.02) && hgt <= room) || ts < 40) break;
    ts = Math.round(ts * 0.94);
  }
  let y = ((band[0] + band[1]) / 2) * TH - hgt / 2;
  if (orn) { emblem(x, orn, TW / 2, y, s, ink); y += (EMBLEM_H[orn] || 70) * s + 30 * s; }
  if (kick) { x.font = `600 ${Math.round(40 * s)}px ${SANS}`; LS(x, 9 * s); x.fillText(kick, TW / 2 + 4.5 * s, y + 26 * s); LS(x, 0); x.fillRect(TW / 2 - 120 * s, y + 66 * s, 240 * s, 3 * s); y += 104 * s; }
  if (lines.length) { x.font = `400 ${ts}px ${DECO}`; for (const l of lines) { x.fillText(l, TW / 2, y + ts * 0.56); y += ts * 1.1; } }
  if (subLines.length) { y += 12 * s; x.fillRect(TW / 2 - 60 * s, y, 120 * s, 3 * s); y += 36 * s; x.font = `400 ${subS}px ${TYPE}`; for (const l of subLines) { x.fillText(l, TW / 2, y + 31 * s); y += 62 * s; } }
}
// where card content sits (fractions of the height): above the subtitle strip in every format
const cardBand = (TW, TH, o = {}) => o.band || (TW > TH ? [0.1, 0.76] : TW === TH ? [0.1, 0.7] : [0.1, 0.62]);

// S.card({ kicker: 'December 17, 1903', title: 'The First Flight', sub: 'Kill Devil Hills, N.C.', theme: 'dark' | 'light',
//          ornament: false | 'wings' | 'sunburst', titleSize, maxLines, push: 0.06 })
export function card(S, o = {}) {
  S.noSky = true; S.scene.background = new THREE.Color(o.theme === 'light' ? '#d9d2c0' : '#0d0c0b');
  const TW = S.W, TH = S.H;
  const tex = clampTex(canvasTex(key('card', S.key, S.format, o.kicker, o.title, o.sub, o.theme, o.ornament, o.titleSize, o.maxLines, o.band), TW, TH, (x) => drawCard(x, TW, TH, o, S.key)));
  const plane = board(S, tex);
  const band = cardBand(TW, TH, o);
  pushCam(S, { push: o.push ?? 0.06, focus: [0.5, (band[0] + band[1]) / 2], ease: 'inOut' });
  return plane;
}
// S.end({ text: 'THE END', sub, kicker, theme, ornament: 'wings', size, iris: true }): the closing card, with a slow iris out
export function end(S, o = {}) {
  const plane = card(S, { title: o.text ?? 'THE END', kicker: o.kicker, sub: o.sub, theme: o.theme, ornament: o.ornament === undefined ? 'wings' : o.ornament, titleSize: o.size ?? (S.wide ? 170 : 150), maxLines: 2, push: o.push ?? 0.05, band: o.band });
  const band = cardBand(S.W, S.H, o);
  if (o.iris !== false) S.iris({ out: Math.min(1.4, S.dur * 0.4), at: [0.5, (band[0] + band[1]) / 2] }); // closes on the title, not on the empty middle
  return plane;
}

// ---------- the spinning newspaper ----------
const PAGES = new Map(); // texture key -> layout facts (headline centre as a fraction of the page height)
function drawPage(x, PW, PH, o, k, budget = PH * 0.45) {
  const R = RNG('page', k), ink = '#1c1814', u = PW / 1800;
  x.fillStyle = '#e7ddc5'; x.fillRect(0, 0, PW, PH);
  for (let i = 0; i < 110; i++) { const cx = R.f() * PW, cy = R.f() * PH, r = R.r(40, 280) * u, gr = x.createRadialGradient(cx, cy, 0, cx, cy, r); gr.addColorStop(0, `rgba(140,110,64,${R.r(0.025, 0.08).toFixed(3)})`); gr.addColorStop(1, 'rgba(140,110,64,0)'); x.fillStyle = gr; x.fillRect(cx - r, cy - r, r * 2, r * 2); }
  for (const [x0, y0, x1, y1] of [[0, 0, 0, 1], [0, 0, 1, 0], [PW, 0, PW - 1, 0], [0, PH, 0, PH - 1]]) { // browned edges
    const gr = x.createLinearGradient(x0, y0, x0 + (x1 - x0) * 90 * u, y0 + (y1 - y0) * 90 * u); gr.addColorStop(0, 'rgba(110,80,40,0.28)'); gr.addColorStop(1, 'rgba(110,80,40,0)'); x.fillStyle = gr; x.fillRect(0, 0, PW, PH);
  }
  const m = PW * 0.05, cw = PW - m * 2; let y = m * 0.9;
  x.fillStyle = ink; x.textBaseline = 'alphabetic';
  // masthead
  const mast = o.masthead ?? 'THE DAILY BULLETIN';
  let ms = Math.round(PW * 0.1); x.font = `400 ${ms}px ${DECO}`; while (x.measureText(mast).width > cw * 0.95 && ms > 20) { ms -= 2; x.font = `400 ${ms}px ${DECO}`; }
  x.textAlign = 'center'; y += ms * 0.9; x.fillText(mast, PW / 2, y); y += ms * 0.24;
  // rules + date line
  x.fillRect(m, y, cw, 7 * u); y += 13 * u; x.fillRect(m, y, cw, 2.5 * u);
  const ds = Math.round(PW * 0.02); x.font = `500 ${ds}px ${SANS}`; LS(x, ds * 0.14); y += ds * 1.45;
  x.textAlign = 'left'; x.fillText(String(o.left ?? 'LATE EDITION').toUpperCase(), m + ds * 0.2, y);
  x.textAlign = 'center'; if (o.date) x.fillText(String(o.date).toUpperCase(), PW / 2, y);
  x.textAlign = 'right'; x.fillText(String(o.right ?? 'EXTRA').toUpperCase(), PW - m - ds * 0.2, y);
  LS(x, 0); y += ds * 0.65; x.fillRect(m, y, cw, 2.5 * u); y += 8 * u; x.fillRect(m, y, cw, 7 * u); y += 30 * u;
  // headline: as big as fits in 3 lines and above `budget` (page px, so the deck stays above the subtitle strip), lines balanced
  const head = String(o.head ?? 'EXTRA').toUpperCase(), dk = Math.round(PW * 0.036);
  x.font = `500 ${dk}px ${SANS}`; const deckH = o.deck ? 60 * u + Math.min(2, _wrap(x, String(o.deck).toUpperCase(), cw * 0.82).length) * dk * 1.08 + dk * 0.45 : 0;
  let hs = Math.round(PW * 0.15), lines = [];
  for (;;) {
    x.font = `700 ${hs}px ${SANS}`; LS(x, hs * 0.01); lines = _wrap(x, head, cw * 0.97); if (lines.length > 1 && lines.length <= 3) lines = _balance(x, head, lines.length);
    if ((lines.length <= 3 && lines.every((l) => x.measureText(l).width <= cw) && y + lines.length * hs + hs * 0.1 + deckH <= budget) || hs < 40) break; hs -= 3;
  }
  x.textAlign = 'center'; const hTop = y;
  lines.forEach((l, i) => { y += i ? hs * 1.0 : hs * 0.9; x.fillText(l, PW / 2, y); });
  LS(x, 0); y += hs * 0.2; const hBot = y;
  // deck
  if (o.deck) {
    y += 16 * u; x.fillRect(PW / 2 - 110 * u, y, 220 * u, 3 * u); y += 22 * u;
    x.font = `500 ${dk}px ${SANS}`; LS(x, dk * 0.05);
    for (const l of _wrap(x, String(o.deck).toUpperCase(), cw * 0.82).slice(0, 2)) { y += dk * 1.08; x.fillText(l, PW / 2, y); }
    LS(x, 0); y += dk * 0.45; x.fillRect(PW / 2 - 110 * u, y, 220 * u, 3 * u);
  }
  y += 22 * u; x.fillRect(m, y, cw, 2.5 * u); y += 26 * u;
  // five columns of grey type, a story head, a halftone picture with a caption
  const top = y, bot = PH - m * 0.8, g = PW * 0.02, colW = (cw - g * 4) / 5, lh = 15.5 * u;
  x.fillStyle = 'rgba(40,34,26,0.42)';
  for (let c = 1; c < 5; c++) x.fillRect(m + c * (colW + g) - g / 2 - 1 * u, top, 2 * u, bot - top);
  const picTop = top + 18 * u, picH = (bot - top) * 0.34, picX = m + (colW + g), picW = colW * 2 + g;
  for (let c = 0; c < 5; c++) {
    const cx = m + c * (colW + g), Rc = RNG('col', k, c); let yy = top + 4 * u;
    if (c === 1 || c === 2) yy = picTop + picH + 70 * u; // under the picture + caption
    if (c === 0 || c === 3) { // a story head: thick centred bars and a rule
      x.fillStyle = 'rgba(28,24,20,0.82)'; for (let i = 0; i < 2; i++) { const bw = colW * Rc.r(0.62, 0.9); x.fillRect(cx + (colW - bw) / 2, yy, bw, 15 * u); yy += 25 * u; }
      x.fillRect(cx + colW * 0.35, yy + 2 * u, colW * 0.3, 2 * u); yy += 18 * u;
    }
    let para = Rc.i(6, 14);
    while (yy < bot - lh) {
      x.fillStyle = 'rgba(46,40,32,0.5)';
      const last = --para <= 0;
      x.fillRect(cx, yy, last ? colW * Rc.r(0.25, 0.8) : colW, lh * 0.46);
      yy += lh;
      if (last) { para = Rc.i(6, 16); yy += lh * 0.5; if (Rc.f() < 0.18 && yy < bot - lh * 6) { x.fillStyle = 'rgba(28,24,20,0.75)'; const bw = colW * Rc.r(0.4, 0.7); x.fillRect(cx + (colW - bw) / 2, yy, bw, lh * 0.7); yy += lh * 1.6; } }
    }
  }
  // the picture: halftone dots of a made-up scene (sky, low hills, a barn, a ploughed field)
  x.save(); x.beginPath(); x.rect(picX, picTop, picW, picH); x.clip();
  x.fillStyle = '#ddd3bb'; x.fillRect(picX, picTop, picW, picH); x.fillStyle = '#1e1a15';
  const step = 8 * u, Rp = RNG('pic', k), bx = Rp.r(0.6, 0.78);
  const shade = (fx, fy) => {
    const hz = 0.64, hill = hz - 0.1 - 0.05 * Math.sin(fx * 7 + 1.3) - 0.03 * Math.sin(fx * 17);
    if (fx > bx && fx < bx + 0.1 && fy > hz - 0.1 - Math.max(0, 0.05 - Math.abs(fx - bx - 0.05)) && fy < hz) return 0.86; // barn
    if (fy < hill) { const cloud = Math.exp(-(((fx - 0.3) / 0.18) ** 2) - (((fy - 0.22) / 0.07) ** 2)); return 0.1 + fy * 0.3 - cloud * 0.08; }
    if (fy < hz) return 0.5 + (fy - hill) * 0.6;
    return 0.6 + (fy - hz) * 0.55 + 0.14 * Math.sin((fx - 0.5) * 70 / (0.4 + fy) + fy * 3);
  };
  for (let py = picTop, row = 0; py < picTop + picH + step; py += step, row++) for (let px = picX + (row % 2 ? step / 2 : 0); px < picX + picW + step; px += step) {
    const dark = clamp(shade((px - picX) / picW, (py - picTop) / picH) + (Rp.f() - 0.5) * 0.06, 0.02, 0.96);
    x.beginPath(); x.arc(px, py, step * 0.56 * Math.sqrt(dark), 0, Math.PI * 2); x.fill();
  }
  x.restore();
  x.strokeStyle = 'rgba(28,24,20,0.85)'; x.lineWidth = 3 * u; x.strokeRect(picX, picTop, picW, picH);
  x.fillStyle = 'rgba(28,24,20,0.6)'; x.fillRect(picX, picTop + picH + 16 * u, picW * 0.9, lh * 0.45); x.fillRect(picX, picTop + picH + 16 * u + lh, picW * 0.55, lh * 0.45);
  // the fold
  const fy = PH * 0.52, gr = x.createLinearGradient(0, fy - 18 * u, 0, fy + 18 * u);
  gr.addColorStop(0, 'rgba(90,70,40,0)'); gr.addColorStop(0.46, 'rgba(90,70,40,0.16)'); gr.addColorStop(0.54, 'rgba(255,250,235,0.18)'); gr.addColorStop(1, 'rgba(255,250,235,0)');
  x.fillStyle = gr; x.fillRect(0, fy - 18 * u, PW, 36 * u);
  PAGES.set(k, { headC: (hTop + hBot) / 2 / PH, headTop: hTop / PH });
}
function softRect(k, w, h, blur) { // a blurred dark rectangle (drop shadow)
  return clampTex(canvasTex(`soft|${k}`, w, h, (x) => { x.filter = `blur(${blur}px)`; x.fillStyle = 'rgba(0,0,0,0.75)'; x.fillRect(blur * 2, blur * 2, w - blur * 4, h - blur * 4); x.filter = 'none'; }));
}
function glowTex(k, inner, outer) { // a radial backdrop
  return clampTex(canvasTex(`glow|${k}`, 512, 512, (x) => { const gr = x.createRadialGradient(256, 256, 0, 256, 256, 256); gr.addColorStop(0, inner); gr.addColorStop(1, outer); x.fillStyle = gr; x.fillRect(0, 0, 512, 512); }));
}
// S.paper({ masthead: 'THE DAILY BULLETIN', date: 'OCTOBER 9, 1903', head: 'FLYING MACHINES WHICH DO NOT FLY', deck: 'a line under it',
//           left: 'LATE EDITION', right: 'EXTRA', spin: true, at: word | seconds (when it lands, default min(1.1, 45% of the shot)),
//           turns: 2.5, push: 0.08 })
// The front page flies in spinning from the dark, slaps flat facing the camera, then the camera pushes in on the headline.
export function paper(S, o = {}) {
  S.noSky = true; S.scene.background = new THREE.Color('#0b0a09');
  const dist = 10, fov = 40, F = _fill(S, dist, fov), A = 0.78, PW = 1800, PH = Math.round(PW / A);
  // 9:16 shows the whole page; 16:9 shows its top half big. The headline and deck end above the subtitle strip either way.
  const pwF = o.width ?? (S.wide ? 0.66 : 0.9), topF = S.wide ? 0.05 : 0.07, scale = (pwF * S.W) / PW, budget = ((S.wide ? 0.74 : 0.5) - topF) * S.H / scale;
  const k = key('paper', S.key, S.format, o.masthead, o.date, o.head, o.deck, o.left, o.right, pwF);
  const tex = clampTex(canvasTex(k, PW, PH, (x) => drawPage(x, PW, PH, o, k, budget)));
  const L = PAGES.get(k) || { headC: 0.2 };
  const pw = F.w * pwF, ph = pw / A, top = F.h / 2 - F.h * topF;
  const pivotY = top - ph * L.headC, offY = top - ph / 2 - pivotY;
  // backdrop: a soft pool of light on dark
  const bd = new THREE.Mesh(new THREE.PlaneGeometry(F.w * 2.2, F.h * 2.2), flat('#ffffff', { map: glowTex('paperbd', '#2e2924', '#0b0a09'), fog: false }));
  bd.position.set(0, pivotY * 0.5, -4); bd.material.depthTest = false; bd.renderOrder = 0; S.scene.add(bd);
  const landAt = o.spin === false ? 0 : Math.max(0.3, tm(S, o.at, Math.min(1.1, S.dur * 0.45)));
  const turns = o.turns ?? 2.5, ghosts = o.spin === false ? 0 : 8, shutter = 0.085;
  const ang = (t) => (t >= landAt ? 0 : -turns * Math.PI * 2 * Math.pow(1 - t / landAt, 2.4));
  const scl = (t) => { if (o.spin === false) return 1; if (t >= landAt) { const d = t - landAt; return 1 + 0.022 * Math.exp(-d * 7) * Math.sin(d * 16); } return lerp(0.015, 1, EASE.out(clamp(t / landAt))); };
  const groups = [];
  for (let i = 0; i <= ghosts; i++) {
    const g = new THREE.Group(); g.position.set(0, pivotY, 0); S.scene.add(g);
    const mat = flat('#ffffff', { map: tex, fog: false, transparent: true, opacity: i ? 0.13 : 1, depthWrite: false }); mat.depthTest = false; // all in the transparent pass, drawn in renderOrder
    const pm = new THREE.Mesh(new THREE.PlaneGeometry(pw, ph), mat); pm.position.y = offY; pm.renderOrder = 20 - i; g.add(pm);
    if (i === 0) { const sm = flat('#ffffff', { map: softRect('paper', 256, 320, 14), fog: false, transparent: true, depthWrite: false }); sm.depthTest = false; const sh = new THREE.Mesh(new THREE.PlaneGeometry(pw * 1.14, ph * 1.12), sm); sh.position.set(pw * 0.035, offY - ph * 0.03, 0); sh.renderOrder = 1; g.add(sh); }
    groups.push(g);
  }
  S.every((t) => groups.forEach((g, i) => { const ti = t - (i * shutter) / Math.max(1, ghosts); g.visible = i === 0 || t < landAt; g.rotation.z = ang(Math.max(0, ti)); g.scale.setScalar(scl(Math.max(0, ti))); }));
  const push = o.push ?? 0.08;
  S.cam.fn((t) => { const kk = t <= landAt ? 0 : EASE.inOut((t - landAt) / Math.max(0.3, S.dur - landAt)), f = push * kk; return { pos: [0, pivotY * f, dist * (1 - f)], look: [0, pivotY * f, dist * (1 - f) - 1], fov }; });
  return groups[0];
}

// ---------- maps ----------
const bboxOf = (ring) => { let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (const p of ring) { if (p[0] < a) a = p[0]; if (p[0] > c) c = p[0]; if (p[1] < b) b = p[1]; if (p[1] > d) d = p[1]; } return [a, b, c, d]; };
let BOX = null;
const boxes = () => BOX || (BOX = { land: LAND.map(bboxOf), lakes: LAKES.map(bboxOf), rivers: RIVERS.map((r) => bboxOf(r.c)) });
const hits = (b, v, m) => !(b[2] < v[0] - m || b[0] > v[2] + m || b[3] < v[1] - m || b[1] > v[3] + m);
// equirectangular with cos(lat) scaling, fitted so the bbox fills the content region (frame fractions)
function projector(o, R, CW, CH) {
  let bb = o.bbox;
  if (!bb) { const [lc, la] = o.center || [0, 20], sp = o.span ?? 20, asp = ((R[2] - R[0]) * CW) / ((R[3] - R[1]) * CH), cl0 = Math.cos(la * DEG); bb = [lc - (sp * asp) / (2 * cl0), la - sp / 2, lc + (sp * asp) / (2 * cl0), la + sp / 2]; }
  const [lon0, lat0, lon1, lat1] = bb, latc = (lat0 + lat1) / 2, lonc = (lon0 + lon1) / 2, cl = Math.cos(latc * DEG);
  const rw = (R[2] - R[0]) * CW, rh = (R[3] - R[1]) * CH, k = Math.min(rw / Math.max(1e-6, (lon1 - lon0) * cl), rh / Math.max(1e-6, lat1 - lat0));
  const ox = ((R[0] + R[2]) / 2) * CW, oy = ((R[1] + R[3]) / 2) * CH;
  const P = (lon, lat) => [ox + (lon - lonc) * cl * k, oy - (lat - latc) * k];
  const vis = [lonc - ox / (cl * k), latc - (CH - oy) / k, lonc + (CW - ox) / (cl * k), latc + oy / k];
  return { P, k, cl, vis, lonc, latc };
}
function ringsPath(rings, bxs, J, m, minPx = 0) {
  const p = new Path2D();
  rings.forEach((ring, i) => {
    const b = bxs[i]; if (!hits(b, J.vis, m)) return;
    if (minPx && Math.max((b[2] - b[0]) * J.cl * J.k, (b[3] - b[1]) * J.k) < minPx) return; // skip specks (islands too small to matter at this zoom)
    ring.forEach((q, j) => { const [a, c] = J.P(q[0], q[1]); if (j) p.lineTo(a, c); else p.moveTo(a, c); }); p.closePath();
  });
  return p;
}
function resample(pts, n) { // even spacing along the polyline
  const L = [0]; for (let i = 1; i < pts.length; i++) L.push(L[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const T = L[L.length - 1], out = []; let j = 1;
  for (let i = 0; i <= n; i++) { const s = (T * i) / n; while (j < L.length - 1 && L[j] < s) j++; const k = (s - L[j - 1]) / Math.max(1e-9, L[j] - L[j - 1]); out.push([lerp(pts[j - 1][0], pts[j][0], k), lerp(pts[j - 1][1], pts[j][1], k)]); }
  return { pts: out, len: T };
}
// letters placed along a path (river names); returns false when the name doesn't fit
function textOnPath(x, str, pts, size, font, spacing, halo, ink, lift) {
  if (pts.length < 2) return false;
  if (pts[pts.length - 1][0] < pts[0][0]) pts = pts.slice().reverse();
  const { pts: P0, len } = resample(pts, 160);
  let P = P0; // smooth the course so letters don't pile up on sharp bends
  for (let pass = 0; pass < 3; pass++) P = P.map((p, i) => { if (i === 0 || i === P.length - 1) return p; let sx = 0, sy = 0, n = 0; for (let j = Math.max(0, i - 7); j <= Math.min(P.length - 1, i + 7); j++) { sx += P[j][0]; sy += P[j][1]; n++; } return [sx / n, sy / n]; });
  x.font = font; const ws = [...str].map((c) => x.measureText(c).width + spacing), tw = ws.reduce((a, b) => a + b, 0) - spacing;
  if (tw > len * 0.92) return false;
  const at = (s) => P[Math.round(clamp(s / len) * 160)];
  let s = (len - tw) / 2;
  x.textAlign = 'center'; x.textBaseline = 'middle';
  [...str].forEach((c, i) => {
    const mid = s + ws[i] / 2, a0 = at(mid - size * 1.2), a1 = at(mid + size * 1.2), p = at(mid), a = Math.atan2(a1[1] - a0[1], a1[0] - a0[0]);
    x.save(); x.translate(p[0] + Math.sin(a) * lift, p[1] - Math.cos(a) * lift); x.rotate(a);
    if (halo) { x.lineWidth = size * 0.32; x.strokeStyle = halo; x.lineJoin = 'round'; x.strokeText(c, 0, 0); }
    x.fillStyle = ink; x.fillText(c, 0, 0); x.restore(); s += ws[i];
  });
  return true;
}
function compass(x, cx, cy, r, ink, paper) {
  x.save(); x.translate(cx, cy); x.strokeStyle = ink; x.fillStyle = ink;
  x.globalAlpha = 0.9; x.beginPath(); x.arc(0, 0, r * 0.98, 0, Math.PI * 2); x.fillStyle = paper; x.fill(); x.globalAlpha = 1;
  x.lineWidth = r * 0.03; x.beginPath(); x.arc(0, 0, r, 0, Math.PI * 2); x.stroke();
  x.lineWidth = r * 0.015; x.beginPath(); x.arc(0, 0, r * 0.84, 0, Math.PI * 2); x.stroke();
  for (let i = 0; i < 72; i++) { const a = (i / 72) * Math.PI * 2, r1 = i % 6 ? r * 0.92 : r * 0.86; x.lineWidth = i % 6 ? r * 0.01 : r * 0.02; x.beginPath(); x.moveTo(Math.cos(a) * r1, Math.sin(a) * r1); x.lineTo(Math.cos(a) * r, Math.sin(a) * r); x.stroke(); }
  const point = (a, len, w) => { // one star point: dark half and light half
    const tip = [Math.cos(a) * len, Math.sin(a) * len], l = [Math.cos(a - Math.PI / 2) * w, Math.sin(a - Math.PI / 2) * w], rr = [Math.cos(a + Math.PI / 2) * w, Math.sin(a + Math.PI / 2) * w];
    x.beginPath(); x.moveTo(0, 0); x.lineTo(...tip); x.lineTo(...l); x.closePath(); x.fillStyle = ink; x.fill();
    x.beginPath(); x.moveTo(0, 0); x.lineTo(...tip); x.lineTo(...rr); x.closePath(); x.fillStyle = paper; x.fill(); x.lineWidth = r * 0.012; x.stroke();
  };
  for (let i = 0; i < 4; i++) point(-Math.PI / 4 + (i * Math.PI) / 2, r * 0.56, r * 0.1);
  for (let i = 0; i < 4; i++) point(-Math.PI / 2 + (i * Math.PI) / 2, r * 0.8, r * 0.14);
  x.beginPath(); x.arc(0, 0, r * 0.06, 0, Math.PI * 2); x.fillStyle = paper; x.fill(); x.stroke();
  x.fillStyle = ink; x.font = `600 ${Math.round(r * 0.3)}px ${SANS}`; x.textAlign = 'center'; x.textBaseline = 'alphabetic';
  x.lineWidth = r * 0.08; x.strokeStyle = paper; x.strokeText('N', 0, -r * 1.07); x.fillText('N', 0, -r * 1.07);
  x.restore();
}
const MAPC = { sea: '#8e8a7e', seaLine: 'rgba(30,26,20,0.55)', land: '#e3dbc6', ink: '#1b1712', grid: 'rgba(27,23,18,0.26)' };
function drawMap(x, CW, CH, J, o, S, R) {
  const u = Math.min(CW, CH) / 1080, C = { ...MAPC, ...(o.colors || {}) };
  boxes();
  const m = (220 * u) / J.k + 0.05; // degrees: rings just off the canvas still cast water lines onto it
  const land = ringsPath(LAND, BOX.land, J, m), lakes = ringsPath(LAKES, BOX.lakes, J, m);
  // sea + engraved hatching
  x.fillStyle = C.sea; x.fillRect(0, 0, CW, CH);
  x.fillStyle = 'rgba(30,26,20,0.12)'; for (let y = 0; y < CH; y += 7 * u) x.fillRect(0, y, CW, 1.2 * u);
  // water lines: rings that follow the coast, wider apart further out (fewer when zoomed out, and none around specks)
  x.save(); x.lineJoin = 'round'; x.lineCap = 'round';
  const nW = o.waterlines ?? (J.k > 120 ? 6 : J.k > 50 ? 4 : 3), wl = J.k > 120 ? land : ringsPath(LAND, BOX.land, J, m, 60 * u), wg = J.k > 120 ? 1 : 0.7;
  for (let i = nW; i >= 1; i--) {
    const d = (7 + i * 7.5 + i * i * 0.9) * u * wg, lw = 1.4 * u;
    x.strokeStyle = `rgba(30,26,20,${(0.5 * (1 - (i - 1) / (nW + 1))).toFixed(3)})`; x.lineWidth = 2 * d + lw; x.stroke(wl);
    x.strokeStyle = C.sea; x.lineWidth = 2 * d - lw; x.stroke(wl);
  }
  x.restore();
  // land, with paper blotches and a darker band just inside the coast
  x.fillStyle = C.land; x.fill(land, 'evenodd');
  x.save(); x.clip(land, 'evenodd');
  mottle(x, CW, CH, `map${S.key}`, false, 180);
  x.lineJoin = 'round'; for (const [w, a] of [[26, 0.05], [15, 0.07], [7, 0.1]]) { x.strokeStyle = `rgba(80,62,36,${a})`; x.lineWidth = w * u; x.stroke(land); }
  x.restore();
  // lakes
  x.fillStyle = C.sea; x.fill(lakes, 'evenodd'); x.strokeStyle = C.ink; x.lineWidth = 1.2 * u; x.stroke(lakes);
  // rivers: all thin, named ones bolder (and labelled along their course)
  const named = (o.rivers || []).map((n) => String(n).toLowerCase());
  const labelRivers = [];
  x.lineJoin = 'round'; x.lineCap = 'round';
  RIVERS.forEach((rv, i) => {
    if (!hits(BOX.rivers[i], J.vis, 0.5)) return;
    const isN = named.includes(String(rv.n).toLowerCase());
    if (!isN && o.allRivers === false) return;
    x.strokeStyle = isN ? 'rgba(46,52,58,0.95)' : 'rgba(70,74,78,0.55)'; x.lineWidth = (isN ? 3.6 : 1.5) * u;
    x.beginPath(); rv.c.forEach((q, j) => { const [a, b] = J.P(q[0], q[1]); if (j) x.lineTo(a, b); else x.moveTo(a, b); }); x.stroke();
    if (isN) labelRivers.push(rv);
  });
  // coast line
  x.strokeStyle = C.ink; x.lineWidth = 1.8 * u; x.stroke(land);
  // graticule
  const span = J.vis[3] - J.vis[1], step = [0.25, 0.5, 1, 2, 5, 10, 15, 30].find((s) => span / s <= 9) || 30;
  x.strokeStyle = C.grid; x.lineWidth = 1.3 * u;
  for (let lo = Math.ceil(J.vis[0] / step) * step; lo <= J.vis[2]; lo += step) { const a = J.P(lo, J.vis[1]), b = J.P(lo, J.vis[3]); x.beginPath(); x.moveTo(a[0], a[1]); x.lineTo(b[0], b[1]); x.stroke(); }
  for (let la = Math.ceil(J.vis[1] / step) * step; la <= J.vis[3]; la += step) { const a = J.P(J.vis[0], la), b = J.P(J.vis[2], la); x.beginPath(); x.moveTo(a[0], a[1]); x.lineTo(b[0], b[1]); x.stroke(); }
  // place labels: [{ at: [lon, lat], text, size (fraction of the short side, default 0.024), rot (deg), spacing (em), style: 'sea' | 'land' }]
  for (const L of o.labels || []) {
    const [a, b] = J.P(L.at[0], L.at[1]), sea = L.style === 'sea', size = Math.round((L.size ?? (sea ? 0.026 : 0.024)) * Math.min(CW, CH)), sp = (L.spacing ?? (sea ? 0.45 : 0.25)) * size;
    x.save(); x.translate(a, b); x.rotate((L.rot || 0) * DEG); x.font = `${sea ? 300 : 600} ${size}px ${SANS}`; LS(x, sp); x.textAlign = 'center'; x.textBaseline = 'middle';
    const lines = String(L.text).toUpperCase().split('\n');
    lines.forEach((ln, i) => { const yy = (i - (lines.length - 1) / 2) * size * 1.25; if (!sea) { x.lineWidth = size * 0.3; x.strokeStyle = C.land; x.lineJoin = 'round'; x.strokeText(ln, sp / 2, yy); } x.fillStyle = sea ? 'rgba(24,22,18,0.85)' : C.ink; x.fillText(ln, sp / 2, yy); });
    LS(x, 0); x.restore();
  }
  // river names along their course
  if (o.riverLabels !== false) for (const rv of labelRivers) {
    const pts = rv.c.map((q) => J.P(q[0], q[1])).filter((p) => p[0] > CW * (R[0] - 0.02) && p[0] < CW * (R[2] + 0.02) && p[1] > CH * (R[1] - 0.02) && p[1] < CH * (R[3] + 0.02));
    const size = Math.round(0.021 * Math.min(CW, CH)), name = `${String(rv.n).toUpperCase()} R.`;
    textOnPath(x, name, pts, size, `500 ${size}px ${SANS}`, size * 0.16, C.land, 'rgba(30,34,40,0.95)', size * 0.95);
  }
  // neat line: double rule with a chequered band, like an atlas page
  if (o.border !== false) {
    const b = 0.03 * Math.min(CW, CH), bw = 13 * u;
    x.strokeStyle = C.ink; x.lineWidth = 3.5 * u; x.strokeRect(b, b, CW - b * 2, CH - b * 2);
    x.lineWidth = 1.4 * u; x.strokeRect(b + bw, b + bw, CW - (b + bw) * 2, CH - (b + bw) * 2);
    x.fillStyle = C.ink; const seg = 44 * u;
    for (let s = 0, i = 0; s < CW - b * 2; s += seg, i++) if (i % 2) { x.fillRect(b + s, b, Math.min(seg, CW - b * 2 - s), bw); x.fillRect(b + s, CH - b - bw, Math.min(seg, CW - b * 2 - s), bw); }
    for (let s = 0, i = 0; s < CH - b * 2; s += seg, i++) if (i % 2) { x.fillRect(b, b + s, bw, Math.min(seg, CH - b * 2 - s)); x.fillRect(CW - b - bw, b + s, bw, Math.min(seg, CH - b * 2 - s)); }
  }
  // compass rose: where it covers the least land and no pins (or o.compass = [x, y] in frame fractions, or false)
  if (o.compass !== false) {
    const r = (o.compassSize ?? 0.075) * Math.min(CW, CH);
    let pos = Array.isArray(o.compass) ? [o.compass[0] * CW, o.compass[1] * CH] : null;
    if (!pos) {
      const cand = S.wide ? [[0.12, 0.26], [0.88, 0.26], [0.12, 0.62], [0.88, 0.62]] : [[0.2, 0.2], [0.76, 0.2], [0.2, 0.56], [0.74, 0.56]];
      const mk = document.createElement('canvas'), q = 8; mk.width = Math.ceil(CW / q); mk.height = Math.ceil(CH / q);
      const mx = mk.getContext('2d'); mx.fillStyle = '#000'; mx.fillRect(0, 0, mk.width, mk.height); mx.scale(1 / q, 1 / q); mx.fillStyle = '#fff'; mx.fill(land, 'evenodd');
      const D = mx.getImageData(0, 0, mk.width, mk.height).data;
      const keep = [...(o.pins || []).map((p) => J.P(p.at[0], p.at[1])), ...(o.routes || []).flatMap((rt) => rt.path.map((p) => J.P(p[0], p[1])))];
      for (const p of o.pins || []) if (p.label) { const b = pinLabel(x, { ...p, xy: J.P(p.at[0], p.at[1]) }, CW, CH, S).box; for (let s = 0; s <= 1.001; s += 0.125) keep.push([b[0] + b[2] * s, b[1] + b[3] / 2]); }
      let best = null;
      for (const [fx, fy] of cand) {
        const cx = fx * CW, cy = fy * CH; let landN = 0, n = 0;
        for (let yy = -r; yy <= r; yy += q) for (let xx = -r; xx <= r; xx += q) { if (xx * xx + yy * yy > r * r) continue; const px = Math.floor((cx + xx) / q), py = Math.floor((cy + yy) / q); if (px < 0 || py < 0 || px >= mk.width || py >= mk.height) continue; n++; if (D[(py * mk.width + px) * 4] > 127) landN++; }
        const near = keep.some((p) => Math.hypot(p[0] - cx, p[1] - cy) < r * 1.9) ? 10 : 0, score = landN / Math.max(1, n) + near;
        if (!best || score < best.score) best = { score, pos: [cx, cy] };
      }
      pos = best.pos;
    }
    compass(x, pos[0], pos[1], r, C.ink, C.land);
  }
  // cartouche with the title
  if (o.title) {
    const ts = Math.round((S.wide ? 0.06 : 0.05) * Math.min(CW, CH)), cy = CH * (S.wide ? 0.11 : 0.085);
    x.font = `400 ${ts}px ${DECO}`; const tw = x.measureText(o.title).width, sub = o.subtitle ? String(o.subtitle).toUpperCase() : null;
    let sw = 0; const ss = Math.round(ts * 0.36); if (sub) { x.font = `600 ${ss}px ${SANS}`; LS(x, ss * 0.3); sw = x.measureText(sub).width; LS(x, 0); }
    const bw = Math.max(tw, sw) + ts * 1.4, bh = ts * (sub ? 1.95 : 1.45), bx = CW / 2 - bw / 2, by = cy - bh / 2;
    x.save(); x.shadowColor = 'rgba(0,0,0,0.35)'; x.shadowBlur = 14 * u; x.shadowOffsetY = 5 * u; x.fillStyle = '#efe7d2'; x.fillRect(bx, by, bw, bh); x.restore();
    x.strokeStyle = C.ink; x.lineWidth = 3 * u; x.strokeRect(bx, by, bw, bh); x.lineWidth = 1.2 * u; x.strokeRect(bx + 8 * u, by + 8 * u, bw - 16 * u, bh - 16 * u);
    for (const [ex, ey] of [[bx, by], [bx + bw, by], [bx, by + bh], [bx + bw, by + bh]]) { x.beginPath(); x.arc(ex, ey, 12 * u, 0, Math.PI * 2); x.fillStyle = '#efe7d2'; x.fill(); x.stroke(); x.beginPath(); x.arc(ex, ey, 5 * u, 0, Math.PI * 2); x.fillStyle = C.ink; x.fill(); }
    x.fillStyle = C.ink; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = `400 ${ts}px ${DECO}`;
    x.fillText(o.title, CW / 2, sub ? cy - ts * 0.22 : cy + ts * 0.04);
    if (sub) { x.font = `600 ${ss}px ${SANS}`; LS(x, ss * 0.3); x.fillText(sub, CW / 2 + ss * 0.15, cy + ts * 0.55); LS(x, 0); }
  }
}
// label geometry for a pin (shared by the overlay and the compass placement)
function pinLabel(x, p, CW, CH, S) {
  const u = Math.min(CW, CH) / 1080, [cx, cy] = p.xy, size = Math.round((p.size ?? (S.wide ? 0.034 : 0.037)) * Math.min(CW, CH)), sp = size * 0.14;
  const side = p.side || (cx > CW * 0.58 ? 'left' : 'right'), off = 30 * u, txt = String(p.label).toUpperCase();
  x.save(); x.font = `600 ${size}px ${SANS}`; LS(x, sp); const w = x.measureText(txt).width; LS(x, 0); x.restore();
  let tx = cx, ty = cy, align = 'center', bx = cx - w / 2;
  if (side === 'right') { align = 'left'; tx = cx + off; bx = tx; } else if (side === 'left') { align = 'right'; tx = cx - off + sp; bx = tx - w; } else if (side === 'top') { ty = cy - off - size * 0.5; tx = cx + sp / 2; } else { ty = cy + off + size * 0.5; tx = cx + sp / 2; }
  return { txt, size, sp, tx, ty, align, box: [bx, ty - size * 0.6, w, size * 1.2] };
}
// arrowhead at p pointing along angle a
function arrow(x, p, a, len, wid, fill, edge, ew) {
  x.save(); x.translate(p[0], p[1]); x.rotate(a);
  x.beginPath(); x.moveTo(len * 0.55, 0); x.lineTo(-len * 0.45, -wid / 2); x.lineTo(-len * 0.22, 0); x.lineTo(-len * 0.45, wid / 2); x.closePath();
  x.lineJoin = 'round'; x.lineWidth = ew; x.strokeStyle = edge; x.stroke(); x.fillStyle = fill; x.fill(); x.restore();
}
let MCTX = null; const MEASURE = () => MCTX || (MCTX = document.createElement('canvas').getContext('2d'));
function drawOverlay(x, CW, CH, st, routes, pins, S, C) {
  const u = Math.min(CW, CH) / 1080;
  x.lineJoin = 'round'; x.lineCap = 'round';
  routes.forEach((r, i) => {
    const k = st.r[i]; if (k <= 0) return;
    const n = Math.max(1, Math.round(k * r.n)), pts = r.pts.slice(0, n + 1), tip = r.pts[n];
    const core = (r.width ?? 7) * u, edge = core + 7 * u, dash = r.style === 'dash' ? [22 * u, 16 * u] : [];
    for (const [w, c] of [[edge, '#15120e'], [core, '#f6f1e4']]) { x.setLineDash(dash.map((d) => d)); x.lineCap = r.style === 'dash' ? 'butt' : 'round'; x.strokeStyle = c; x.lineWidth = w; x.beginPath(); pts.forEach((p, j) => (j ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1]))); x.stroke(); }
    x.setLineDash([]);
    const a0 = pts[Math.max(0, pts.length - 4)], a1 = pts[pts.length - 1], ang = Math.atan2(a1[1] - a0[1], a1[0] - a0[0]);
    if (r.arrow !== false) arrow(x, tip, ang, 38 * u, 34 * u, '#f6f1e4', '#15120e', 6 * u);
  });
  pins.forEach((p, i) => {
    const k = st.p[i]; if (k < 0) return;
    const [cx, cy] = p.xy, pop = EASE.back(clamp(k / 0.35));
    for (const d of [0, 0.35]) { const q = (k - d) / 0.9; if (q <= 0 || q >= 1) continue; x.beginPath(); x.arc(cx, cy, (14 + 70 * EASE.out(q)) * u, 0, Math.PI * 2); x.strokeStyle = `rgba(21,18,14,${(0.85 * (1 - q)).toFixed(3)})`; x.lineWidth = (5 - 3 * q) * u; x.stroke(); }
    x.beginPath(); x.arc(cx, cy, 17 * u * pop, 0, Math.PI * 2); x.fillStyle = '#15120e'; x.fill();
    x.beginPath(); x.arc(cx, cy, 11 * u * pop, 0, Math.PI * 2); x.fillStyle = '#f6f1e4'; x.fill();
    x.beginPath(); x.arc(cx, cy, 5.5 * u * pop, 0, Math.PI * 2); x.fillStyle = '#15120e'; x.fill();
    if (p.label) {
      const la = clamp((k - 0.12) / 0.25); if (la <= 0) return;
      const G = p.lab || (p.lab = pinLabel(x, p, CW, CH, S));
      x.save(); x.globalAlpha = la; x.font = `600 ${G.size}px ${SANS}`; LS(x, G.sp); x.textBaseline = 'middle'; x.textAlign = G.align;
      x.lineWidth = G.size * 0.36; x.strokeStyle = C.land; x.lineJoin = 'round'; x.strokeText(G.txt, G.tx, G.ty); x.fillStyle = C.ink; x.fillText(G.txt, G.tx, G.ty);
      LS(x, 0); x.restore();
    }
  });
}
// S.map({ bbox: [lon0, lat0, lon1, lat1] | center: [lon, lat] + span: degrees of latitude, region: [x0, y0, x1, y1] (frame fractions the bbox is fitted into),
//         rivers: ['Potomac'] (bold + named), allRivers: true, riverLabels: true, labels: [{ at, text, style: 'sea' | 'land', size, rot, spacing }],
//         routes: [{ path: [[lon, lat], ...], from: word | s, to: word | s, style: 'arrow' | 'dash', curve: 0, width: 7, arrow: true }],
//         pins: [{ at: [lon, lat], label, when (or at2): word | s, side: 'right' | 'left' | 'top' | 'bottom', size }],
//         title, subtitle (cartouche), compass: true | [x, y] | false, border: true, waterlines: 6, push: 0.1, focus: [lon, lat] })
export function map(S, o = {}) {
  S.noSky = true; S.scene.background = new THREE.Color('#0b0a09');
  const SS = o.supersample ?? 1.15, CW = Math.round(S.W * SS), CH = Math.round(S.H * SS);
  const R = o.region || (S.wide ? [0.07, o.title ? 0.2 : 0.11, 0.93, 0.76] : S.W === S.H ? [0.08, o.title ? 0.18 : 0.1, 0.92, 0.7] : [0.08, o.title ? 0.15 : 0.11, 0.84, 0.63]);
  const J = projector(o, R, CW, CH), C = { ...MAPC, ...(o.colors || {}) };
  const tex = clampTex(canvasTex(key('map', S.key, S.format, o.bbox, o.center, o.span, o.region, o.rivers, o.labels, o.title, o.subtitle, o.compass, o.border, o.pins?.map((p) => p.at), o.routes?.map((r) => r.path)), CW, CH, (x) => drawMap(x, CW, CH, J, o, S, R)));
  board(S, tex);
  // routes + pins live on a transparent canvas just above the map; redrawn only when something moves
  const routes = (o.routes || []).map((r) => {
    let pts = r.path.map((q) => J.P(q[0], q[1]));
    if (pts.length === 2 && r.curve) { const [a, b] = pts, mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, dx = b[0] - a[0], dy = b[1] - a[1], c = [mx - dy * r.curve, my + dx * r.curve]; pts = Array.from({ length: 41 }, (_, i) => { const t = i / 40; return [(1 - t) * (1 - t) * a[0] + 2 * (1 - t) * t * c[0] + t * t * b[0], (1 - t) * (1 - t) * a[1] + 2 * (1 - t) * t * c[1] + t * t * b[1]]; }); }
    const { pts: P } = resample(pts, 240);
    return { ...r, pts: P, n: 240, t0: tm(S, r.from, 0.3), t1: tm(S, r.to, S.dur * 0.75) };
  });
  const pins = (o.pins || []).map((p) => ({ ...p, xy: J.P(p.at[0], p.at[1]), t0: tm(S, p.when ?? p.at2 ?? p.t, 0.4) }));
  if (routes.length || pins.length) {
    // the overlay canvas only covers the routes, pins and labels (less to clear and upload each frame)
    const u = Math.min(CW, CH) / 1080, mx = MEASURE(); let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    const grow = (px, py, m) => { x0 = Math.min(x0, px - m); y0 = Math.min(y0, py - m); x1 = Math.max(x1, px + m); y1 = Math.max(y1, py + m); };
    for (const r of routes) for (const p of r.pts) grow(p[0], p[1], 48 * u);
    for (const p of pins) { grow(p.xy[0], p.xy[1], 96 * u); if (p.label) { const b = (p.lab = pinLabel(mx, p, CW, CH, S)).box; grow(b[0], b[1], 16 * u); grow(b[0] + b[2], b[1] + b[3], 16 * u); } }
    x0 = Math.max(0, Math.floor(x0)); y0 = Math.max(0, Math.floor(y0)); x1 = Math.min(CW, Math.ceil(x1)); y1 = Math.min(CH, Math.ceil(y1));
    const ow = Math.max(2, x1 - x0), oh = Math.max(2, y1 - y0), F = _fill(S, 10, 40);
    const ov = live(`map|${S.key}|${S.format}|${x0},${y0},${ow}x${oh}`, ow, oh);
    const om = new THREE.Mesh(new THREE.PlaneGeometry((F.w * ow) / CW, (F.h * oh) / CH), flat('#ffffff', { map: ov.tex, fog: false, transparent: true, depthWrite: false }));
    om.position.set(((x0 + ow / 2) / CW - 0.5) * F.w, (0.5 - (y0 + oh / 2) / CH) * F.h, 0.002); om.renderOrder = 2; S.scene.add(om);
    S.every((t) => {
      const st = { r: routes.map((r) => Math.round(EASE.inOut(clamp((t - r.t0) / Math.max(0.05, r.t1 - r.t0))) * 1000) / 1000), p: pins.map((p) => (t < p.t0 ? -1 : Math.round(Math.min(1.4, t - p.t0) * 100) / 100)) };
      const sig = JSON.stringify(st); if (sig === ov.sig) return;
      ov.x.setTransform(1, 0, 0, 1, 0, 0); ov.x.clearRect(0, 0, ow, oh); ov.x.setTransform(1, 0, 0, 1, -x0, -y0);
      drawOverlay(ov.x, CW, CH, st, routes, pins, S, C); ov.tex.needsUpdate = true; ov.sig = sig;
    });
  }
  const fp = o.focus ? J.P(o.focus[0], o.focus[1]) : [((R[0] + R[2]) / 2) * CW, ((R[1] + R[3]) / 2) * CH];
  pushCam(S, { push: o.push ?? 0.1, focus: [fp[0] / CW, fp[1] / CH] });
  return { project: (lon, lat) => { const [a, b] = J.P(lon, lat); return [a / CW, b / CH]; } };
}

// ---------- globe ----------
function globeTex() {
  return canvasTex('globe|v1', 2048, 1024, (x, w, h) => {
    const u = 1;
    boxes();
    const J = { P: (lon, lat) => [((lon + 180) / 360) * w, ((90 - lat) / 180) * h], vis: [-180, -90, 180, 90] };
    const land = ringsPath(LAND, BOX.land, J, 0), lakes = ringsPath(LAKES, BOX.lakes, J, 0);
    x.fillStyle = '#7f7b70'; x.fillRect(0, 0, w, h);
    x.fillStyle = 'rgba(30,26,20,0.10)'; for (let y = 0; y < h; y += 4) x.fillRect(0, y, w, 1);
    x.lineJoin = 'round';
    for (let i = 3; i >= 1; i--) { const d = i * 3.2 * u; x.strokeStyle = `rgba(30,26,20,${(0.4 * (1 - (i - 1) / 4)).toFixed(3)})`; x.lineWidth = 2 * d + 1; x.stroke(land); x.strokeStyle = '#7f7b70'; x.lineWidth = 2 * d - 1; x.stroke(land); }
    x.fillStyle = '#e0d8c2'; x.fill(land, 'evenodd');
    x.save(); x.clip(land, 'evenodd'); mottle(x, w, h, 'globe', false, 220); for (const [lw, a] of [[9, 0.06], [4, 0.1]]) { x.strokeStyle = `rgba(80,62,36,${a})`; x.lineWidth = lw; x.stroke(land); } x.restore();
    x.fillStyle = '#7f7b70'; x.fill(lakes, 'evenodd');
    x.strokeStyle = '#1b1712'; x.lineWidth = 1.3; x.stroke(land); x.lineWidth = 0.8; x.stroke(lakes);
    x.strokeStyle = 'rgba(27,23,18,0.32)'; x.lineWidth = 1.4;
    for (let lo = -180; lo <= 180; lo += 15) { const X = J.P(lo, 0)[0]; x.beginPath(); x.moveTo(X, 0); x.lineTo(X, h); x.stroke(); }
    for (let la = -75; la <= 75; la += 15) { const Y = J.P(0, la)[1]; x.lineWidth = la === 0 ? 2.6 : 1.4; x.beginPath(); x.moveTo(0, Y); x.lineTo(w, Y); x.stroke(); }
  });
}
const surf = (lon, lat, r) => { const ph = Math.PI + lon * DEG; return new THREE.Vector3(-Math.cos(ph) * Math.cos(lat * DEG) * r, Math.sin(lat * DEG) * r, Math.sin(ph) * Math.cos(lat * DEG) * r); };
// S.globe({ lon: -77, lat: 37 (the point that faces you when it stops), spin: 50 (degrees turned), stop: word | s (default 75% of the shot),
//           tilt: lat, mark: [lon, lat], label: 'WASHINGTON', labelAt: word | s, size: 0.8 (9:16 share of the width), push: 0.06 })
export function globe(S, o = {}) {
  S.noSky = true; S.scene.background = new THREE.Color('#0a0908');
  const lon = o.lon ?? 0, lat = o.lat ?? 20, tilt = (o.tilt ?? lat) * DEG, fov = 30, tanH = Math.tan((fov / 2) * DEG);
  // framing: the globe sits above the subtitle strip
  const dF = S.wide ? o.size ?? 0.62 : ((o.size ?? 0.8) * S.W) / S.H, cyF = S.wide ? 0.42 : 0.37;
  const Hw = 2 / dF, D = Hw / (2 * tanH), gy = (0.5 - cyF) * Hw;
  const tiltG = new THREE.Group(), spinG = new THREE.Group(); tiltG.position.set(0, gy, 0); tiltG.rotation.x = tilt; tiltG.add(spinG); S.scene.add(tiltG);
  const tex = globeTex(); tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.ClampToEdgeWrapping; tex.anisotropy = 8;
  spinG.add(new THREE.Mesh(new THREE.SphereGeometry(1, 128, 80), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9, metalness: 0 })));
  // light: a key from the upper left, a little fill, and a rim glow around the edge
  const sun = new THREE.DirectionalLight('#fff6e6', 2.6); sun.position.set(-3, 3.2, 4); S.scene.add(sun);
  S.scene.add(new THREE.AmbientLight('#ffffff', 0.55));
  const rimMat = (back, kk, p) => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: back ? THREE.BackSide : THREE.FrontSide, uniforms: { k: { value: kk }, p: { value: p } },
    vertexShader: 'varying vec3 vN; varying vec3 vV; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
    fragmentShader: back ? 'uniform float k; uniform float p; varying vec3 vN; varying vec3 vV; void main(){ float d = abs(dot(vN, vV)); float f = pow(smoothstep(0.0, 0.46, d), p) * k; gl_FragColor = vec4(vec3(0.95, 0.92, 0.85) * f, f); }'
      : 'uniform float k; uniform float p; varying vec3 vN; varying vec3 vV; void main(){ float f = pow(1.0 - clamp(dot(vN, vV), 0.0, 1.0), p) * k; gl_FragColor = vec4(vec3(0.95, 0.92, 0.85) * f, f); }' });
  const halo = new THREE.Mesh(new THREE.SphereGeometry(1.1, 64, 40), rimMat(true, 0.55, 2.2)); halo.position.copy(tiltG.position); S.scene.add(halo);
  const rim = new THREE.Mesh(new THREE.SphereGeometry(1.004, 96, 64), rimMat(false, 0.5, 2.8)); tiltG.add(rim);
  // backdrop glow behind the globe
  const bdW = Hw * (S.W / S.H) * 3, bd = new THREE.Mesh(new THREE.PlaneGeometry(bdW, bdW), flat('#ffffff', { map: glowTex('globebd', '#26221e', '#0a0908'), fog: false }));
  bd.position.set(0, gy, -6); S.scene.add(bd);
  // spin: ends with [lon, lat] facing the camera
  const stop = Math.max(0.3, tm(S, o.stop, S.dur * 0.75)), spin = o.spin ?? 50, aEnd = -(Math.PI / 2 + lon * DEG);
  const angAt = (t) => aEnd - spin * DEG * (1 - EASE.out(clamp(t / stop)));
  // marker
  let markG = null;
  if (o.mark) {
    markG = new THREE.Group(); const p = surf(o.mark[0], o.mark[1], 1.002); markG.position.copy(p); markG.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), p.clone().normalize()); spinG.add(markG);
    const dot = (r, c, z) => { const m = new THREE.Mesh(new THREE.CircleGeometry(r, 32), new THREE.MeshBasicMaterial({ color: c, depthWrite: false })); m.position.z = z; markG.add(m); return m; };
    dot(0.034, '#15120e', 0.0); dot(0.022, '#f6f1e4', 0.001); dot(0.011, '#15120e', 0.002);
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.03, 0.038, 48), new THREE.MeshBasicMaterial({ color: '#15120e', transparent: true, depthWrite: false })); ring.position.z = 0.003; markG.add(ring);
    const mAt = tm(S, o.markAt, stop - 0.3);
    S.every((t) => { const k = t - mAt; markG.visible = k >= 0; markG.scale.setScalar(EASE.back(clamp(k / 0.35))); const q = (k % 1.2) / 0.9; ring.visible = k > 0 && q < 1; ring.scale.setScalar(1 + 2.4 * EASE.out(clamp(q))); ring.material.opacity = 0.9 * (1 - clamp(q)); });
    if (o.label) { // place the label above where the marker ends up
      const cam = new THREE.PerspectiveCamera(fov, S.W / S.H, 0.05, 100); const Df = D * (1 - (o.push ?? 0.06)); cam.position.set(0, gy * (o.push ?? 0.06), Df); cam.lookAt(0, gy * (o.push ?? 0.06), Df - 1); cam.updateMatrixWorld();
      spinG.rotation.y = aEnd; tiltG.updateMatrixWorld(true); const wp = new THREE.Vector3(); markG.getWorldPosition(wp); wp.project(cam);
      const sx = clamp((wp.x + 1) / 2, 0.2, 0.8), sy = (1 - wp.y) / 2;
      S.callout(String(o.label), { at: tm(S, o.labelAt, mAt + 0.2), style: 'label', x: sx, y: clamp(sy - (S.wide ? 0.1 : 0.06), 0.12, 0.7), size: o.labelSize });
    }
  }
  S.every((t) => { spinG.rotation.y = angAt(t); });
  const push = o.push ?? 0.06;
  S.cam.fn((t) => { const f = push * (t / S.dur); return { pos: [0, gy * f, D * (1 - f)], look: [0, gy * f, D * (1 - f) - 1], fov }; });
  return tiltG;
}

// ---------- film leader ----------
const LEADER_LAYERS = new Map(); // static under/over layers of the leader, drawn once per size
function drawLeader(x, W, H, n, k, wide, seed) {
  const s = Math.min(W, H) / 1080, cx = W / 2, cy = H * (wide ? 0.45 : 0.38), R1 = (wide ? 0.36 : 0.4) * Math.min(W, H), R2 = R1 * 0.82, ink = '#16130f';
  const lk = `${W}x${H}|${seed}`;
  if (!LEADER_LAYERS.has(lk)) {
    const mk = (draw) => { const c = document.createElement('canvas'); c.width = W; c.height = H; draw(c.getContext('2d')); return c; };
    const under = mk((g) => { g.fillStyle = '#bdb7a9'; g.fillRect(0, 0, W, H); mottle(g, W, H, `leader${seed}`, false, 80); });
    const over = mk((g) => {
      g.strokeStyle = ink; g.lineWidth = 2.2 * s; g.beginPath(); g.moveTo(0, cy); g.lineTo(W, cy); g.moveTo(cx, 0); g.lineTo(cx, H); g.stroke();
      g.lineWidth = 7 * s; g.beginPath(); g.arc(cx, cy, R1, 0, Math.PI * 2); g.stroke();
      g.lineWidth = 3 * s; g.beginPath(); g.arc(cx, cy, R2, 0, Math.PI * 2); g.stroke();
      for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; g.beginPath(); g.moveTo(cx + Math.cos(a) * R1, cy + Math.sin(a) * R1); g.lineTo(cx + Math.cos(a) * (R1 + 26 * s), cy + Math.sin(a) * (R1 + 26 * s)); g.stroke(); }
      const b = 40 * s; g.strokeRect(b, b, W - b * 2, H - b * 2);
      g.fillStyle = '#d9d3c4'; g.beginPath(); g.arc(cx, cy, R2 * 0.72, 0, Math.PI * 2); g.fill(); g.stroke();
    });
    LEADER_LAYERS.set(lk, { under, over });
  }
  const Lr = LEADER_LAYERS.get(lk);
  x.drawImage(Lr.under, 0, 0);
  // the sweep: the part of the dial already passed is darker
  const a0 = -Math.PI / 2, a1 = a0 + k * Math.PI * 2;
  x.beginPath(); x.moveTo(cx, cy); x.arc(cx, cy, R1, a0, a1); x.closePath(); x.fillStyle = '#8a8477'; x.fill();
  x.strokeStyle = ink; x.lineWidth = 3 * s; x.beginPath(); x.moveTo(cx, cy); x.lineTo(cx + Math.cos(a1) * R1, cy + Math.sin(a1) * R1); x.stroke();
  x.drawImage(Lr.over, 0, 0);
  // the number
  x.fillStyle = ink; x.font = `700 ${Math.round(R2 * 1.05)}px ${SANS}`; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText(String(n), cx, cy + R2 * 0.04);
}
// S.leader({ from: 3, per: seconds per number (default: the shot split evenly) }): a countdown leader for long-form intros
export function leader(S, o = {}) {
  S.noSky = true; S.scene.background = new THREE.Color('#000000');
  const from = Math.max(1, Math.round(o.from ?? 3)), per = o.per ?? S.dur / from;
  const L = live(`leader|${S.key}|${S.format}`, S.W, S.H);
  board(S, L.tex);
  S.every((t) => {
    const i = Math.min(from - 1, Math.floor(t / per)), n = from - i, q = Math.round(clamp((t - i * per) / per) * 400), sig = `${n}|${q}`;
    if (sig === L.sig) return; drawLeader(L.x, S.W, S.H, n, q / 400, S.wide, S.key); L.tex.needsUpdate = true; L.sig = sig; // drawn from the signature only, so frame order never matters
  });
  S.cam.set({ pos: [0, 0, 10], look: [0, 0, 0], fov: 40 });
}
