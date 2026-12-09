"""Automatic color correction and generated look LUTs."""

import subprocess

import numpy as np

from tools import FFMPEG, status

SAMPLE_FRAMES = 24
LUT_SIZE = 33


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


def auto_color_filter(source, segments):
    frames = sample_frames(source, segments)
    if not frames:
        return None
    pixels = np.concatenate([frame.reshape(-1, 3) for frame in frames]).astype(np.float64) / 255.0
    low = np.clip(np.percentile(pixels, 0.5, axis=0), 0.0, 0.12)
    high = np.clip(np.percentile(pixels, 99.5, axis=0), 0.72, 1.0)
    stretched = np.clip((pixels - low) / (high - low), 0.0, 1.0)
    means = stretched.mean(axis=0)
    gray = means.mean()
    gains = np.clip(1.0 + (gray / np.maximum(means, 1e-4) - 1.0) * 0.6, 0.85, 1.2)
    levels = ":".join(
        f"{channel}imin={low[index]:.4f}:{channel}imax={high[index]:.4f}"
        for index, channel in enumerate("rgb")
    )
    mixer = f"rr={gains[0]:.4f}:gg={gains[1]:.4f}:bb={gains[2]:.4f}"
    return f"colorlevels={levels},colorchannelmixer={mixer},eq=saturation=1.06"


def luminance(rgb):
    return rgb[..., 0] * 0.2126 + rgb[..., 1] * 0.7152 + rgb[..., 2] * 0.0722


def saturate(rgb, amount):
    luma = luminance(rgb)[..., None]
    return luma + (rgb - luma) * amount


def s_curve(rgb, amount):
    smooth = rgb * rgb * (3 - 2 * rgb)
    return rgb + (smooth - rgb) * amount


def grade(rgb, look):
    if look == "film":
        rgb = s_curve(rgb, 0.35)
        luma = luminance(rgb)[..., None]
        shadows = (1 - luma) ** 2
        highlights = luma**2
        rgb = rgb + shadows * np.array([-0.035, 0.005, 0.045]) + highlights * np.array([0.045, 0.012, -0.035])
        rgb = saturate(rgb, 0.9)
        return 0.03 + rgb * 0.95
    if look == "warm":
        rgb = rgb * np.array([1.05, 1.01, 0.92]) + np.array([0.012, 0.004, 0.0])
        return s_curve(saturate(rgb, 1.05), 0.15)
    rgb = rgb * np.array([0.94, 1.0, 1.06]) + np.array([0.0, 0.004, 0.014])
    return s_curve(saturate(rgb, 0.95), 0.15)


def write_lut(look, path):
    axis = np.linspace(0.0, 1.0, LUT_SIZE)
    blue, green, red = np.meshgrid(axis, axis, axis, indexing="ij")
    rgb = np.stack([red, green, blue], axis=-1).reshape(-1, 3)
    graded = np.clip(grade(rgb, look), 0.0, 1.0)
    lines = [f"LUT_3D_SIZE {LUT_SIZE}"]
    lines.extend(f"{r:.6f} {g:.6f} {b:.6f}" for r, g, b in graded)
    path.write_text("\n".join(lines) + "\n", encoding="ascii")


def build_color_filter(source, segments, work, auto, look):
    steps = []
    if auto:
        status("Подбираю цвет")
        corrected = auto_color_filter(source, segments)
        if corrected:
            steps.append(corrected)
    if look != "none":
        lut = work / f"{look}.cube"
        write_lut(look, lut)
        steps.append(f"lut3d=file={lut}:interp=tetrahedral")
    return ",".join(steps) or None
