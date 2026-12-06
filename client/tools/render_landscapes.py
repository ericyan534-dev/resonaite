"""Render the four seamless sRGB motion plates from the lossless portfolio masters.

Run with Python, Pillow, NumPy, SciPy, Numba and ffmpeg. The browser plays the
finished H.264 files with native video decoding. Coordinates below are fractions
of the original print, so a portrait crop gets the same movement as a wide one.
"""

import argparse
from math import cos, exp, pi, sin
from pathlib import Path
import subprocess

import numpy as np
from numba import njit, prange
from PIL import Image, ImageDraw, ImageFilter
from scipy.ndimage import gaussian_filter


CLIENT = Path(__file__).resolve().parents[1]
MASTERS = CLIENT.parent / "portfolio" / "landscape-masters"
OUTPUT = CLIENT / "public" / "landscapes"
PLACES = ("forest", "ocean", "mountain", "desert")
TAU = 2 * pi
SECONDS = 10
FPS = 24


def shape(points, width, height, feather):
    image = Image.new("L", (width, height))
    ImageDraw.Draw(image).polygon([(x * width, y * height) for x, y in points], fill=255)
    return np.asarray(image.filter(ImageFilter.GaussianBlur(feather * width)), dtype=np.float32) / 255


def features(place, width, height):
    y, x = np.mgrid[:height, :width].astype(np.float32)
    x /= width
    y /= height
    fields = np.zeros((height, width, 4), dtype=np.float32)

    def mask(points, feather=0.003):
        return shape(points, width, height, feather)

    if place == "forest":
        # Water begins at the sloping shore. Leave the near branches and rocks dry.
        fields[:, :, 0] = mask(
            [
                (0.255, 0.683),
                (0.46, 0.624),
                (0.66, 0.566),
                (0.825, 0.531),
                (0.78, 0.591),
                (0.825, 0.60),
                (0.887, 0.618),
                (0.961, 0.626),
                (0.928, 0.693),
                (0.942, 0.74),
                (0.897, 0.797),
                (0.845, 0.824),
                (0.891, 0.837),
                (0.787, 0.881),
                (0.724, 0.942),
                (0.664, 0.91),
                (0.617, 1),
                (0.423, 1),
                (0.411, 0.947),
                (0.382, 0.91),
                (0.29, 0.862),
                (0.272, 0.789),
                (0.376, 0.731),
                (0.327, 0.699),
            ]
        )
        fields[:, :, 1] = mask(
            [
                (0.642, 0.337),
                (0.745, 0.265),
                (0.774, 0.209),
                (0.795, 0.141),
                (0.828, 0.244),
                (0.856, 0.327),
                (0.898, 0.366),
                (0.893, 0.401),
                (0.812, 0.378),
                (0.902, 0.522),
                (0.88, 0.531),
                (0.773, 0.401),
                (0.701, 0.436),
                (0.727, 0.365),
                (0.646, 0.384),
            ],
            0.008,
        )
        # Broken fog crosses distant woods behind the lit fir.
        fields[:, :, 2] = mask(
            [
                (0.35, 0.394),
                (0.46, 0.31),
                (0.55, 0.312),
                (0.63, 0.276),
                (0.716, 0.249),
                (0.745, 0.325),
                (0.687, 0.39),
                (0.53, 0.489),
                (0.453, 0.48),
                (0.367, 0.46),
            ],
            0.033,
        )
    elif place == "ocean":
        water = mask(
            [
                (0, 0.16),
                (0.307, 0.169),
                (0.466, 0.204),
                (0.589, 0.218),
                (0.596, 0.25),
                (0.551, 0.376),
                (0.542, 0.445),
                (0.515, 0.505),
                (0.507, 0.568),
                (0.55, 0.609),
                (0.633, 0.615),
                (0.689, 0.578),
                (0.753, 0.617),
                (0.758, 0.686),
                (0.735, 0.748),
                (0.69, 0.834),
                (0.67, 0.908),
                (0.644, 1),
                (0, 1),
            ],
            0.004,
        )
        hole = mask(
            [
                (0.643, 0.551),
                (0.655, 0.455),
                (0.678, 0.397),
                (0.716, 0.370),
                (0.745, 0.413),
                (0.749, 0.49),
                (0.72, 0.54),
                (0.672, 0.569),
            ],
            0.004,
        )
        fields[:, :, 0] = np.maximum(water, hole)
        # Tangents in the actual curling current. Flow the ink along the curve
        # with two overlapping advection phases, keeping the arch itself rigid.
        line = [
            (0, 0.99),
            (0.22, 0.975),
            (0.42, 0.916),
            (0.56, 0.87),
            (0.665, 0.806),
            (0.697, 0.751),
            (0.676, 0.699),
            (0.608, 0.649),
            (0.513, 0.623),
            (0.443, 0.6),
            (0.411, 0.567),
            (0.432, 0.54),
            (0.508, 0.521),
        ]
        nearest = np.full_like(x, np.inf)
        for (ax, ay), (bx, by) in zip(line, line[1:]):
            vx, vy = bx - ax, by - ay
            fraction = np.clip(((x - ax) * vx + (y - ay) * vy) / (vx * vx + vy * vy), 0, 1)
            dist = (x - ax - fraction * vx) ** 2 + (y - ay - fraction * vy) ** 2
            closer = dist < nearest
            length = np.hypot(vx, vy)
            fields[:, :, 1][closer] = vx / length
            fields[:, :, 2][closer] = vy / length
            nearest = np.minimum(nearest, dist)
        for channel in (1, 2):
            fields[:, :, channel] = gaussian_filter(fields[:, :, channel], width * 0.017)
        fields[:, :, 3] = np.exp(-nearest / 0.012)
        fields[:, :, 1] = fields[:, :, 1] * fields[:, :, 3] + 0.6 * (1 - fields[:, :, 3])
        fields[:, :, 2] = fields[:, :, 2] * fields[:, :, 3] - 0.16 * (1 - fields[:, :, 3])
    elif place == "mountain":
        fields[:, :, 0] = mask(
            [
                (0.02, 0.09),
                (0.31, 0.08),
                (0.56, 0.125),
                (0.74, 0.015),
                (0.85, 0.005),
                (0.956, 0.08),
                (1, 0.12),
                (1, 0.31),
                (0.81, 0.33),
                (0.716, 0.383),
                (0.574, 0.44),
                (0.425, 0.55),
                (0.31, 0.610),
                (0.21, 0.64),
                (0.105, 0.51),
                (0.016, 0.45),
            ],
            0.029,
        )
        fields[:, :, 1] = mask(
            [
                (0.075, 0.93),
                (0.306, 0.899),
                (0.531, 0.857),
                (0.998, 0.85),
                (1, 1),
                (0.33, 1),
                (0.195, 0.969),
            ],
            0.004,
        )
    else:
        upper = np.interp(
            x[0],
            [0, 0.05, 0.10, 0.14, 0.162, 0.18, 0.202, 0.25, 0.30, 0.4, 0.6, 0.85, 1],
            [0.288, 0.25, 0.23, 0.225, 0.225, 0.24, 0.274, 0.331, 0.367, 0.42, 0.491, 0.574, 0.645],
        )
        lower = np.interp(
            x[0],
            [0, 0.1, 0.12, 0.14, 0.2, 0.29, 0.4, 0.54, 0.69, 0.83, 1],
            [0.29, 0.30, 0.32, 0.355, 0.40, 0.46, 0.525, 0.657, 0.776, 0.854, 0.965],
        )
        fields[:, :, 0] = y - upper
        fields[:, :, 1] = y - lower
        # Advected dust rises from this actual point on the crest. The plume
        # extends into open air and thins as it leaves the sand.
        fields[:, :, 2] = y - (
            0.226
            - 0.022 * np.sin(np.pi * np.clip((x - 0.13) / 0.54, 0, 1))
            - 0.05 * np.maximum(x - 0.14, 0)
        )
        fields[:, :, 3] = mask(
            [
                (0.54, 0.423),
                (0.744, 0.361),
                (0.89, 0.34),
                (0.992, 0.35),
                (1, 0.527),
                (0.79, 0.49),
                (0.572, 0.482),
            ],
            0.018,
        )
    return fields


def noise_plate(seed):
    rng = np.random.default_rng(seed)
    noise = np.zeros((512, 512), dtype=np.float32)
    for radius, weight in [(27, 0.46), (12, 0.28), (5, 0.16), (2, 0.07), (0.8, 0.03)]:
        layer = gaussian_filter(rng.standard_normal(noise.shape).astype(np.float32), radius, mode="wrap")
        noise += weight * layer / layer.std()
    return np.clip(noise * 0.23 + 0.5, 0, 1)


@njit(inline="always")
def smooth(a, b, x):
    x = min(1.0, max(0.0, (x - a) / (b - a)))
    return x * x * (3 - 2 * x)


@njit(inline="always")
def cloud(noise, x, y):
    # Bilinear wrap, including the final sample on each axis.
    u, v = (x % 1.0) * 512.0, (y % 1.0) * 512.0
    i, j = int(u), int(v)
    fx, fy = u - i, v - j
    return ((1 - fx) * noise[j, i] + fx * noise[j, (i + 1) % 512]) * (1 - fy) + (
        (1 - fx) * noise[(j + 1) % 512, i] + fx * noise[(j + 1) % 512, (i + 1) % 512]
    ) * fy


@njit(inline="always")
def ink(plate, x, y, channel):
    h, w = plate.shape[:2]
    x = min(w - 1.001, max(0.0, x))
    y = min(h - 1.001, max(0.0, y))
    i, j = int(x), int(y)
    a, b = x - i, y - j
    return ((1 - a) * plate[j, i, channel] + a * plate[j, i + 1, channel]) * (1 - b) + (
        (1 - a) * plate[j + 1, i, channel] + a * plate[j + 1, i + 1, channel]
    ) * b


@njit(parallel=True, cache=True)
def render(plate, maps, noise, place, phase):
    h, w = plate.shape[:2]
    frame = np.empty_like(plate)
    angle = TAU * phase
    for iy in prange(h):
        y = iy / h
        for ix in range(w):
            x = ix / w
            a, b, c, d = maps[iy, ix]
            dx = dy = dx2 = dy2 = blend = veil = light = 0.0
            red, green, blue = 242.0, 234.0, 211.0
            if place == 0:
                # The reflection moves in short wavelets, with increasing
                # excursion towards the viewer. The tree bends about its root.
                if a > 0.001:
                    depth = 0.32 + 0.68 * smooth(0.53, 0.98, y)
                    ripple = sin(188 * y + 4 * sin(9 * x) - angle * 3) + 0.43 * sin(
                        327 * y + 18 * x + angle * 2
                    )
                    dx = a * depth * 0.0052 * ripple
                    dy = (
                        a
                        * depth
                        * 0.0032
                        * (sin(153 * y - 8 * x - angle * 2) + 0.32 * sin(287 * y + angle * 3))
                    )
                    light = (
                        a
                        * depth
                        * (4.5 * sin(216 * y - 11 * x - angle * 3) + 2 * sin(81 * y + 4 * x + angle))
                    )
                if b > 0.001:
                    sway = b * smooth(0.0, 0.36, 0.53 - y)
                    dx += sway * 0.0039 * (sin(angle + 8 * y) + 0.36 * sin(2 * angle + 22 * y))
                    dy += sway * 0.0014 * sin(angle + 6 * x)
                if c > 0.001:
                    mist = cloud(noise, 2.1 * x - phase, 4 * y + 0.06 * sin(angle))
                    veil = c * 0.18 * smooth(0.21, 0.78, mist)
            elif place == 1:
                if a > 0.001:
                    # The midpoint of each phase is strongest. At its wrap its
                    # weight is zero, so the tide has no visible reset.
                    t1 = (phase * 2 + 0.12 * sin(5 * y)) % 1.0
                    t2 = (t1 + 0.5) % 1.0
                    blend = 0.5 + 0.5 * cos(TAU * t1)
                    swell = (0.34 + 0.66 * d) * sin(46 * y + 12 * x + sin(14 * x) - angle * 2)
                    length = 0.013 + 0.050 * d
                    dx = -a * b * (t1 - 0.5) * length
                    dx2 = -a * b * (t2 - 0.5) * length
                    dy = -a * c * (t1 - 0.5) * length * 1.45 + a * 0.0037 * swell
                    dy2 = -a * c * (t2 - 0.5) * length * 1.45 + a * 0.0037 * swell
                    light = a * (
                        (0.9 + 1.9 * d) * sin(74 * y + 9 * x - angle * 3)
                        + 4.5 * d * sin(22 * x + 23 * y - angle * 2)
                    )
            elif place == 2:
                if a > 0.001:
                    # Two winds cross at different depths. Cream paper is
                    # revealed through the moving bank while rock edges hold.
                    altitude = y + 0.31 * x
                    height = exp(-(((altitude - 0.42 - 0.018 * sin(angle + 4 * x)) / 0.13) ** 2))
                    front = cloud(noise, 1.6 * x - phase, 2.8 * y + 0.14 * sin(angle))
                    back = cloud(noise, 0.93 * x - phase, 2.1 * y + 0.28)
                    # Carry the light lithographic marks along with the cloud.
                    # Dark ridge boundaries keep their original registration.
                    luminance = (
                        plate[iy, ix, 0] * 0.30 + plate[iy, ix, 1] * 0.59 + plate[iy, ix, 2] * 0.11
                    ) / 255
                    drift = a * height * smooth(0.55, 0.82, luminance)
                    t1 = phase
                    t2 = (phase + 0.5) % 1.0
                    blend = 0.5 + 0.5 * cos(TAU * t1)
                    dx = -drift * (t1 - 0.5) * 0.072
                    dx2 = -drift * (t2 - 0.5) * 0.072
                    dy = drift * (t1 - 0.5) * 0.014
                    dy2 = drift * (t2 - 0.5) * 0.014
                    veil = (
                        a * height * (0.45 * smooth(0.22, 0.74, front) + 0.2 * smooth(0.23, 0.79, back))
                    )
                    light = a * height * (front - 0.5) * 20
                    red, green, blue = 250.0, 239.0, 219.0
                if b > 0.001:
                    dy = b * 0.0021 * (sin(205 * y + 17 * x - angle * 2) + 0.32 * sin(335 * y + angle))
                    dx = b * 0.0028 * sin(199 * y - angle * 2)
            else:
                if d > 0.001:
                    dy = d * 0.0025 * (sin(85 * x - angle * 3) + 0.35 * sin(174 * x + angle * 2))
                # Wind issues from the lip and breaks into translucent,
                # fast-moving streamers. Beyond it the sand face stays solid.
                source = smooth(0.10, 0.19, x) * (1 - smooth(0.51, 0.70, x))
                if source > 0.001 and abs(c) < 0.115:
                    gust = cloud(noise, 2.9 * x - phase * 2, 7 * y + 0.10 * sin(angle))
                    thread = cloud(noise, 3.8 * x - phase * 3, 15 * y + 0.11 * cos(angle * 2))
                    spread = smooth(0.13, 0.47, x)
                    width = 0.008 + 0.042 * spread
                    # The gust travels away from the lip. A dense ochre core
                    # curls under an illuminated edge and breaks into grains.
                    gust_height = 0.026 * spread * sin(23 * x - 2 * angle + 2.2 * gust)
                    height = c + gust_height + (gust - 0.5) * width * 2.0
                    plume = exp(-((height / width) ** 2))
                    veil = source * plume * (0.23 + 0.62 * smooth(0.19, 0.70, gust))
                    edge = smooth(-0.18, 0.67, -height / width + 0.55 * (thread - 0.5))
                    red, green, blue = 185 + 70 * edge, 116 + 111 * edge, 72 + 101 * edge
                if a > 0 and b < 0:
                    across = smooth(0.0, 0.025, a) * (1 - smooth(-0.022, 0.0, b))
                    grain = cloud(noise, 3.2 * x - phase * 3, 9 * y - 0.6 * x)
                    # Fine saltation follows the long face, still readable in
                    # the portrait crop where the distant mesa is out of view.
                    ribbons = cloud(noise, 4 * x - phase * 2, 17 * y - 5 * x + 0.13 * sin(angle))
                    light += across * ((grain - 0.5) * 29 + (ribbons - 0.5) * 13)
            for k in range(3):
                value = ink(plate, ix + dx * w, iy + dy * h, k) if dx or dy else float(plate[iy, ix, k])
                if blend:
                    value = value * (1 - blend) + ink(plate, ix + dx2 * w, iy + dy2 * h, k) * blend
                pigment = red if k == 0 else green if k == 1 else blue
                frame[iy, ix, k] = min(255, max(0, (value + light) * (1 - veil) + pigment * veil))
    return frame


def sand_streams(frame, particles, phase):
    h, w = frame.shape[:2]
    image = Image.fromarray(frame)
    draw = ImageDraw.Draw(image, "RGBA")
    for start, speed, reach, alt, sway, alpha in particles:
        t = (phase * speed + start) % 1
        # Dust emerges in narrow, wind-aligned strokes at the curled crest.
        x = 0.13 + reach * t
        y = 0.224 - alt * sin(pi * t) - 0.022 * t + sway * t * sin(TAU * (phase * 2 + start + t))
        fade = sin(pi * t) ** 1.6
        px, py = x * w, y * h
        draw.line(
            (px, py, px + w * (0.0007 + 0.0015 * t), py - h * 0.0004),
            fill=(252, 221, 169, int(alpha * fade)),
            width=1,
        )
    return np.asarray(image)


def build(place, args):
    width = args.width
    height = 2 * round(width * 941 / 1672 / 2)
    size = (width, height)
    plate = np.asarray(
        Image.open(MASTERS / f"{place}.png").convert("RGB").resize(size, Image.Resampling.LANCZOS)
    )
    maps = features(place, width, height)
    noise = noise_plate(8261 + PLACES.index(place))
    rng = np.random.default_rng(341)
    dust = np.column_stack(
        [
            rng.random(420),
            rng.choice([1, 2, 3], 420),
            rng.uniform(0.10, 0.42, 420),
            rng.uniform(0.007, 0.074, 420),
            rng.uniform(-0.016, 0.016, 420),
            rng.uniform(32, 128, 420),
        ]
    )
    target = args.output / f"{place}-motion.mp4"
    temp = target.with_suffix(".part.mp4")
    total = FPS * SECONDS
    command = [
        "ffmpeg",
        "-v",
        "error",
        "-y",
        "-f",
        "rawvideo",
        "-pix_fmt",
        "rgb24",
        "-s",
        f"{width}x{height}",
        "-r",
        str(FPS),
        "-i",
        "pipe:0",
        "-an",
        "-c:v",
        "libx264",
        "-threads",
        "3",
        "-preset",
        "medium",
        "-crf",
        "19",
        "-pix_fmt",
        "yuv420p",
        "-vf",
        "scale=out_color_matrix=bt709",
        "-colorspace",
        "bt709",
        "-color_primaries",
        "bt709",
        "-color_trc",
        "iec61966-2-1",
        "-movflags",
        "+faststart",
        str(temp),
    ]
    with subprocess.Popen(command, stdin=subprocess.PIPE) as encoder:
        for i in range(total):
            frame = render(plate, maps, noise, PLACES.index(place), i / total)
            if place == "desert":
                frame = sand_streams(frame, dust, i / total)
            encoder.stdin.write(frame.tobytes())
        encoder.stdin.close()
        if encoder.wait():
            raise RuntimeError(f"Could not encode {place}")
    temp.replace(target)
    print(f"{target.name}  {target.stat().st_size:,} bytes", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("places", nargs="*", default=list(PLACES))
    parser.add_argument("--width", type=int, default=1440)
    parser.add_argument("--output", type=Path, default=OUTPUT)
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    for place in args.places:
        if place not in PLACES:
            parser.error(f"Unknown print: {place}")
        build(place, args)
