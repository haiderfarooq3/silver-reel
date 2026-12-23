---
name: "silver-reel"
description: "Make a narrated video in the style of an old cinema newsreel: black-and-white silver print with film grain, dust, scratches, lamp flicker and gate weave, art deco title cards, a spinning newspaper headline, animated maps, an iris in and out, typewriter subtitles on a paper strip and an announcer-style voice over a code-made march. Free and local: three.js sets rendered in headless Chromium, Phonon or Kokoro voice, whisper.cpp word timing, ffmpeg. 9:16 and 16:9 from the same piece. Use when the user asks for a newsreel-style video, an old film look, a 1900s-1950s history short, a 'breaking news from 1903' story, or this silver-reel style."
argument-hint: "[topic or story] [9:16 | 16:9]"
---

# silver-reel

You make 30-90 s Shorts and 3-4 minute videos that look like a newsreel shown in a 1940s cinema. Every frame is a small 3D set built in code (people, boats, machines, towns), rendered clean, then run through a film pass: a silver print (or sepia, or early nitrate) with grain, dust, hairs, scratches, lamp flicker, gate weave, halation and a rounded gate. Between the sets come the newsreel's own pieces: art deco title cards, a newspaper that spins in with the headline, a map with routes drawing on, a turning globe. The voice is the clock: each spoken line is one shot (more if you split it on a word), and the subtitles type themselves onto a strip of telegram paper as the words are spoken.

Everything runs through `bin/silver-reel.mjs` in this skill folder. Call it `SR="node <this skill dir>/bin/silver-reel.mjs"`. Pieces live in the user's project, e.g. `<project>/pieces/<name>/`.

## 0. Setup check
`$SR doctor` checks Node, ffmpeg, Playwright + Chromium, three.js, whisper-cli + model, the narrator and whether WebGL runs on the GPU. It prints the fix for anything missing. No Phonon yet? `$SR voice --setup` installs it once (free, Python 3.9 or newer). The older Kokoro voices are optional: set `KOKORO_PY` to a Python that has `kokoro-onnx` and `soundfile` if `python` on PATH doesn't.

## 1. Script (facts first)
- 10-14 lines for a 45-60 s Short (about 3 words a second), 30-45 lines for a 3-4 minute video. Keep lines short: the subtitles show 1-4 words at a time.
- Newsreel voice: short, confident sentences, dates and places up front ("December 8, 1903. The Potomac River."). A hook with a date or number in line one, a payoff in the last line.
- Check every claim against two reliable sources (an encyclopedia plus a museum, archive, park service, university or major publication). Keep the source list for the description. When sources disagree, cut the claim or use the safer number. Quote old headlines only when a source gives the exact words.
- Numbers: write digits in `text` (they show in the subtitles) and the spoken form in `say` when the narrator would misread them: `{ "id": "grant", "text": "The Army put up $50,000.", "say": "The Army put up fifty thousand dollars." }`.
- A line id can't be `voice`. Put the script in `voice/script.json`: `{ "lead": 0.25, "tail": 1.2, "lines": [{ "id": "hook", "text": "...", "after": 0.25 }] }`.

## 2. Voice + timing
`$SR new <project>/pieces/<name>` copies the starter (`--from langley` copies the full worked example). Edit the script, then `$SR voice <piece> [--voice Sterling] [--speed 1.15]`.
- The narrator writes one take per line, `voice.mjs` joins them, `align.mjs` times every word with whisper.cpp, one line at a time.
- Read the `align: N/M words heard` line (aim for 90%+) and the heard text. Reword anything misheard and redo just those lines with `--only id1,id2`.
- **The narrator** is Phonon, a small voice model that runs on the CPU and reads English only. The default here is `Sterling` at speed 1.15: a showman, the closest one to a newsreel announcer. Others: `Miles` (drops low and comes back up: stories, twists, how things work), `Preston` (low, steady, clear: facts, numbers, news, documentary), `Juniper` (a warm woman's voice: gentle and personal stories), `Micah` (bright and quick: light, funny videos). Pick one with `--voice`, or put `"voice": "Juniper"` at the top of script.json; a line can have its own `"voice"` and `"speed"`. Phonon reads a year the way people say it (1849 is "eighteen forty-nine"); for a count, write 1,849 with the comma.
- **One line again:** `--only id1` keeps the voice of the lines around it, and `--seed 2` gives another reading. Put `"seed": 2` on that line in script.json to keep that reading when the whole script is read again.
- **Kokoro** still reads when a script or `--voice` names a Kokoro voice (`am_michael`, `af_heart`, `bm_george` ...), with `--engine kokoro`, when a line isn't in English (Kokoro then reads it with English sounds), and when Phonon isn't installed.
- The export gives the voice a 1940s optical-sound colour (band-limited, a little presence and room). `"voiceFx": false` in piece.json turns it off; a string replaces the ffmpeg filter chain.

## 3. Scenes
Write `story.js` in the piece folder. One `scenes.<line id> = (S) => { ... }` per line. Cut again inside a line with `split(lineId, word, n, newKey)` and add `scenes[newKey]`. Your own models go in the same folder (e.g. `models.js`, imported from story.js). Look at `examples/langley/` before writing your own: a 17-shot Short with a title card, a map, a spinning newspaper, a houseboat with a catapult, two flying machines, a splash and dunes.

Mix the two kinds of shot, the way a newsreel cuts:
1. **Newsreel pieces** (fast to make, very on-style): `S.card({ kicker, title, sub })` art deco title card, `S.paper({ masthead, date, head, deck })` spinning newspaper, `S.map({ bbox, rivers, routes, pins })` old-atlas map with routes that draw on, `S.globe({ lon, lat, spin })`, `S.leader()` countdown, `S.end()` end card. See the kit reference below.
2. **Sets** (the "footage"): a world (`S.sky({ palette })` + `S.ground(kind)` + 2-3 kinds of set dressing), a subject that acts (a person `S.human({ outfit, hat, beard })`, an animal, or your own machine), and a camera that moves (`S.cam.push`, `.move`, `.orbit`, `.track`, `.fn`). Old film had slow pans, push-ins and handheld bumps: use `.shake(0.01)` for crowds and boats.
3. **A callout when a number or date is spoken:** `S.callout('$50,000', { at: '50,000' })` (art deco title), or `{ style: 'label' }` for a place name. 1-3 words.
4. **The print:** piece.json `"film": { "stock": "silver" }` (or `sepia`, `nitrate`, `clean`), any field overridable (`grain, dust, scratches, flicker, weave, vignette, halation, soft, contrast, gamma, lift, corner`). Per shot: `S.film({ dust: 1.2 })`. Iris: the piece opens and closes on an iris by default (`"iris": { "in": 0.45, "out": 0.6 }` or `false`); a shot can add its own with `S.iris({ in: 0.5, out: 0.6, at: [0.5, 0.4] })`. A bright splice frame marks every cut (`"splice": false` turns it off).
5. **Fit both formats:** test 9:16 and 16:9 stills. Use `S.wide` to change a layout.

Colour still matters in black and white: it becomes brightness. Light subjects on dark ground (or the reverse) read best; two mid-tone colours next to each other turn into one grey.

## 4. Check, then export
- `$SR still <piece> shots sheet.png --scale 0.2 --cols 7` renders every shot on one sheet. Look at it. Also look late in each shot (callouts and routes appear on the spoken word). Add `--format 16:9` for the wide cut.
- `$SR check <piece>` must say `text: PASS` and `deterministic: true`. It flags subtitles or callouts outside the Shorts safe zone and overlaps. Move a callout with `{ y: 0.2 }`.
- `$SR export <piece> out.mp4 [--format 16:9]` renders 1080x1920 (or 1920x1080) at 24 fps, H.264 + AAC at about -14 LUFS, writes `out.srt` from the word times, and deletes the frame cache.
- You can't hear the mix. Say so and ask the user to listen once.

## 5. Deliver
Give the MP4 and SRT paths, the shot sheet, the check numbers, the weakest shot, and the source list. Never post anywhere without the user's go-ahead.

## Kit reference
- **Newsreel kit** (`engine/kit/reel.js`): see the comment block at the top of that file for every option.
- **Film** (`engine/kit/film.js`): stocks `silver` (default), `sepia`, `nitrate`, `clean`; the shader comments explain each effect.
- **People** (`engine/kit/human.js`): outfits `casual, tee, labcoat, doctor1925, soldier, parka, worker, suit, pilot, farmer, sailor, kid, medieval, knight, robe`; any field can be overridden (`top, bottom, shoes, coat, hat, hatColor, vest, beard, mustache, glasses, backpack`). Hats include the period `bowler`, `tophat` and `flatcap`. Actions: `idle, walk, run, sit, kneel, crouch, point, wave, cheer, hold, carry, salute, look, shiver, talk`.
- **Animals, props, world**: dogs, horses, cats; `table, chair, crate, rock, fence, flag, sign, house, church, train, smoke, lamp, box, pedestal, board`; `S.clouds`, `S.mountains`, `S.tree(kind)`, `S.scatter`, `S.snow`, `S.dust`, `S.night`, `S.room`.
- **Materials:** `core.toon(colour | { color, map, rough, metal, opacity, emissive })` makes a soft studio material (the name is kept from cel-story so its props work here unchanged); `core.flat(colour)` is unlit.
- **Time:** `S.at('word', n)` = local seconds of a spoken word; `S.dur`; `S.every((t, k) => ...)` runs each frame; `S.late(...)` runs after the camera is placed.
- **Determinism:** use the seeded `core.RNG(...)` and the shot's `t`; never `Math.random()` or the clock. The film pass is seeded by the frame number. `check` verifies it.

## Gotchas
- Keep the subtitle strip clear: in 9:16 it sits at about 0.69-0.74 of the height, in 16:9 at about 0.82-0.9. Put callouts and card text above it.
- WebGL needs the GPU for speed. `doctor` shows the renderer; SwiftShader means software rendering (correct, about 10x slower).
- Materials are created fresh per shot; don't keep them in module-level variables in your story.
- Keep a shot's set small: under about 200 meshes it renders at 20-35 ms a frame.
- Don't copy a real newsreel's brand, logo, title music or footage. The look here is generic film physics (grain, flicker, weave) and an original title card design; mastheads in the kit are made up.
