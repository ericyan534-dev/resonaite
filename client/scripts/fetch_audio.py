"""
Fetches the fifteen library pieces named in public/tracks.json from Wikimedia
Commons and transcodes them the way the app's files were made: AAC 160 kbit/s,
48 kHz stereo, brought to -16 LUFS with one linear gain from the loudness
recorded for each original. Needs Python 3.9+ and ffmpeg; nothing else.

    python3 client/scripts/fetch_audio.py

Files already present are skipped. Originals are cached in client/.audio-cache.
(build_tracks.py is the script that chose the pieces, checked each licence and
measured tempo and loudness; this one only reproduces its audio.)
"""
from __future__ import annotations

import json
import subprocess
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

CLIENT = Path(__file__).resolve().parent.parent
TRACKS = CLIENT / "public" / "tracks.json"
CACHE = CLIENT / ".audio-cache"
UA = {"User-Agent": "resonaite-audio-fetch/1.0"}


def fetch(url: str) -> bytes:
    """GET with a pause between requests and backoff on 429, as Wikimedia asks."""
    for attempt in range(6):
        time.sleep(1.0)
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=120) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code != 429 or attempt == 5:
                raise
            time.sleep(15 * (attempt + 1))
    raise RuntimeError("unreachable")


def main() -> int:
    tracks = json.loads(TRACKS.read_text())["tracks"]
    CACHE.mkdir(exist_ok=True)
    for t in tracks:
        dst = CLIENT / "public" / t["file"]
        if dst.exists():
            print(f"have  {t['title']}")
            continue
        dst.parent.mkdir(parents=True, exist_ok=True)
        original = CACHE / (t["id"] + Path(t["originalFileUrl"]).suffix)
        if not original.exists():
            print(f"get   {t['title']}, {t['artist']} ({t['license']})")
            original.write_bytes(fetch(t["originalFileUrl"]))
        gain = -16.0 - float(t["inputLoudnessLufs"])
        subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(original),
                        "-af", f"volume={gain:.2f}dB", "-ar", "48000", "-ac", "2", "-c:a", "aac", "-b:a", "160k",
                        "-movflags", "+faststart", "-map_metadata", "-1", str(dst)], check=True)
        print(f"made  {t['file']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
