// silver-reel overlay: typewriter subtitles on a strip of telegram paper, and art deco title callouts.
// Drawn on the 2D canvas after the film pass, so the words stay sharp and readable over the grain.
import { clamp, RNG, EASE } from './core.js';

const norm = (w) => w.toLowerCase().replace(/[^a-z0-9']/g, '');
// group the voice's words into short phrases that break after punctuation
export function buildChunks(voice, opts = {}) {
  const maxW = opts.maxWords ?? 4, maxC = opts.maxChars ?? 24, out = [];
  if (!voice) return out;
  for (const L of voice.lines) {
    let cur = [];
    const flush = () => { if (cur.length) out.push({ text: cur.map((w) => w.w).join(' '), words: cur.slice(), t0: cur[0].t0, t1: cur[cur.length - 1].t1, line: L.id }); cur = []; };
    for (const w of L.words) {
      const next = [...cur, w], chars = next.map((x) => x.w).join(' ').length;
      if (cur.length && (next.length > maxW || chars > maxC)) flush();
      cur.push(w);
      if (/[.,!?;:]$/.test(w.w)) flush();
    }
    flush();
  }
  // each phrase stays up until the next one starts (or 0.4 s after it ends at a pause)
  for (let i = 0; i < out.length; i++) { const nx = out[i + 1]; out[i].hide = nx ? Math.min(nx.t0, Math.max(out[i].t1 + 0.4, nx.t0 - 0.02)) : out[i].t1 + 0.7; }
  return out;
}

export function makeOverlay(W, H, PIECE) {
  const wide = W > H;
  // style: 'tape' (dark type on a paper strip, default) or 'plain' (light type with a dark edge)
  const C = { style: 'tape', size: wide ? 0.05 : 0.052, y: wide ? 0.86 : 0.715, x: wide ? 0.5 : 0.455, maxW: wide ? 0.62 : 0.76, ...(PIECE.captions || {}) };
  const TYPE = 'ReelType', DECO = 'ReelDisplay', SANS = 'ReelSans';
  // paper strip texture (seeded once): fibres + a soft edge
  const paper = document.createElement('canvas'); paper.width = 1024; paper.height = 160;
  {
    const g = paper.getContext('2d'), R = RNG('tape');
    g.fillStyle = '#efe6cf'; g.fillRect(0, 0, 1024, 160);
    for (let i = 0; i < 900; i++) { g.globalAlpha = R.r(0.03, 0.09); g.fillStyle = R.f() < 0.5 ? '#b8a982' : '#fffaf0'; g.fillRect(R.f() * 1024, R.f() * 160, R.r(1, 9), R.r(0.6, 1.6)); }
    g.globalAlpha = 1;
    const gr = g.createLinearGradient(0, 0, 0, 160); gr.addColorStop(0, 'rgba(120,100,60,0.18)'); gr.addColorStop(0.12, 'rgba(0,0,0,0)'); gr.addColorStop(0.88, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(120,100,60,0.22)'); g.fillStyle = gr; g.fillRect(0, 0, 1024, 160);
  }
  function fit(x, str, size, maxW, font = TYPE, weight = 400) { let s = size; x.font = `${weight} ${s}px ${font}`; while (x.measureText(str).width > maxW && s > 10) { s -= 2; x.font = `${weight} ${s}px ${font}`; } return s; }
  // layout of the subtitle for a phrase: size, strip rectangle, and where each word sits
  function layout(x, ch) {
    const s0 = Math.round(Math.min(W, H) * C.size * (wide ? 1.0 : 1.0)), maxW = W * C.maxW;
    const size = fit(x, ch.text, s0, maxW - s0 * 1.2);
    x.font = `400 ${size}px ${TYPE}`;
    const tw = x.measureText(ch.text).width, padX = size * 0.6, padY = size * 0.34;
    const w = tw + padX * 2, h = size * 1.08 + padY * 2, cx = W * C.x, cy = H * C.y;
    return { size, tw, w, h, x: cx - w / 2, y: cy - h / 2, cx, cy, padX };
  }
  // jagged torn end for the paper strip
  function tornRect(x, L, seed) {
    const R = RNG('torn', seed); x.beginPath(); x.moveTo(L.x, L.y);
    const steps = 7; x.lineTo(L.x + L.w, L.y);
    for (let i = 1; i <= steps; i++) x.lineTo(L.x + L.w + R.r(-1, 1) * L.h * 0.08, L.y + (L.h * i) / steps);
    x.lineTo(L.x, L.y + L.h);
    for (let i = steps - 1; i >= 0; i--) x.lineTo(L.x + R.r(-1, 1) * L.h * 0.08, L.y + (L.h * i) / steps);
    x.closePath();
  }
  function textBlock(x, str, cx, cy, size, { color = '#f6efdc', stroke = 'rgba(10,8,6,0.85)', sw = 0.08, font = DECO, weight = 400, shadow = 0.25, scale = 1, alpha = 1, track = 0.02 } = {}) {
    x.save(); x.globalAlpha = alpha; x.translate(cx, cy); x.scale(scale, scale);
    x.font = `${weight} ${size}px ${font}, Georgia, serif`; x.textAlign = 'center'; x.textBaseline = 'middle';
    if ('letterSpacing' in x) x.letterSpacing = `${Math.round(size * track)}px`;
    if (shadow) { x.shadowColor = 'rgba(0,0,0,0.6)'; x.shadowBlur = size * shadow; x.shadowOffsetY = size * 0.05; }
    if (sw > 0) { x.lineJoin = 'round'; x.miterLimit = 2; x.lineWidth = size * sw; x.strokeStyle = stroke; x.strokeText(str, 0, 0); x.shadowColor = 'transparent'; }
    x.fillStyle = color; x.fillText(str, 0, 0);
    x.restore();
  }
  // callout geometry, shared by drawing and the check step
  function calloutBox(x, c) {
    const style = c.style || 'title', font = style === 'label' ? SANS : DECO, weight = style === 'label' ? 600 : 400;
    const pos = c.pos || 'upper', cy = c.y != null ? H * c.y : pos === 'center' ? H * 0.47 : pos === 'lower' ? H * 0.6 : H * (wide ? 0.22 : 0.3);
    const s0 = Math.round(Math.min(W, H) * (c.size ?? (style === 'label' ? 0.06 : 0.12)) * (wide ? 1.15 : 1));
    const str = style === 'label' ? c.text.toUpperCase() : c.text, track = style === 'label' ? 0.12 : 0.02;
    const cx = c.x != null ? W * c.x : W / 2;
    // shrink to fit the safe zone where it sits (9:16: the Shorts buttons cover the right side below 0.45 H)
    const low = !wide && H > W && cy + s0 * 0.62 > H * 0.45;
    const avail = Math.min(W * 0.8, 2 * Math.min(cx - W * 0.06, (low ? W * 0.85 : W * 0.94) - cx));
    let size = s0, w = 0;
    for (;;) { x.font = `${weight} ${size}px ${font}`; if ('letterSpacing' in x) x.letterSpacing = `${Math.round(size * track)}px`; w = x.measureText(str).width + size * 0.3; if (w <= avail || size <= 12) break; size -= 2; }
    if ('letterSpacing' in x) x.letterSpacing = '0px';
    return { str, size, font, weight, style, cx, cy, x: cx - w / 2, y: cy - size * 0.62, w, h: size * 1.24 };
  }
  return {
    C, fit, textBlock,
    captions(x, t, chunks) {
      if (PIECE.captions === false) return;
      const ch = chunks.find((c) => t >= c.t0 - 0.03 && t < c.hide);
      if (!ch) return;
      const L = layout(x, ch), seed = `${ch.t0.toFixed(2)}`, R = RNG('cap', seed);
      const k = EASE.out(clamp((t - ch.t0 + 0.03) / 0.12));
      x.save();
      x.translate(L.cx, L.cy); x.rotate(C.style === 'tape' ? R.r(-0.012, 0.012) : 0); x.translate(-L.cx, -L.cy);
      x.globalAlpha = k;
      if (C.style === 'tape') {
        x.save(); x.shadowColor = 'rgba(0,0,0,0.55)'; x.shadowBlur = L.size * 0.35; x.shadowOffsetY = L.size * 0.08;
        tornRect(x, L, seed); x.fillStyle = '#efe6cf'; x.fill(); x.restore();
        x.save(); tornRect(x, L, seed); x.clip(); x.drawImage(paper, L.x, L.y, L.w, L.h); x.restore();
      }
      // typewriter: each word's letters appear while it is spoken
      x.font = `400 ${L.size}px ${TYPE}`; x.textBaseline = 'middle'; x.textAlign = 'left';
      let px = L.cx - L.tw / 2, lastX = px; const py = L.cy + L.size * 0.04;
      for (let i = 0; i < ch.words.length; i++) {
        const w = ch.words[i], str = (i ? ' ' : '') + w.w, full = x.measureText(str).width;
        const span = Math.max(0.08, Math.min(0.24, (w.t1 - w.t0) * 0.8)), n = str.length;
        const shown = t >= w.t0 ? Math.min(n, Math.ceil(((t - w.t0) / span) * n) + (i ? 1 : 0)) : 0;
        if (shown > 0) {
          const part = str.slice(0, shown), jit = RNG('ink', seed, i);
          if (C.style === 'tape') { x.fillStyle = '#17120c'; x.globalAlpha = k * (0.88 + jit.f() * 0.12); }
          else { x.lineWidth = L.size * 0.16; x.strokeStyle = 'rgba(8,6,4,0.9)'; x.lineJoin = 'round'; x.strokeText(part, px, py); x.fillStyle = '#f6efdc'; }
          x.fillText(part, px, py + (jit.f() - 0.5) * L.size * 0.04);
          x.globalAlpha = k;
          lastX = px + x.measureText(part).width;
        }
        px += full;
      }
      // the carriage: a small bar right after the last typed letter while typing
      const typing = ch.words.some((w) => t >= w.t0 && t < w.t0 + 0.24);
      if (typing) { x.fillStyle = C.style === 'tape' ? 'rgba(23,18,12,0.7)' : 'rgba(246,239,220,0.8)'; x.fillRect(lastX + L.size * 0.06, py + L.size * 0.32, L.size * 0.42, L.size * 0.07); }
      x.restore();
    },
    // callouts: [{ text, t0, t1, pos, y, x, size, style }] in global seconds. Titles flicker a little with the print.
    callouts(x, t, list, frame = 0) {
      for (const c of list) {
        if (t < c.t0 || t >= c.t1) continue;
        const B = calloutBox(x, c), k = clamp((t - c.t0) / 0.3), outK = clamp((c.t1 - t) / 0.18);
        const J = RNG('cw', frame, c.text), fl = 0.9 + J.f() * 0.1, wx = (J.f() - 0.5) * B.size * 0.02, wy = (J.f() - 0.5) * B.size * 0.03;
        textBlock(x, B.str, B.cx + wx, B.cy + wy, B.size, { font: B.font, weight: B.weight, color: c.color || '#f6efdc', stroke: 'rgba(10,8,6,0.85)', sw: B.style === 'label' ? 0.1 : 0.07, shadow: 0.3, scale: 1.12 - 0.12 * EASE.out(k), alpha: Math.min(1, k * 2.5) * outK * fl, track: B.style === 'label' ? 0.12 : 0.02 });
      }
    },
    // rectangles for the check step
    boxes(x, t, chunks, list) {
      const out = [];
      const ch = chunks.find((c) => t >= c.t0 - 0.03 && t < c.hide);
      if (ch && PIECE.captions !== false) { const L = layout(x, ch); out.push({ kind: 'caption', text: ch.text, x: L.x - L.h * 0.08, y: L.y, w: L.w + L.h * 0.16, h: L.h }); }
      for (const c of list) if (t >= c.t0 && t < c.t1) { const B = calloutBox(x, c); out.push({ kind: 'callout', text: c.text, x: B.x, y: B.y, w: B.w, h: B.h }); }
      return out;
    },
  };
}

// SRT cues from the voice words: phrases up to ~42 characters / 7 words, broken at punctuation
export function srtFromVoice(voice) {
  const cues = []; if (!voice) return '';
  for (const L of voice.lines) {
    let cur = [];
    const flush = () => { if (cur.length) cues.push({ t0: cur[0].t0, t1: cur[cur.length - 1].t1, text: cur.map((w) => w.w).join(' ') }); cur = []; };
    for (const w of L.words) { const next = [...cur, w].map((q) => q.w).join(' '); if (cur.length && (next.length > 42 || cur.length >= 7)) flush(); cur.push(w); if (/[.!?;:]$/.test(w.w) || (/,$/.test(w.w) && cur.length >= 4)) flush(); }
    flush();
  }
  const ts = (s) => { const ms = Math.max(0, Math.round(s * 1000)), h = Math.floor(ms / 3600000), m = Math.floor(ms / 60000) % 60, sec = Math.floor(ms / 1000) % 60; return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')},${String(ms % 1000).padStart(3, '0')}`; };
  for (let i = 0; i < cues.length; i++) { const nx = cues[i + 1]; cues[i].end = Math.max(cues[i].t1 + 0.15, cues[i].t0 + 0.6); if (nx) cues[i].end = Math.min(cues[i].end, nx.t0 - 0.02); }
  return cues.map((c, i) => `${i + 1}\n${ts(c.t0)} --> ${ts(c.end)}\n${c.text}\n`).join('\n');
}
export { norm };
