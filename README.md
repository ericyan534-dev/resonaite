# Resonaite

<p align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/assets/banner-dark.svg">
  <img src=".github/assets/banner-light.svg" alt="Resonaite: music whose middle swings 2 to 18 times a second, steered by a brain signal." width="1200" height="200">
</picture>
</p>

<p align="center">
  <a href="https://resonaite.liqianyan.com"><img src="https://img.shields.io/badge/listen-resonaite.liqianyan.com-2d6a4f?style=flat-square&labelColor=17181A" alt="Listen at resonaite.liqianyan.com" height="20"></a>
  <a href="https://github.com/ericyan534-dev/resonaite/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/ericyan534-dev/resonaite/ci.yml?branch=main&style=flat-square&labelColor=17181A&label=tests" alt="Tests" height="20"></a>
  <a href="#music"><img src="https://img.shields.io/badge/music-15_pieces,_CC_BY-2d6a4f?style=flat-square&labelColor=17181A" alt="Music: 15 pieces under CC BY" height="20"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/licence-all_rights_reserved-2d6a4f?style=flat-square&labelColor=17181A" alt="Licence" height="20"></a>
</p>

**[Open it and press Start listening](https://resonaite.liqianyan.com).** One click makes a guest account and the music starts; headphones help.

<p align="center">
  <a href="docs/media/the-place.mp4"><img src="docs/media/the-place.gif" alt="Moving from Home to Sessions, Create, Library and Settings: the view travels along one lake at dusk, and the water ripples with the pulse." width="720"></a>
</p>

Resonaite plays music through an engine that copies the middle of each track and swings that copy up and down, 18 times a second for Focus, 10 for Relax and 2 for Sleep. How deep the swing goes is set second by second from a brain signal: a NeuroSky MindWave headset if you have one, and otherwise a sample recording, a live simulation or a dial.

The whole app lives in one painted place, a fir lake, a headland, a snow lake or dunes under your own clock's sky. The water moves with the swing, the trees with the signal, and every session you finish is kept as a ring in one cross-section of a tree.

## Why I built this

I started Resonaite with my LinkScape team at HackMIT China 2026, as a weekend question: can music follow the person listening, instead of the person picking music to match their mood? The hackathon build proved the loop could run, with a headset on and a Python renderer behind it. After the weekend I kept going, because I wanted something I could open in a browser and actually listen with. That meant the engine moved into Web Audio, the controller got real tests, and the app got sessions, a library and a place to live in.

## What the engine does to a track

The music plays unchanged. Beside it, two high-pass and two low-pass filters cut out the middle band (150 to 3,000 Hz in Focus, 200 to 2,500 Hz in Relax), and that band is added back quietly underneath, 14 dB down in Focus. A small AudioWorklet ([`modulator.ts`](client/src/engine/modulator.ts)) swings the copy's level at the preset rate, sample by sample, so the band as a whole rises and falls by about 0.9 dB in Focus: right at the edge of hearing, on purpose. Inside it a slow layer lets the rate drift by up to 6 %, the depth breathe by up to 30 % and the wave shape morph between a sine and a softened triangle, so it reads as movement and never as a tremolo. ×4 in the app makes it obvious.

When the music stops, so does all of it. Pause, the end of a session or the last piece of a list: the engine adds nothing, the audio graph is suspended a few seconds later, and the place on screen settles and holds still until something plays again. A break between rounds plays its piece without the pulse.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/figures/engine-pulse-dark.png">
  <img src="docs/figures/engine-pulse-light.png" alt="Left: a spectrogram of 3 s of Solace by Scott Buckley, bypassed. Right: the engine's added band between 200 and 2,500 Hz. Below: the spectrum of the engine's gain on that band over 20 s, with a peak near 10 Hz that grows several times taller at ×4.">
</picture>

That figure is the app's own engine, run in Node by [`client/tools/render-passage.ts`](client/tools/render-passage.ts) on twenty seconds of *Solace* through Relax, and drawn by [`client/tools/figure.py`](client/tools/figure.py). Bypassed, the engine is a wire: the largest sample difference between the input and a bypassed render is 0. With the pulse on, the gain on the band peaks near 10 Hz, and higher again at ×4. `npm run figure` in `client/` makes it again.

The same measurement on six tracks, as a modulation index of the band's level after the engine divided by before it, so the music's own movement cancels out (30 s each, `client/tools/measure.ts`):

| Mode | Track | Engine on | ×4 |
| --- | --- | --- | --- |
| Focus 18 Hz | Heliograph | 4.2 % (0.73 dB) | 16.2 % (2.83 dB) |
| Focus 18 Hz | Sleep | 3.3 % (0.57 dB) | 12.5 % (2.18 dB) |
| Relax 10 Hz | Solace | 2.5 % (0.43 dB) | 8.4 % (1.46 dB) |
| Relax 10 Hz | Dream Culture | 2.6 % (0.46 dB) | 8.0 % (1.40 dB) |
| Sleep 2 Hz | There Is A Place | 4.4 % (0.77 dB) | 5.9 % (1.02 dB) |
| Sleep 2 Hz | Calmant | 4.0 % (0.69 dB) | 9.8 % (1.71 dB) |

At 2 Hz the music's own swells are about ten times the pulse, so the Sleep rows are the roughest.

The three modes live in one file, [`presets/cim.json`](presets/cim.json), read by the app and by the Python renderer in [`server/python/`](server/python), which follows the same engine line for line. `npm run parity --prefix client` renders a test signal through both and compares them: the left channels agree to about −150 dB, which is float rounding.

## How a headset steers it

The headset I built for is the NeuroSky MindWave Mobile 2; the pairing sheet also covers the older MindWave with its USB dongle. Pair it in your computer's Bluetooth settings, then choose Connect a headset in the app: Chrome and Edge on a computer can open it directly in the page, and the app reads its ThinkGear packets at 57,600 baud ([`client/src/signal/headset.ts`](client/src/signal/headset.ts), [`thinkgear.ts`](client/src/signal/thinkgear.ts)). A four-step sheet walks through pairing, choosing the port and putting the headset on, and shows electrode contact as it settles. If the stream goes quiet, the light turns amber, the app tries the same port again every two seconds for half a minute, and the depth holds its last setting for 20 seconds before easing back to the preset. It never steers from a stale reading.

Each mode reads one number from the eight band powers, averaged over five seconds, and follows a curve from a deeper pulse to a lighter one. A dead band keeps small wobbles from moving the sound, and the depth can change by at most 0.15 a second.

| Mode | Reads | Deepest | Lightest |
| --- | --- | --- | --- |
| Focus 18 Hz | engagement, β ÷ (α + θ) | at 0.40 and below: depth ×1.8 | at 0.70 and above: depth ×0.5 |
| Relax 10 Hz | alpha share, α ÷ all bands | at 0.20 and below: depth ×1.5 | at 0.35 and above: depth ×0.4 |
| Sleep 2 Hz | eSense meditation ÷ 100 | below 0.70 the preset holds | at 1.00 the pulse fades out |

People differ, so the first minute of a session can learn yours: the preset holds while your readings gather, then the curve centres on your own middle and spread (between 0.4 and 1.5 times its width), kept per source and mode. Readings with poor contact (a poor-signal level above 50) are skipped. With no headset, the sample recording ([`client/public/sessions/simulated-01.json`](client/public/sessions/simulated-01.json), twelve minutes made by the simulator) replays once a second; a simulated headset sends the same packets through a stand-in port, so the whole pairing flow can be tried anywhere.

## A session

Choose a mode and how long, and each minute you play grows a ring. The round's clock counts only while its music plays; a soft bell between rounds is a switch in Settings. The last round fades out (a minute and a half in Sleep) and the end shows the session as a shore: your reading as a line, the depth of the pulse as the water below it, second by second, with the record as a CSV. Past sessions keep their chart under How it went. The lock screen, media keys and headphone buttons control whichever is playing.

## Run it on your machine

You need Node 22, Python 3 and ffmpeg.

```bash
git clone https://github.com/ericyan534-dev/resonaite.git && cd resonaite
python3 client/scripts/fetch_audio.py        # the fifteen pieces, from Wikimedia Commons
npm ci --prefix server && npm ci --prefix client
npm run dev:server                           # API on localhost:4560
npm run dev:client                           # the app on localhost:4550, in a second terminal
```

Create is switched off until `.env` holds the two generation keys named in [`.env.example`](.env.example); everything else works without them. `npm test` runs the server and client suites and `npm test --prefix edge` the Worker's (after `npm ci --prefix edge`). `npm run figure --prefix client` remakes the figure above; it also needs numpy, scipy and matplotlib (`pip install -r server/python/requirements.txt`).

## What is in the repo

| Path | What it is |
| --- | --- |
| [`client/`](client) | The React app, its [audio engine](client/src/engine), [control law](client/src/control), [signal sources](client/src/signal) and [moving landscapes](client/src/scene/ListeningPrint.jsx). The [film renderer](client/tools/render_landscapes.py) builds four looping films from the [original prints](portfolio/landscape-masters). |
| [`server/`](server) | Node and Express with SQLite through sql.js: accounts, guest accounts, the library, playlists, sessions with their rings, and generation with daily limits |
| [`edge/`](edge) | The Cloudflare Worker in front of it all: the built app, the music with byte ranges, and a guarded proxy for the API |
| [`presets/`](presets) | The three modes, one file for both engines |
| [`server/python/`](server/python) | The offline renderer: the app's engine in Python ([`core/cim.py`](server/python/resonaite_modulation/core/cim.py)), checked against the browser in CI, beside the hackathon's original pipeline |

It runs at resonaite.liqianyan.com on a Worker, with the API and its database on a Fly.io machine in Tokyo. Page visits are counted with Cloudflare Web Analytics, without cookies; it sees page views, not sessions, the headset's signal or accounts.

## Music

Fifteen pieces published on Wikimedia Commons under Creative Commons Attribution licences, as the app credits them under Settings, About. Each was converted to AAC and brought to −16 LUFS with one linear gain; nothing else was changed.

| Piece | By | Licence |
| --- | --- | --- |
| [Sleep](https://commons.wikimedia.org/wiki/File:Scott_Buckley_-_Sleep.oga) | Scott Buckley | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0) |
| [Solace](https://commons.wikimedia.org/wiki/File:Scott_Buckley_-_Solace.oga) | Scott Buckley | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0) |
| [Undertow](https://commons.wikimedia.org/wiki/File:Scott_Buckley_-_Undertow.oga) | Scott Buckley | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0) |
| [There Is A Place](https://commons.wikimedia.org/wiki/File:Scott_Buckley_-_There_Is_A_Place.oga) | Scott Buckley | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0) |
| [Reverie](https://commons.wikimedia.org/wiki/File:Scott_Buckley_-_Reverie.oga) | Scott Buckley | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0) |
| [Petrichor](https://commons.wikimedia.org/wiki/File:Scott_Buckley_-_Petrichor.oga) | Scott Buckley | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0) |
| [Snowfall](https://commons.wikimedia.org/wiki/File:Scott_Buckley_-_Snowfall.oga) | Scott Buckley | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0) |
| [Chasing Daylight](https://commons.wikimedia.org/wiki/File:Scott_Buckley_-_Chasing_Daylight.oga) | Scott Buckley | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0) |
| [Calmant](https://commons.wikimedia.org/wiki/File:Kevin_MacLeod_-_Calmant.ogg) | Kevin MacLeod | [CC BY 3.0](https://creativecommons.org/licenses/by/3.0) |
| [Dream Culture](https://commons.wikimedia.org/wiki/File:Kevin_MacLeod_-_Dream_Culture.ogg) | Kevin MacLeod | [CC BY 3.0](https://creativecommons.org/licenses/by/3.0) |
| [Windswept](https://commons.wikimedia.org/wiki/File:Kevin_MacLeod_-_Windswept.ogg) | Kevin MacLeod | [CC BY 3.0](https://creativecommons.org/licenses/by/3.0) |
| [Oxygen Garden](https://commons.wikimedia.org/wiki/File:Chris_Zabriskie_-_05_-_Oxygen_Garden.ogg) | Chris Zabriskie | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0) |
| [Cylinder Two](https://commons.wikimedia.org/wiki/File:Chris_Zabriskie_-_02_-_Cylinder_Two.ogg) | Chris Zabriskie | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0) |
| [Heliograph](https://commons.wikimedia.org/wiki/File:Chris_Zabriskie_-_01_-_Heliograph.ogg) | Chris Zabriskie | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0) |
| [Candlepower](https://commons.wikimedia.org/wiki/File:Chris_Zabriskie_-_02_-_Candlepower.ogg) | Chris Zabriskie | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0) |

## Licence

The code is © 2026 Liqian Yan, all rights reserved ([LICENSE](LICENSE)). The music keeps its own Creative Commons licences.

<p align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/assets/divider-dark.svg">
  <img src=".github/assets/divider-light.svg" alt="" width="1200" height="40">
</picture>
</p>
