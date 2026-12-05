"""
Draws the README's figure from the engine's own renders (tools/render-passage.ts):
the same passage bypassed and with the pulse on, as spectrograms, with the
level of the engine's band underneath each, in a light and a dark version.

    npm run figure
"""
import json
import sys
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, hilbert, sosfiltfilt, spectrogram

HERE = Path(__file__).parent
OUT = HERE / "out"
FIG = HERE.parent.parent / "docs" / "figures"
SHOW = 3.0  # seconds shown


def load(name):
    sr, x = wavfile.read(OUT / name)
    return sr, x.mean(axis=1).astype(np.float64) / 32768.0


def band_envelope(x, sr, band):
    """The band's level as the ear follows it: band-passed, rectified through its analytic signal, smoothed to 30 Hz."""
    y = sosfiltfilt(butter(4, band, btype="bandpass", fs=sr, output="sos"), x)
    return sosfiltfilt(butter(4, 30, fs=sr, output="sos"), np.abs(hilbert(y)))


def band_level_db(x, sr, band):
    sos = butter(4, band, btype="bandpass", fs=sr, output="sos")
    y = sosfiltfilt(sos, x)
    win = int(sr * 0.01)
    rms = np.sqrt(np.convolve(y * y, np.ones(win) / win, mode="same")) + 1e-9
    return 20 * np.log10(rms)


def modulation_index(x, sr, band, rate):
    """Depth of the band's level change at the pulse rate, from the envelope's spectrum."""
    sos = butter(4, band, btype="bandpass", fs=sr, output="sos")
    env = np.abs(sosfiltfilt(sos, x))
    env = sosfiltfilt(butter(2, 40, fs=sr, output="sos"), env)
    env = env[::sr // 200]
    spec = np.abs(np.fft.rfft((env - env.mean()) * np.hanning(len(env)))) / (np.hanning(len(env)).sum() / 2)
    f = np.fft.rfftfreq(len(env), 1 / 200)
    k = np.argmin(np.abs(f - rate))
    return spec[max(0, k - 2):k + 3].max() / env.mean()


def draw(theme):
    meta = json.loads((OUT / "passage.json").read_text())
    band, rate = meta["band"], meta["rateHz"]
    dark = theme == "dark"
    fg, dim, bg = ("#e6efe9", "#9fb3a8", "#0d1511") if dark else ("#14201a", "#5d6f66", "#ffffff")
    accent = "#95d5b2" if dark else "#2d6a4f"
    cmap = "magma" if dark else "Greens_r"
    sr, before = load("bypass.wav")
    _, after = load("pulse.wav")
    n = int(SHOW * sr)
    before, after = before[:n], after[:n]
    added = after - before

    fig = plt.figure(figsize=(11, 6), facecolor=bg)
    gs = fig.add_gridspec(2, 2, height_ratios=[3, 1.4], hspace=0.38, wspace=0.12)
    specs = [(fig.add_subplot(gs[0, 0]), before, "The passage, bypassed"),
             (fig.add_subplot(gs[0, 1]), added, f"What the engine adds: its {band[0]}–{band[1]} Hz band, pulsing at {rate} Hz")]
    for ax, x, title in specs:
        f, t, s_ = spectrogram(x, fs=sr, nperseg=2048, noverlap=2048 - 120, window="hann")
        keep = f <= 4000
        ax.pcolormesh(t, f[keep], 10 * np.log10(s_[keep] + 1e-14), shading="auto", cmap=cmap, vmin=-125, vmax=-55, rasterized=True)
        for edge in band:
            ax.axhline(edge, color=accent, lw=0.8, ls="--")
        ax.set_title(title, color=fg, fontsize=10.5, loc="left")
        ax.set_xlabel("seconds", color=dim, fontsize=9)
    specs[0][0].set_ylabel("Hz", color=dim)

    # The engine's gain on that band (pulse on divided by bypassed, so the music's own movement cancels),
    # as a spectrum over the whole render: what rate the level swings at, and by how much.
    ax = fig.add_subplot(gs[1, :])
    _, full_before = load("bypass.wav")
    eb = band_envelope(full_before, sr, band)
    for name, label, lw, alpha in (("pulse.wav", "preset depth", 1.5, 1.0), ("pulse-x4.wav", "×4, for hearing it", 1.0, 0.55)):
        _, x = load(name)
        g = 20 * np.log10(band_envelope(x, sr, band) / eb)
        g = g[sr:-sr][:: sr // 200]
        w = np.hanning(len(g))
        amp = np.abs(np.fft.rfft((g - g.mean()) * w)) / (w.sum() / 2)
        fr = np.fft.rfftfreq(len(g), 1 / 200)
        keep = (fr > 0.5) & (fr <= 30)
        ax.plot(fr[keep], amp[keep] * 2, color=accent, lw=lw, alpha=alpha, label=label)
    ax.axvline(rate, color=dim, lw=0.6, ls="--")
    ax.set_xlim(0.5, 30)
    ax.set_ylabel("peak to trough, dB", color=dim, fontsize=9)
    ax.set_xlabel("swings per second (Hz)", color=dim, fontsize=9)
    leg = ax.legend(loc="upper right", fontsize=8.5, frameon=False)
    for t in leg.get_texts():
        t.set_color(dim)
    ax.set_title(f"How the engine's gain on that band swings, over {meta['seconds']} s: a peak near {rate} Hz, where the rate drifts by a few percent", color=fg, fontsize=10.5, loc="left")
    for a in fig.axes:
        a.set_facecolor(bg)
        a.tick_params(colors=dim, labelsize=9)
        for sp in a.spines.values():
            sp.set_color(dim)
            sp.set_linewidth(0.5)
    fig.text(0.01, 0.985, f"{meta['track']}, from {meta['offset']} s, {meta['mode']} at its preset depth, rendered by the app's engine", color=dim, fontsize=9, va="top")
    FIG.mkdir(parents=True, exist_ok=True)
    path = FIG / f"engine-pulse-{theme}.png"
    fig.savefig(path, dpi=150, facecolor=bg, bbox_inches="tight")
    plt.close(fig)
    return path


def main():
    meta = json.loads((OUT / "passage.json").read_text())
    for name in ("bypass.wav", "pulse.wav", "pulse-x4.wav"):
        sr, x = load(name)
        print(f"{name}: depth at {meta['rateHz']} Hz {100 * modulation_index(x, sr, meta['band'], meta['rateHz']):.1f} %")
    for theme in ("light", "dark"):
        print("wrote", draw(theme).relative_to(HERE.parent.parent))
    return 0


if __name__ == "__main__":
    sys.exit(main())
