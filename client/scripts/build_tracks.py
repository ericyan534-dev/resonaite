"""Build the demo library from Wikimedia Commons.

For every entry in web/tracks.sources.json this script:
  1. reads the file's licence from the Commons API and from the Licensing
     section of the file page, and refuses anything that is not CC BY or CC0;
  2. downloads the original (cached in --cache);
  3. transcodes it to AAC 160 kbit/s at -16 LUFS (linear gain, no compression);
  4. measures duration (ffprobe) and tempo (librosa beat tracker);
  5. writes web/public/tracks.json and the audio into web/public/audio/.

Requires ffmpeg, ffprobe, numpy and librosa.
Usage: python3 web/scripts/build_tracks.py --cache /tmp/resonaite-originals
"""
from __future__ import annotations

import argparse
import datetime as dt
import html
import json
import os
import re
import subprocess
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

import librosa
import numpy as np

WEB = Path(__file__).resolve().parent.parent
UA = {"User-Agent": "resonaite-library-builder/1.0"}
ACCEPTED = {"CC BY 3.0", "CC BY 4.0", "CC0"}


def fetch(url: str) -> bytes:
    """GET with a pause between requests and backoff on 429, as Wikimedia asks."""
    for attempt in range(6):
        time.sleep(1.0)
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code != 429 or attempt == 5:
                raise
            time.sleep(15 * (attempt + 1))
    raise RuntimeError("unreachable")


def commons_info(file_title: str) -> dict:
    q = urllib.parse.urlencode({
        "action": "query", "format": "json", "titles": file_title, "prop": "imageinfo",
        "iiprop": "url|extmetadata", "iiextmetadatafilter": "LicenseShortName|LicenseUrl",
    })
    page = next(iter(json.loads(fetch(f"https://commons.wikimedia.org/w/api.php?{q}"))["query"]["pages"].values()))
    info = page["imageinfo"][0]
    meta = info["extmetadata"]
    return {"url": info["url"], "license": meta["LicenseShortName"]["value"], "licenseUrl": meta["LicenseUrl"]["value"]}


def licensing_statement(page_url: str) -> str:
    text = fetch(page_url).decode()
    i = text.find('id="Licensing"')
    plain = re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", text[i:i + 6000])))
    m = re.search(r"This file is (?:licensed under the|made available under the) (.+?) (?:license|Public Domain Dedication)", plain)
    if not m:
        raise SystemExit(f"No licensing statement found on {page_url}")
    return m.group(0) + "."


def slug(s: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")


def loudnorm_filter(src: Path) -> tuple[str, float]:
    r = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", str(src), "-af",
                        "loudnorm=I=-16:TP=-1.5:LRA=11:print_format=json", "-f", "null", "-"],
                       capture_output=True, text=True, check=True)
    m = json.loads(r.stderr[r.stderr.rindex("{"):r.stderr.rindex("}") + 1])
    af = ("loudnorm=I=-16:TP=-1.5:LRA=11:linear=true:"
          f"measured_I={m['input_i']}:measured_TP={m['input_tp']}:measured_LRA={m['input_lra']}:"
          f"measured_thresh={m['input_thresh']}:offset={m['target_offset']}")
    return af, float(m["input_i"])


def tempo_of(path: Path) -> tuple[float, float]:
    sr = 22050
    pcm = subprocess.run(["ffmpeg", "-v", "error", "-i", str(path), "-ac", "1", "-ar", str(sr), "-f", "f32le", "-"],
                         capture_output=True, check=True).stdout
    y = np.frombuffer(pcm, dtype=np.float32)
    onset = librosa.onset.onset_strength(y=y, sr=sr)
    tempo, _ = librosa.beat.beat_track(onset_envelope=onset, sr=sr)
    ac = librosa.autocorrelate(onset - onset.mean())
    ac = ac / ac[0]
    lags = np.arange(len(ac)) / (sr / 512)
    clarity = float(ac[(lags >= 0.3) & (lags <= 1.5)].max())
    return float(np.atleast_1d(tempo)[0]), clarity


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--cache", required=True, type=Path)
    args = ap.parse_args()
    args.cache.mkdir(parents=True, exist_ok=True)
    out_audio = WEB / "public" / "audio"
    out_audio.mkdir(parents=True, exist_ok=True)
    today = dt.date.today().isoformat()

    tracks = []
    for entry in json.loads((WEB / "tracks.sources.json").read_text()):
        title, artist, file_title = entry["title"], entry["artist"], entry["commonsFile"]
        page_url = "https://commons.wikimedia.org/wiki/" + urllib.parse.quote(file_title, safe=":/")
        info = commons_info(file_title.replace("_", " "))
        statement = licensing_statement(page_url)
        if info["license"] not in ACCEPTED or "ShareAlike" in statement or "NonCommercial" in statement:
            raise SystemExit(f"Refusing {title}: {info['license']} / {statement}")

        tid = slug(f"{artist}-{title}")
        original = args.cache / (tid + Path(urllib.parse.urlparse(info["url"]).path).suffix)
        if not original.exists():
            original.write_bytes(fetch(info["url"]))

        af, input_lufs = loudnorm_filter(original)
        dst = out_audio / f"{tid}.m4a"
        subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(original), "-af", af,
                        "-ar", "48000", "-ac", "2", "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart",
                        "-map_metadata", "-1", str(dst)], check=True)
        duration = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration",
                                         "-of", "csv=p=0", str(dst)], capture_output=True, text=True, check=True).stdout)
        tempo, clarity = tempo_of(dst)
        tracks.append({
            "id": tid, "title": title, "artist": artist, "file": f"audio/{tid}.m4a",
            "durationSeconds": round(duration, 1), "tempoBpm": round(tempo, 1), "pulseClarity": round(clarity, 2),
            "sizeBytes": dst.stat().st_size,
            "sourceUrl": page_url, "originalFileUrl": info["url"].split("?")[0],
            "license": info["license"], "licenseUrl": info["licenseUrl"], "licenseStatement": statement,
            "dateChecked": today, "inputLoudnessLufs": input_lufs,
            "changes": "Transcoded to AAC 160 kbit/s and gain-adjusted to -16 LUFS (linear gain, no compression).",
        })
        print(f"{title:18} {duration:6.1f}s {tempo:6.1f} BPM clarity {clarity:.2f} {info['license']}")

    manifest = {
        "generated": today,
        "method": {
            "tempo": "librosa beat_track on the onset-strength envelope; pulseClarity is the peak of the "
                     "normalised onset autocorrelation between 40 and 200 BPM (near 0: no steady pulse).",
            "loudness": "ffmpeg loudnorm, two passes, linear mode, target -16 LUFS integrated, -1.5 dBTP.",
        },
        "tracks": tracks,
    }
    (WEB / "public" / "tracks.json").write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n")


if __name__ == "__main__":
    main()
