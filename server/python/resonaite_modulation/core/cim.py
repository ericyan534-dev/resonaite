"""
cim.py: the browser engine's CIM, rendered offline in Python.

Reads the same preset file as the browser (presets/cim.json at the root of
the repository) and computes what client/src/engine/cim.ts computes:

    out = dry + bed(t) + noise(t)
    bed(t) = band(x) * (W(t) + D(t) * m(t))

where band(x) is the input through two high-pass and two low-pass biquads
(Web Audio's formulas, Q in dB), m(t) is the modulator of
client/src/engine/modulator.ts (the same hash, value noise, organic layer,
128-sample blocks and Fourier waveform), W and D rise to their preset levels
as Web Audio's setTargetAtTime does, the right channel of the bed is delayed
by the Haas time, and the noise is the browser's seeded pink or brown noise,
looped. tests/test_parity.py renders a clip both ways and compares them.
"""

from __future__ import annotations

import json
import math
import os
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import numpy as np
from scipy.signal import lfilter

M32 = 0xFFFFFFFF
BLOCK = 128
RAMP_TC = 0.5  # the engine's first applyLevels: setTargetAtTime with a 1.5 s ramp / 3


def presets_path() -> Path:
    """presets/cim.json, or the file named by RESONAITE_PRESETS."""
    env = os.environ.get("RESONAITE_PRESETS")
    if env:
        return Path(env)
    return Path(__file__).resolve().parents[4] / "presets" / "cim.json"


def load_presets(path: Path | None = None) -> dict[str, dict[str, Any]]:
    """The three modes, keyed focus, relax and sleep."""
    with open(path or presets_path(), encoding="utf-8") as f:
        return json.load(f)["modes"]


# --- The organic layer, mirrored from client/src/engine/organic.ts -------------


def _imul(a: int, b: int) -> int:
    return (a * b) & M32


def hash01(seed: int, k: int) -> float:
    """Integer hash to [-1, 1], bit for bit as in organic.ts."""
    h = (_imul(k & M32, 0x9E3779B1) ^ _imul(seed & M32, 0x85EBCA6B)) & M32
    h = _imul(h ^ (h >> 16), 0x7FEB352D)
    h = _imul(h ^ (h >> 15), 0x846CA68B)
    h = (h ^ (h >> 16)) & M32
    return h / 2147483647.5 - 1


def smooth_noise(seed: int, t: float, rate_hz: float) -> float:
    u = t * rate_hz
    k = math.floor(u)
    f = u - k
    s = f * f * (3 - 2 * f)
    a = hash01(seed, k)
    b = hash01(seed, k + 1)
    return a + (b - a) * s


@dataclass(frozen=True)
class Organic:
    rate_hz: float
    depth_factor: float
    morph: float
    haas_ms: float


def organic_at(p: dict[str, Any], t: float, seed: int) -> Organic:
    o = p["organic"]
    jitter = smooth_noise(seed, t, o["jitterHz"])
    breath = 0.7 * smooth_noise(seed + 1, t, o["breatheHz"]) + 0.3 * smooth_noise(seed + 2, t, o["breatheHz"] * 0.3)
    morph = 0.5 * (1 + smooth_noise(seed + 3, t, o["morphHz"]))
    wander = smooth_noise(seed + 4, t, 0.01)
    return Organic(
        rate_hz=p["rateHz"] * (1 + o["jitter"] * jitter),
        depth_factor=min(1.7, max(0.3, 1 + o["breathe"] * breath)),
        morph=morph,
        haas_ms=p["haasMs"] * (0.7 + 0.09 * wander),
    )


def wave_at(phase: float, m: float) -> float:
    return (
        (1 - 0.19 * m) * math.sin(phase)
        - (m / 9) * math.sin(3 * phase)
        + (m / 25) * math.sin(5 * phase)
        - (m / 49) * math.sin(7 * phase)
    )


def modulator(p: dict[str, Any], n: int, sr: int, seed: int, organic: bool = True) -> np.ndarray:
    """The unit-depth pulse times the depth breathing, as modulator.ts writes it."""
    out = np.empty(n, dtype=np.float32)
    phase = 0.0
    two_pi = 2 * math.pi

    def state(t: float) -> tuple[float, float, float]:
        if not organic:
            return p["rateHz"], 1.0, 0.0
        o = organic_at(p, t, seed)
        return o.rate_hz, o.depth_factor, o.morph

    done = 0
    while done < n:
        length = min(BLOCK, n - done)
        ra, da, ma = state(done / sr)
        rb, db, mb = state((done + BLOCK) / sr)
        for i in range(length):
            f = i / BLOCK
            rate = ra + (rb - ra) * f
            depth = da + (db - da) * f
            morph = ma + (mb - ma) * f
            out[done + i] = depth * wave_at(phase, morph)
            phase += two_pi * rate / sr
            if phase > two_pi:
                phase -= two_pi
        done += length
    return out


# --- Filters, gains and noise, as Web Audio defines them ----------------------


def biquad(kind: str, f0: float, sr: int, q_db: float = math.sqrt(0.5)) -> tuple[np.ndarray, np.ndarray]:
    """Web Audio's lowpass and highpass biquads; for these two types Q is in dB."""
    w0 = 2 * math.pi * f0 / sr
    alpha = math.sin(w0) / (2 * 10 ** (q_db / 20))
    c = math.cos(w0)
    if kind == "lowpass":
        b = [(1 - c) / 2, 1 - c, (1 - c) / 2]
    elif kind == "highpass":
        b = [(1 + c) / 2, -(1 + c), (1 + c) / 2]
    else:
        raise ValueError(kind)
    a = [1 + alpha, -2 * c, 1 - alpha]
    return np.array(b) / a[0], np.array(a) / a[0]


def band(x: np.ndarray, lo: float, hi: float, sr: int) -> np.ndarray:
    y = x
    for kind, f in (("highpass", lo), ("highpass", lo), ("lowpass", hi), ("lowpass", hi)):
        b, a = biquad(kind, f, sr)
        y = lfilter(b, a, y)
    return y


def rise(target: float, n: int, sr: int, tc: float = RAMP_TC) -> np.ndarray:
    """setTargetAtTime from 0 at time 0."""
    t = np.arange(n) / sr
    return target * (1 - np.exp(-t / tc))


def noise_loop(colour: str, seed: int, sr: int) -> np.ndarray:
    """The browser's four-second noise buffer (Park-Miller numbers, the same colour filters)."""
    length = sr * 4
    d = np.empty(length, dtype=np.float32)
    s = seed

    def rand() -> float:
        nonlocal s
        s = (s * 16807) % 2147483647
        return (s / 2147483647) * 2 - 1

    if colour == "pink":
        b0 = b1 = b2 = b3 = b4 = b5 = b6 = 0.0
        for i in range(length):
            w = rand()
            b0 = 0.99886 * b0 + w * 0.0555179
            b1 = 0.99332 * b1 + w * 0.0750759
            b2 = 0.969 * b2 + w * 0.153852
            b3 = 0.8665 * b3 + w * 0.3104856
            b4 = 0.55 * b4 + w * 0.5329522
            b5 = -0.7616 * b5 - w * 0.016898
            d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11
            b6 = w * 0.115926
    else:
        last = 0.0
        for i in range(length):
            last = (last + 0.02 * rand()) / 1.02
            d[i] = last * 3.5
    return d


def render(
    x: np.ndarray,
    sr: int,
    preset: dict[str, Any],
    seed: int = 7,
    organic: bool = True,
    noise: bool = True,
) -> np.ndarray:
    """
    Render a stereo signal (n, 2) through the engine with the preset at rest
    (no control-law offsets, no music coupling). Returns (n, 2) float64.
    """
    if x.ndim == 1:
        x = np.stack([x, x], axis=1)
    n = x.shape[0]
    p = preset
    lo, hi = p["band"]
    w = 10 ** (p["bedDb"] / 20)
    d = p["depth"]
    gain = rise(w, n, sr) + rise(d, n, sr) * modulator(p, n, sr, seed, organic)

    out = np.empty((n, 2))
    for ch in range(2):
        bed = band(x[:, ch], lo, hi, sr) * gain
        if ch == 1:
            # The Haas delay on the bed's right channel, at its starting value.
            lag = int(round(max(0.0003, organic_at(p, 0.0, seed).haas_ms / 1000) * sr))
            bed = np.concatenate([np.zeros(lag), bed[: n - lag]])
        out[:, ch] = x[:, ch] + bed

    if noise and p["noiseDb"] > -200:
        level = rise(10 ** (p["noiseDb"] / 20), n, sr)
        for ch, (nseed, offset) in enumerate(((12345, 0.0), (67890, 1.3))):
            loop = noise_loop(p["noise"], nseed, sr)
            start = int(round(offset * sr))
            idx = (start + np.arange(n)) % loop.size
            out[:, ch] += loop[idx] * level
    return out
