"""
Parity between the browser engine and the Python renderer.

client/tools/parity-render.ts renders a fixed test signal through the
browser engine for each mode and writes raw float32 files; this test renders
the same signal with resonaite_modulation.core.cim and compares. Run both
with `npm run parity` in client/.

The left channel must match to within -100 dB of the signal (in practice the two agree to float precision, about -150 dB); the right
channel carries the Haas delay, whose fractional-sample interpolation Web
Audio leaves to the implementation, so it is compared by level instead.
The modulation index at the preset rate is compared on both engines too.
"""

from __future__ import annotations

import json
from pathlib import Path

import numpy as np
import pytest

from resonaite_modulation.core.cim import band, load_presets, render

OUT = Path(__file__).resolve().parents[3] / "client" / "tools" / "out" / "parity"
SKIP = 1.0  # seconds: the filters' frequency glides at start-up


def _load(name: str, channels: int) -> np.ndarray:
    data = np.fromfile(OUT / f"{name}.f32", dtype="<f4")
    return data.reshape(-1, channels) if channels > 1 else data


def _mod_index(y: np.ndarray, sr: int, lo: float, hi: float, rate: float) -> float:
    """Depth of the band's level swing at the rate: amplitude of the envelope's spectral line over its mean."""
    env = np.abs(band(y, lo, hi, sr))
    win = int(sr / 200)
    env = np.convolve(env, np.ones(win) / win, mode="same")
    spec = np.abs(np.fft.rfft(env - env.mean())) * 2 / env.size
    freqs = np.fft.rfftfreq(env.size, 1 / sr)
    near = (freqs > rate * 0.8) & (freqs < rate * 1.2)
    return float(spec[near].max() / env.mean())


manifest = json.loads((OUT / "manifest.json").read_text()) if (OUT / "manifest.json").exists() else None


@pytest.mark.skipif(manifest is None, reason="run client/tools/parity-render.ts first (npm run parity)")
@pytest.mark.parametrize("mode", ["focus", "relax", "sleep"])
def test_engines_agree(mode: str) -> None:
    sr = manifest["sampleRate"]
    x = _load("input", 1).astype(np.float64)
    browser = _load(mode, 2).astype(np.float64)
    preset = load_presets()[mode]
    python = render(x, sr, preset, seed=manifest["seed"])
    s = int(SKIP * sr)

    err = browser[s:, 0] - python[s:, 0]
    ref = np.sqrt(np.mean(browser[s:, 0] ** 2))
    err_db = 20 * np.log10(np.sqrt(np.mean(err**2)) / ref)
    assert err_db < -100, f"{mode}: left channels differ by {err_db:.1f} dB relative to the signal"

    level_b = np.sqrt(np.mean(browser[s:, 1] ** 2))
    level_p = np.sqrt(np.mean(python[s:, 1] ** 2))
    assert abs(20 * np.log10(level_b / level_p)) < 0.05

    lo, hi = preset["band"]
    mb = _mod_index(browser[s:, 0], sr, lo, hi, preset["rateHz"])
    mp = _mod_index(python[s:, 0], sr, lo, hi, preset["rateHz"])
    assert mb == pytest.approx(mp, rel=0.02), f"{mode}: modulation index {mb:.4f} in the browser, {mp:.4f} in Python"
