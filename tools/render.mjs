#!/usr/bin/env node
// silver-reel renderer: still frames, checks and the final export, all through headless Chromium (GPU when available).
//   node tools/render.mjs still  <piece> <t1,t2,..> <out.png> [--format 9:16|16:9] [--scale 0.4]
//   node tools/render.mjs check  <piece> [--format F]
//   node tools/render.mjs export <piece> [out.mp4] [--format F] [--workers 3] [--keep-frames] [--png]
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { serve } from './server.mjs';

const SKILL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(path.join(SKILL, 'package.json'));
const { chromium } = require('playwright');
const GPU_ARGS = process.platform === 'win32' ? ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist']
  : process.platform === 'darwin' ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] : ['--use-angle=vulkan', '--enable-features=Vulkan', '--enable-gpu', '--ignore-gpu-blocklist'];

const argv = process.argv.slice(2), cmd = argv[0];
const opt = (k, d) => { const i = argv.indexOf('--' + k); return i >= 0 ? argv[i + 1] : d; };
const flag = (k) => argv.includes('--' + k);
const VALUED = new Set(['--format', '--scale', '--workers']);
const pos = []; for (let i = 0; i < argv.length; i++) { if (VALUED.has(argv[i])) { i++; continue; } if (!argv[i].startsWith('--')) pos.push(argv[i]); }
const PIECE_DIR = path.resolve(pos[1] || '.');
if (!fs.existsSync(path.join(PIECE_DIR, 'piece.json'))) { console.error(`no piece.json in ${PIECE_DIR}`); process.exit(2); }
const PIECE = JSON.parse(fs.readFileSync(path.join(PIECE_DIR, 'piece.json'), 'utf8'));
const FORMAT = opt('format', (PIECE.formats || ['9:16'])[0]);

async function open(srv, browser, w = 1080, h = 1920) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log(`  [page ${m.type()}] ${m.text()}`); });
  page.on('pageerror', (e) => console.log('  [page error]', e.message));
  await page.goto(`http://127.0.0.1:${srv.port}/engine/page.html?export=1&format=${encodeURIComponent(FORMAT)}`);
  await page.waitForFunction(() => window.READY || window.LOAD_ERROR, null, { timeout: 120000 });
  const err = await page.evaluate(() => window.LOAD_ERROR || null);
  if (err) throw new Error('page failed to load: ' + err);
  return page;
}
async function start() {
  const srv = await serve({ '/engine/': path.join(SKILL, 'engine'), '/three/': path.join(SKILL, 'node_modules', 'three'), '/piece/': PIECE_DIR });
  const browser = await chromium.launch({ args: flag('no-gpu') ? [] : GPU_ARGS });
  return { srv, browser, done: async () => { await browser.close(); await srv.close(); } };
}
async function gpuName(page) { return page.evaluate(() => { const gl = document.createElement('canvas').getContext('webgl2'); if (!gl) return 'none'; const e = gl.getExtension('WEBGL_debug_renderer_info'); return String(e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)); }); }
const frameB64 = (page, t, type = 'image/png', q = 0.95) => page.evaluate(([tt, ty, qq]) => { window.renderFrame(tt); return document.getElementById('c').toDataURL(ty, qq).split(',')[1]; }, [t, type, q]);

if (cmd === 'still') {
  // times: '1,3.5,7' or 'shots' (the middle of every shot); --cols N wraps the sheet into a grid
  const spec = String(pos[2] || '1'); const outPng = path.resolve(pos[3] || path.join(PIECE_DIR, 'look.png')), scale = Number(opt('scale', '0.4')), cols0 = Number(opt('cols', '0'));
  const E = await start();
  const page = await open(E.srv, E.browser);
  const meta = await page.evaluate(() => window.TIMELINE);
  console.log(`gpu: ${await gpuName(page)} | ${meta.width}x${meta.height} ${meta.duration.toFixed(2)}s, ${meta.shots.length} shots`);
  const times = spec === 'shots' ? meta.shots.map((s) => +(s.t0 + (s.t1 - s.t0) * 0.6).toFixed(2)) : spec.split(',').map(Number);
  const labels = times.map((t) => { const s = meta.shots.filter((q) => q.t0 <= t).pop(); return `${t.toFixed(2)}s ${s ? s.key : ''}`; });
  const cols = cols0 || times.length;
  const b64 = await page.evaluate(async ([ts, sc, cols, labels]) => {
    const src = document.getElementById('c'), w = Math.round(src.width * sc), h = Math.round(src.height * sc), pad = 8, rows = Math.ceil(ts.length / cols);
    const strip = document.createElement('canvas'); strip.width = cols * (w + pad) + pad; strip.height = rows * (h + pad + 34) + pad; const x = strip.getContext('2d');
    x.fillStyle = '#fff'; x.fillRect(0, 0, strip.width, strip.height); x.font = '600 20px Arial'; x.fillStyle = '#222';
    ts.forEach((t, i) => { const cx = pad + (i % cols) * (w + pad), cy = pad + Math.floor(i / cols) * (h + pad + 34); window.renderFrame(t); x.drawImage(src, cx, cy, w, h); x.fillText(labels[i], cx + 4, cy + h + 24); });
    return strip.toDataURL('image/png').split(',')[1];
  }, [times, scale, cols, labels]);
  fs.writeFileSync(outPng, Buffer.from(b64, 'base64'));
  console.log('wrote', outPng);
  await E.done();
} else if (cmd === 'check') {
  const E = await start();
  const page = await open(E.srv, E.browser);
  const meta = await page.evaluate(() => window.TIMELINE);
  const W = meta.width, H = meta.height, wide = W > H, issues = [];
  console.log(`gpu: ${await gpuName(page)} | ${W}x${H} ${meta.duration.toFixed(2)}s, ${meta.shots.length} shots, ${meta.chunks} caption chunks${meta.estimated ? ' (voice ESTIMATED: run voice first)' : ''}`);
  for (const s of meta.shots) if (!s.hasScene) issues.push(`shot "${s.key}" has no scene (default used)`);
  // safe zones: Shorts UI covers the right ~12% and the bottom ~20% of a 9:16 frame
  // 9:16: the Shorts buttons sit on the right of the lower half, the title/description over the bottom fifth
  const safe = wide ? { x0: W * 0.05, x1: W * 0.95, y0: H * 0.05, y1: H * 0.95 } : { x0: W * 0.05, x1: W * 0.95, xLow: W * 0.86, yLow: H * 0.45, y0: H * 0.08, y1: H * 0.8 };
  let n = 0;
  for (let t = 0.05; t < meta.duration; t += 0.25) {
    const boxes = await page.evaluate((tt) => window.textBoxes(tt), t); n++;
    for (const b of boxes) {
      const x1 = safe.xLow && b.y + b.h > safe.yLow ? safe.xLow : safe.x1;
      if (b.x < safe.x0 || b.x + b.w > x1 || b.y < safe.y0 || b.y + b.h > safe.y1) issues.push(`${t.toFixed(2)}s ${b.kind} "${b.text}" outside the safe zone`);
    }
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) { const a = boxes[i], b = boxes[j]; if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h) issues.push(`${t.toFixed(2)}s "${a.text}" overlaps "${b.text}"`); }
  }
  // determinism: the same frames rendered in a fresh page must hash the same
  const probe = [0.5, meta.duration * 0.37, meta.duration * 0.71].map((t) => Math.min(meta.duration - 0.05, t));
  const h1 = [], h2 = [];
  // compare block averages of the pixels: PNG bytes can differ for identical pixels, and canvas text shadows can wobble by 1/255
  const sig = (p, t) => p.evaluate((tt) => { window.renderFrame(tt); const c = document.getElementById('c'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, B = 24, out = []; for (let by = 0; by < c.height; by += B) for (let bx = 0; bx < c.width; bx += B) { let s = 0, n = 0; for (let y = by; y < Math.min(by + B, c.height); y += 2) for (let x = bx; x < Math.min(bx + B, c.width); x += 2) { const i = (y * c.width + x) * 4; s += d[i] + d[i + 1] + d[i + 2]; n += 3; } out.push(s / n); } return out; }, t);
  for (const t of probe) h1.push(await sig(page, t));
  const page2 = await open(E.srv, E.browser);
  for (const t of [...probe].reverse()) h2.unshift(await sig(page2, t));
  let worst = 0; h1.forEach((a, i) => a.forEach((v, j) => { worst = Math.max(worst, Math.abs(v - h2[i][j])); }));
  const det = worst < 0.75;
  const uniq = [...new Set(issues)];
  console.log(`text: ${uniq.length ? 'FAIL' : 'PASS'} (${n} samples)`);
  for (const u of uniq.slice(0, 20)) console.log('  -', u);
  if (uniq.length > 20) console.log(`  ... ${uniq.length - 20} more`);
  console.log(`deterministic: ${det} (largest block difference ${worst.toFixed(3)}/255)`);
  await E.done();
  process.exit(uniq.length || !det ? 1 : 0);
} else if (cmd === 'export') {
  const outMp4 = pos[2] ? path.resolve(pos[2]) : null, workers = Number(opt('workers', '3')), png = flag('png');
  const RENDERS = path.join(PIECE_DIR, 'renders'), FR = path.join(PIECE_DIR, `frames-${FORMAT.replace(':', 'x')}`);
  fs.mkdirSync(RENDERS, { recursive: true }); fs.rmSync(FR, { recursive: true, force: true }); fs.mkdirSync(FR, { recursive: true });
  const E = await start();
  const first = await open(E.srv, E.browser);
  const meta = await first.evaluate(() => window.TIMELINE);
  console.log(`gpu: ${await gpuName(first)} | ${meta.width}x${meta.height}, ${meta.frames} frames @ ${meta.fps}fps (${meta.duration.toFixed(2)}s)${meta.estimated ? ' WARNING: voice estimated' : ''}`);
  const pages = [first]; for (let i = 1; i < workers; i++) pages.push(await open(E.srv, E.browser));
  const t0 = Date.now(), N = meta.frames, per = Math.ceil(N / workers); let done = 0;
  const ext = png ? 'png' : 'jpg', type = png ? 'image/png' : 'image/jpeg';
  await Promise.all(pages.map(async (page, w) => {
    for (let i = w * per; i < Math.min(N, (w + 1) * per); i++) { // contiguous chunks: each worker rebuilds a shot only once
      const b64 = await frameB64(page, i / meta.fps, type, 0.96);
      fs.writeFileSync(path.join(FR, `f${String(i).padStart(5, '0')}.${ext}`), Buffer.from(b64, 'base64'));
      if (++done % 60 === 0) console.log(`  ${done}/${N} frames, ${((Date.now() - t0) / done).toFixed(0)} ms/frame`);
    }
  }));
  console.log(`frames written in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  // audio: score from the page, voice over it (ducked), loudness to -14 LUFS
  const wav = path.join(RENDERS, 'audio.wav'), score = path.join(RENDERS, 'score.wav'), voice = path.join(PIECE_DIR, 'voice', 'voice.wav');
  const sb64 = flag('no-audio') ? null : await first.evaluate(async () => await window.renderAudioWav());
  if (sb64) fs.writeFileSync(score, Buffer.from(sb64, 'base64'));
  const srt = await first.evaluate(() => window.captionsSrt());
  await E.done();
  const dur = (N / meta.fps).toFixed(3), mus = PIECE.musicDb ?? -19; // the march is busy: keep it well under the announcer
  // the announcer: a 1940s optical-sound voice (band-limited, a little presence and room), still clear for subtitles and whisper
  const VFX = PIECE.voiceFx === false ? '' : (PIECE.voiceFx || 'highpass=f=150,lowpass=f=7000,equalizer=f=2500:t=q:w=1.1:g=3,acompressor=threshold=0.12:ratio=3:attack=6:release=120:makeup=1.5,aecho=0.85:0.5:24:0.08') + ',';
  let args;
  if (fs.existsSync(voice) && sb64) args = ['-i', score, '-i', voice, '-filter_complex', `[1:a]aresample=48000,${VFX}aformat=channel_layouts=stereo,apad,asplit=2[v][k];[0:a]aresample=48000,aformat=channel_layouts=stereo,volume=${mus}dB[s];[s][k]sidechaincompress=threshold=0.03:ratio=4:attack=30:release=500[d];[d][v]amix=inputs=2:normalize=0:duration=first,loudnorm=I=-14:TP=-1.5:LRA=11[o]`, '-map', '[o]'];
  else if (fs.existsSync(voice)) args = ['-i', voice, '-af', `aresample=48000,${VFX}aformat=channel_layouts=stereo,apad,loudnorm=I=-14:TP=-1.5:LRA=11`];
  else if (sb64) args = ['-i', score, '-af', 'loudnorm=I=-14:TP=-1.5:LRA=11'];
  if (args) { const r = spawnSync('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', ...args, '-ar', '48000', '-t', dur, wav], { stdio: 'inherit' }); if (r.status !== 0) { console.error('audio mix failed'); process.exit(1); } }
  const final = path.join(RENDERS, `final-${FORMAT.replace(':', 'x')}.mp4`);
  const vargs = ['-y', '-hide_banner', '-loglevel', 'error', '-framerate', String(meta.fps), '-i', path.join(FR, `f%05d.${ext}`), ...(args ? ['-i', wav, '-map', '0:v:0', '-map', '1:a:0', '-c:a', 'aac', '-b:a', '192k'] : []), '-c:v', 'libx264', '-preset', 'medium', '-crf', String(PIECE.crf ?? 23), '-pix_fmt', 'yuv420p', '-r', String(meta.fps), '-frames:v', String(N), '-movflags', '+faststart', final];
  const r = spawnSync('ffmpeg', vargs, { stdio: 'inherit' });
  if (r.status !== 0) { console.error('ffmpeg encode failed'); process.exit(1); }
  fs.writeFileSync(path.join(RENDERS, 'captions.srt'), srt);
  if (!flag('keep-frames')) fs.rmSync(FR, { recursive: true, force: true });
  const lufs = spawnSync('ffmpeg', ['-nostats', '-i', final, '-af', 'ebur128=framelog=quiet', '-f', 'null', '-'], { encoding: 'utf8' });
  const I = /I:\s+(-?[\d.]+) LUFS/.exec(lufs.stderr || '');
  console.log(`wrote ${final} (${(fs.statSync(final).size / 1e6).toFixed(1)} MB${I ? `, ${I[1]} LUFS` : ''}) + captions.srt in ${((Date.now() - t0) / 1000).toFixed(0)}s`);
  if (outMp4) { fs.copyFileSync(final, outMp4); fs.copyFileSync(path.join(RENDERS, 'captions.srt'), outMp4.replace(/\.mp4$/i, '.srt')); console.log('->', outMp4); }
} else {
  console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(1, 5).join('\n'));
}
