# Resonaite

<p align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/assets/banner-dark.svg">
  <img src=".github/assets/banner-light.svg" alt="Resonaite: An experimental adaptive-audio platform that responds to EEG brain signals in real time." width="1200" height="200">
</picture>
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-All_rights_reserved-6B3FA0?style=flat-square&labelColor=17181A" alt="License" height="20"></a>
  <a href="https://github.com/ericyan534-dev/resonaite/commits/main"><img src="https://img.shields.io/github/last-commit/ericyan534-dev/resonaite?style=flat-square&labelColor=17181A&color=6B3FA0" alt="Last commit" height="20"></a>
  <img src="https://img.shields.io/github/languages/top/ericyan534-dev/resonaite?style=flat-square&labelColor=17181A&color=6B3FA0" alt="Top language" height="20">
  <a href="https://github.com/ericyan534-dev/resonaite/stargazers"><img src="https://img.shields.io/github/stars/ericyan534-dev/resonaite?style=flat-square&labelColor=17181A&color=6B3FA0" alt="Stars" height="20"></a>
</p>


Resonaite is a music app built around one idea: music plays through an engine that pulses its middle band 2 to 18 times a second, and a brain signal sets how deep the pulse goes. You run focus, relax and sleep sessions with it, keep a library and playlists, and make new instrumental pieces from a description.

**Try it: [resonaite.liqianyan.com](https://resonaite.liqianyan.com).** "Continue as guest" opens the app in one click with a real account. No headset is needed: the signal can come from a recorded session, a simulation running in the page, or a dial you turn, and a NeuroSky MindWave works over Web Serial in Chrome and Edge.

![The modulation panel during playback](portfolio/shot-2.png)

## What is in the app

- **Sessions.** Pick a mode, the length of each round, the break and the music; the session plays the rounds, takes the breaks, asks how you feel before and after, and records the time you actually listened.
- **The player and the engine.** Every track plays through the CIM engine. The modulation panel switches presets, has Bypass and ×4 for hearing the effect, and shows the gain the engine applies and the pulse measured in the output.
- **Signal.** The signal sheet chooses the source, shows the band powers it reads and draws the control law with the point it is at. The source is named wherever the engine is shown.
- **Create.** A description becomes an instrumental piece: Gemini turns the words into a title and style tags, and Suno (through kie.ai) renders it. Each account can make one piece a day, with a global daily cap on top; the server enforces both.
- **Library.** Saved and liked tracks, the pieces you made, and playlists you can name, rename, fill and delete. Albums group the shared library by mode.
- **Accounts.** A guest account keeps everything for 30 days and can be saved with an email and password at any time.

## What happens to the sound

```
music ─┬─ dry ─────────────────────────────────────────────────┐
       └─ 2× high-pass, 2× low-pass ─ bed: W + D·sin(2πft) ─ L ┤
                                             └─ R, Haas delay ┤─ out
       pink or brown noise, L and R decorrelated, high shelf ─┘
```

The level of the middle band moves between `1 + W − D` and `1 + W + D` of the original. At the Focus preset (18 Hz, bed −14 dB, D = 0.06) that is a swing of about 0.9 dB, which is close to the threshold of hearing on purpose; ×4 makes it obvious. A slow layer jitters the rate by up to 6 %, breathes the depth by up to 30 % and morphs the oscillator between a sine and a softened triangle. The engine (`client/src/engine/`) is one graph shared by the main player, the session player and the break music, and nothing in it is reallocated while it plays.

## Measured

Each figure is the modulation index at the preset rate of the middle band's envelope after the engine divided by its envelope before it, from 30 s rendered in an `OfflineAudioContext` (`web/tools/measure.ts`). The dB value is the equivalent peak-to-trough level change.

| Mode | Track | Bypassed | Engine on | ×4 |
| --- | --- | --- | --- | --- |
| Focus 18 Hz | Heliograph | 0 % | 4.6 % (0.79 dB) | 17.6 % (3.09 dB) |
| Focus 18 Hz | Sleep | 0 % | 3.6 % (0.62 dB) | 13.6 % (2.38 dB) |
| Relax 10 Hz | Solace | 0 % | 2.4 % (0.42 dB) | 8.8 % (1.53 dB) |
| Relax 10 Hz | Dream Culture | 0 % | 2.7 % (0.47 dB) | 8.4 % (1.46 dB) |
| Sleep 2 Hz | There Is A Place | 0 % | 4.4 % (0.76 dB) | 5.6 % (0.97 dB) |
| Sleep 2 Hz | Calmant | 0 % | 4.0 % (0.69 dB) | 10.2 % (1.78 dB) |

At 2 Hz the music's own swells measure 33 to 41 %, ten times the pulse, so the Sleep rows are the least precise.


## The control loop

Each mode reads one metric from the eight NeuroSky band powers, averaged over 5 s, and follows a piecewise-linear curve from a deeper pulse to a lighter one. A dead band around the last value acted on stops small wobbles from moving the sound, and the depth multiplier changes by at most 0.15 per second (0.10 in Sleep).

| Mode | Metric | Deepest | Preset | Lightest |
| --- | --- | --- | --- | --- |
| Focus 18 Hz | engagement, β ÷ (α + θ) | ≤ 0.40: depth ×1.8, bed +2 dB, noise −2 dB | 0.55 | ≥ 0.70: depth ×0.5, noise +2 dB |
| Relax 10 Hz | alpha share, α ÷ all bands | ≤ 0.20: depth ×1.5, noise +3 dB | 0.275 | ≥ 0.35: depth ×0.4 |
| Sleep 2 Hz | eSense meditation ÷ 100 | below 0.70 the preset holds | 0.70 | 1.00: depth 0, bed −6 dB, noise −10 dB |

Frames with poor electrode contact (poor-signal level above 50) are ignored, and the sound holds its last setting.


## Signal sources

- **Recorded** replays a band-power file at 1 Hz. The file in the app, `client/public/sessions/simulated-01.json`, is twelve minutes of the simulator saved to disk, and the app labels it "Simulated session, recorded". A headset recording in the same format replaces it.
- **Simulated** runs the simulator live. A hidden arousal value wanders as an Ornstein-Uhlenbeck process; engagement rises with it while alpha share and meditation fall, and every mode crosses its thresholds (tested).
- **Manual** gives you the metric on a dial, and the control law treats it like a measured value.
- **Headset** reads a MindWave at 57,600 baud over Web Serial and parses ThinkGear packets in the page (`client/src/signal/thinkgear.ts`).

## How it is built

| Part | Where | Runs on |
| --- | --- | --- |
| React client, CIM engine, control law, signal sources | `client/` | the browser; built by Vite and served by the Worker |
| API: accounts, library, playlists, sessions, generation | `server/` | Node and Express with sql.js on Fly.io (`lqy-resonaite`, Tokyo), database and generated audio on a volume |
| Edge | `edge/` | a Cloudflare Worker at resonaite.liqianyan.com: static files, the music with byte ranges, and a guarded proxy for `/api/*` |
| Offline renderer | `server/python/resonaite_modulation` | Python, run by hand; not used by the app |

The API accepts requests only through the Worker (shared `x-edge-secret`), limits sign-in attempts, guest creation and generation per address, caps request bodies, and has a kill switch. Generation descriptions are sent to Gemini and Suno and never stored.

## Run it locally

```bash
cp .env.example .env                  # SUNO_API_KEY and GEMINI_API_KEY only if you want Create to work
cd server && npm ci && npm run dev    # API on http://localhost:4560
cd client && npm ci && npm run dev    # app on http://localhost:4550
python3 client/scripts/build_tracks.py --cache /tmp/resonaite-originals   # fetches the music; needs ffmpeg and librosa
```

Tests: `npm test` in `client/` (engine, control law, signal, measurement), `server/` (accounts, limits, sessions, library, generation) and `edge/` (byte ranges).

## Music

Fifteen pieces from Wikimedia Commons by Scott Buckley (CC BY 4.0), Kevin MacLeod (CC BY 3.0) and Chris Zabriskie (CC BY 4.0). Titles, source pages, licences and the date each licence was checked are in `client/public/tracks.json` and in the app under Settings, About. They were transcoded to AAC and brought to −16 LUFS with linear gain.

## Licence

Copyright (c) 2026 Liqian Yan. All rights reserved; see [LICENSE](LICENSE). The music keeps its own Creative Commons licences.

<p align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/assets/divider-dark.svg">
  <img src=".github/assets/divider-light.svg" alt="Decorative wave divider" width="1200" height="40">
</picture>
</p>
