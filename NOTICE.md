# Notices

silver-reel is MIT licensed (see LICENSE). It uses, but does not include, these open source projects:

- three.js (MIT), installed by `npm install`. The renderer uses its `RoundedBoxGeometry` add-on.
- Playwright (Apache-2.0), installed by `npm install`, drives headless Chromium.
- Phonon, installed separately, for the voice: the `phonon-31m-en` model and its voices by Gradium (Apache-2.0, https://huggingface.co/gradium/phonon-31m-en and https://huggingface.co/gradium/phonon-voices) and the `ptts` package that runs them (MIT or Apache-2.0, https://github.com/gradium-ai/xn-ptts). Only this English 31m model: Gradium's other sizes are CC BY-NC.
- Kokoro (kokoro-onnx, MIT; Kokoro-82M weights, Apache-2.0), installed separately, optional, for the older voices and lines that aren't in English.
- whisper.cpp (MIT), installed separately, for word timing.
- ffmpeg (LGPL/GPL builds), installed separately, for encoding and the announcer voice filter.

Bundled:

- `engine/fonts/Limelight-Regular.ttf`: Limelight, Copyright (c) 2011 by Sorkin Type Co, SIL Open Font License 1.1 (`engine/fonts/Limelight-OFL.txt`).
- `engine/fonts/Oswald-Variable.ttf`: Oswald, Copyright 2016 The Oswald Project Authors, SIL Open Font License 1.1 (`engine/fonts/Oswald-OFL.txt`).
- `engine/fonts/SpecialElite-Regular.ttf`: Special Elite by Astigmatic, Apache License 2.0 (`engine/fonts/SpecialElite-LICENSE.txt`).
- `engine/data/land.js`, `lakes.js`, `rivers.js`: Natural Earth 1:50m land, lakes and rivers, public domain (naturalearthdata.com), rounded and thinned for size.
- The people, animals, props, world, camera and timeline code started from cel-story (MIT, Haider Farooq, https://github.com/haiderfarooq3/cel-story). `tools/voice.mjs` and `tools/kokoro_lines.py` come from paper-reel (MIT, Haider Farooq). `tools/voice.mjs` was itself adapted from the MIT-licensed animate skill by cth9191 (https://github.com/cth9191/animate), Copyright (c) 2026 cth9191.

The film pass (grain, dust, scratches, flicker, gate weave, halation, iris) was written for this project; film-emulation write-ups and tools such as mattdesl/glsl-film-grain (MIT) and stoatworks-labs/gate (MIT) were read for ideas, no code was copied.

The example story's facts come from the sources listed in `examples/langley/sources.md`. No footage, photos or music from anyone else are used: every frame is built in code and the music is synthesized at render time. Newspaper mastheads in the kit are made up.
