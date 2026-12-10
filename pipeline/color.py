"""Automatic color correction and generated look LUTs."""

import subprocess

import numpy as np

from tools import FFMPEG, status

SAMPLE_FRAMES = 24
LUT_SIZE = 33
# White balance only nudges neutrals. A full gray-world pass treats skin as a color cast and turns it green.
WB_STRENGTH = 0.35
WB_LIMIT = 0.015


def sample_frames(source, segments):
    times = []
    for index in np.linspace(0, len(segments) - 1, num=min(SAMPLE_FRAMES, len(segments))):
        start, end = segments[int(round(index))]
        times.append((start + end) / 2)
    frames = []
    for time in times:
        result = subprocess.run(
            [
                FFMPEG,
                "-v",
                "error",
                "-ss",
                f"{time:.3f}",
                "-i",
                str(source),
                "-frames:v",
                "1",
                "-vf",
                "scale=192:108",
                "-f",
                "rawvideo",
                "-pix_fmt",
                "rgb24",
                "-",
            ],
            capture_output=True,
        )
        if result.returncode == 0 and len(result.stdout) == 192 * 108 * 3:
            frames.append(np.frombuffer(result.stdout, dtype=np.uint8).reshape(108, 192, 3))
    return frames


def measure_correction(source, segments):
    frames = sample_frames(source, segments)
    if not frames:
        return None
    pixels = np.concatenate([frame.reshape(-1, 3) for frame in frames]).astype(np.float64) / 255.0
    luma = luminance(pixels)
    # One black and white point for all channels, so contrast does not repaint skin.
    low = float(np.clip(np.percentile(luma, 0.4), 0.0, 0.05))
    high = float(np.clip(np.percentile(luma, 99.7), 0.92, 1.0))
    span = max(high - low, 1e-4)
    peak = pixels.max(axis=-1)
    chroma = (peak - pixels.min(axis=-1)) / np.maximum(peak, 1e-4)
    neutral = (chroma < 0.08) & (luma > 0.3) & (luma < 0.8)
    gains = np.ones(3)
    if neutral.mean() > 0.03:
        means = pixels[neutral].mean(axis=0)
        toward = means.mean() / np.maximum(means, 1e-4)
        gains = np.clip(1.0 + (toward - 1.0) * WB_STRENGTH, 1.0 - WB_LIMIT, 1.0 + WB_LIMIT)
        gains[1] = min(gains[1], gains[0])
    return low, high, gains, span


def levels_filter(low, high, gains, span):
    parts = []
    for index, channel in enumerate("rgb"):
        gain = float(gains[index])
        # colorlevels rejects omax above 1. A gain above 1 is the same curve with an earlier white point.
        if gain > 1.0:
            imax = low + span / gain
            omax = 1.0
        else:
            imax = high
            omax = gain
        imax = min(1.0, max(low + 1e-4, imax))
        omax = min(1.0, max(0.0, omax))
        parts.append(f"{channel}imin={low:.4f}:{channel}imax={imax:.4f}:{channel}omax={omax:.4f}")
    return "colorlevels=" + ":".join(parts)


def apply_correction(rgb, correction):
    low, high, gains, span = correction
    return np.clip((rgb - low) / span * gains, 0.0, 1.0)


def luminance(rgb):
    return rgb[..., 0] * 0.2126 + rgb[..., 1] * 0.7152 + rgb[..., 2] * 0.0722


def saturate(rgb, amount):
    luma = luminance(rgb)[..., None]
    return luma + (rgb - luma) * amount


def s_curve(rgb, amount):
    smooth = rgb * rgb * (3 - 2 * rgb)
    return rgb + (smooth - rgb) * amount


def split_tone(rgb, shadow, highlight):
    luma = luminance(rgb)[..., None]
    return rgb + (1.0 - luma) ** 2 * shadow + luma**2 * highlight


def grade(rgb, look):
    if look == "clean":
        return saturate(s_curve(rgb, 0.2), 1.04)
    if look == "film":
        rgb = split_tone(s_curve(rgb, 0.32), np.array([-0.03, 0.0, 0.04]), np.array([0.04, 0.008, -0.03]))
        return 0.035 + saturate(rgb, 0.9) * 0.93
    if look == "sunset":
        rgb = split_tone(s_curve(rgb, 0.28), np.array([-0.04, 0.01, 0.07]), np.array([0.07, 0.02, -0.05]))
        warmth = np.clip((rgb[..., 0] - rgb[..., 2]) * 1.4, 0.0, 1.0)[..., None]
        rgb = rgb + warmth * np.array([0.025, 0.0, -0.03])
        return saturate(rgb, 1.08)
    if look == "warm":
        rgb = rgb * np.array([1.06, 1.02, 0.9]) + np.array([0.012, 0.004, 0.0])
        return s_curve(saturate(rgb, 1.04), 0.16)
    if look == "cool":
        rgb = rgb * np.array([0.94, 0.98, 1.06]) + np.array([0.0, 0.0, 0.012])
        return s_curve(saturate(rgb, 0.98), 0.16)
    if look == "fade":
        rgb = 0.09 + s_curve(rgb, 0.12) * 0.82
        return saturate(rgb, 0.78)
    if look == "vivid":
        return saturate(s_curve(rgb, 0.4), 1.2)
    return rgb


def write_lut(look, correction, path):
    axis = np.linspace(0.0, 1.0, LUT_SIZE)
    blue, green, red = np.meshgrid(axis, axis, axis, indexing="ij")
    rgb = np.stack([red, green, blue], axis=-1).reshape(-1, 3)
    if correction:
        rgb = apply_correction(rgb, correction)
    graded = np.clip(grade(rgb, look), 0.0, 1.0)
    lines = [f"LUT_3D_SIZE {LUT_SIZE}"]
    lines.extend(f"{r:.6f} {g:.6f} {b:.6f}" for r, g, b in graded)
    path.write_text("\n".join(lines) + "\n", encoding="ascii")


def build_color_filter(source, segments, work, auto, look):
    correction = None
    if auto:
        status("Подбираю цвет")
        correction = measure_correction(source, segments)
    if look != "none":
        lut = work / f"{look}.cube"
        write_lut(look, correction, lut)
        return f"lut3d=file={lut}:interp=tetrahedral"
    if correction:
        return levels_filter(*correction)
    return None
