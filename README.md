# silver-reel

Narrated videos that look like an old cinema newsreel, drawn entirely in code. A black-and-white silver print with grain, dust, scratches, lamp flicker and gate weave. Art deco title cards, a newspaper that spins in with the headline, maps where the route draws itself, an iris that opens and closes, and subtitles that type themselves onto a strip of telegram paper while the announcer speaks over a march.

It's a free Claude Code skill. No paid APIs, no API keys, no stock footage, no archive film. Everything runs on your own computer: three.js builds each shot, headless Chromium renders it and runs the film pass, Phonon (a small voice model) speaks the script, whisper.cpp times every word, and ffmpeg makes the MP4.

![19 shots from the example](docs/strip.jpg)

Demo (49 s, made with this skill from `examples/langley`): "The flying machine that crashed 9 days before the Wrights", https://youtube.com/shorts/hj91BOUdxQ8 (public from December 8, 2026)

Write-up: [silver-reel: a free Claude Code skill that makes old newsreel videos in code](https://haiderfarooq.dev/blog/silver-reel-newsreel-videos-in-code). How the film look is made, what broke on the way, and what it still can't do.

A 12 second clip is in [docs/demo.mp4](docs/demo.mp4).

## What you get

- Vertical (1080x1920) and wide (1920x1080) video from the same piece, at 24 fps like film
- A film pass with four print stocks (silver, sepia, nitrate, clean): grain, dust, hairs, scratches, flicker, gate weave, halation, rounded gate, a bright splice frame on every cut, and an iris in and out
- Newsreel pieces: art deco title cards, end cards, a spinning newspaper front page, old-atlas maps with routes and pins (Natural Earth coastlines, lakes and rivers built in), a turning globe and a film-leader countdown
- 3D sets for the "footage": people with period hats (bowler, top hat, flat cap), animals, props, towns, skies and water
- Typewriter subtitles burned in, plus an SRT file for YouTube
- An original march (or fanfare, somber or wonder score) and a projector sound bed, synthesized at render time with no samples, and an optical-sound colour on the voice, mixed at about -14 LUFS
- A check step that catches text in the Shorts safe zone and frames that don't render the same twice

## Install

```
git clone https://github.com/haiderfarooq3/silver-reel ~/.claude/skills/silver-reel
cd ~/.claude/skills/silver-reel
npm install
npx playwright install chromium
node bin/silver-reel.mjs voice --setup
```

The last line installs the narrator, Phonon, once (free, about 100 MB with its model; it needs Python 3.9 or newer). Then get:

- whisper.cpp: `whisper-cli` on your PATH (or `WHISPER_CLI`) and `ggml-base.en.bin` in `~/.cache/whisper/` (or `WHISPER_MODEL`)
- ffmpeg on your PATH
- Optional, for the older Kokoro voices and lines that aren't in English: `pip install kokoro-onnx soundfile`, and `kokoro-v1.0.onnx` and `voices-v1.0.bin` from the [kokoro-onnx releases](https://github.com/thewh1teagle/kokoro-onnx/releases) into `~/.cache/kokoro/models/` and `~/.cache/kokoro/voices/` (or set `KOKORO_DIR`)

Check it all with:

```
node ~/.claude/skills/silver-reel/bin/silver-reel.mjs doctor
```

## Use

In Claude Code, ask for it: "make a silver-reel short about the first transatlantic radio signal". Or by hand:

```
SR="node ~/.claude/skills/silver-reel/bin/silver-reel.mjs"
$SR new pieces/marconi                    # copies a 3-shot starter (or --from langley for the full example)
# edit pieces/marconi/voice/script.json, then:
$SR voice pieces/marconi                  # Phonon voice + whisper.cpp word times
# write pieces/marconi/story.js (one scene per line), then:
$SR still pieces/marconi shots sheet.png --scale 0.2 --cols 7
$SR check pieces/marconi
$SR export pieces/marconi marconi.mp4                  # 9:16
$SR export pieces/marconi marconi-wide.mp4 --format 16:9
```

A scene is a few lines of JavaScript:

```js
scenes.paper = (S) => { // "The New York Times guessed real flight was 1 to 10 million years away."
  S.paper({ masthead: 'THE DAILY REPORT', date: 'OCTOBER 9, 1903', head: 'FLYING MACHINES WHICH DO NOT FLY' });
  S.callout('1 TO 10 MILLION YEARS', { at: 'million', y: 0.6, size: 0.08 });
};

scenes.nine = (S) => { // "Nine days later, two bicycle makers flew in North Carolina."
  S.map({ bbox: [-79.6, 34.6, -74.6, 39.6], rivers: ['Potomac'],
    routes: [{ path: [[-77.03, 38.88], [-76.1, 36.6], [-75.67, 36.02]], from: 'later', to: 'flew' }],
    pins: [{ at: [-77.03, 38.88], label: 'WASHINGTON' }, { at: [-75.67, 36.02], label: 'KITTY HAWK', when: 'North' }] });
  S.callout('9 DAYS LATER', { at: 'Nine', y: 0.12 });
};
```

The print is one line in `piece.json`: `"film": { "stock": "sepia", "dust": 0.9 }`.

See [SKILL.md](SKILL.md) for the full kit and [examples/langley/](examples/langley/) for a complete 19-shot story (9:16 and 16:9) with its own models (a tandem-wing aerodrome, a houseboat with a catapult, the 1903 Flyer, dunes, a splash) and a claim-by-claim source list.

## The voice

The narrator is [Phonon](https://huggingface.co/gradium/phonon-31m-en), a small open voice model that runs on your own CPU. It reads English only. The model and its voices are Apache 2.0, so you can use them in paid work too.

- `Miles`: drops low and comes back up. For stories, twists, how things work
- `Preston`: low, steady, clear. For facts, numbers, news, documentary
- `Juniper`: a warm woman's voice. For gentle and personal stories
- `Sterling` (the default here): a showman. For old newsreels, ads
- `Micah`: bright and quick. For light, funny videos

Pick one with `--voice Preston`, or put `"voice": "Preston"` at the top of `voice/script.json`. The older Kokoro voices still work: name one (`--voice am_michael`) or add `--engine kokoro`. A script that already names a Kokoro voice keeps it. A line that isn't in English goes to Kokoro too, which reads it with English sounds.

## Tested on

- Windows 11, Intel Iris Xe, Node 26: about 35 ms a frame on the GPU (ANGLE/D3D11) including the film pass. A 49 s Short exports in about 75 seconds.
- macOS: Chromium uses Metal. Headless WebGL may fall back to software rendering, which is correct but slower. `doctor` tells you which one you got.
- For the Kokoro voices on Windows: if `python` doesn't have kokoro-onnx, point `KOKORO_PY` at one that does.

## License

MIT. See [NOTICE.md](NOTICE.md) for the fonts, map data and open source pieces it uses.

Want one made for your product or channel instead? [Pick a style and say what it's for](https://haiderfarooq.dev/content?style=silver-reel#start).
