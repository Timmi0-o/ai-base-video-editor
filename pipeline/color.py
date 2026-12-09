"""Automatic color correction and generated look LUTs."""

import subprocess

import numpy as np

from tools import FFMPEG, status

SAMPLE_FRAMES = 24
LUT_SIZE = 33
AUTO_SATURATION = 1.06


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
    low = np.clip(np.percentile(pixels, 0.5, axis=0), 0.0, 0.12)
    high = np.clip(np.percentile(pixels, 99.5, axis=0), 0.72, 1.0)
    stretched = np.clip((pixels - low) / (high - low), 0.0, 1.0)
    means = stretched.mean(axis=0)
    gray = means.mean()
    gains = np.clip(1.0 + (gray / np.maximum(means, 1e-4) - 1.0) * 0.6, 0.85, 1.2)
    return low, high, gains


def levels_filter(low, high, gains):
    parts = []
    for index, channel in enumerate("rgb"):
        gain = gains[index]
        top = high[index] if gain <= 1 else low[index] + (high[index] - low[index]) / gain
        parts.append(f"{channel}imin={low[index]:.4f}:{channel}imax={top:.4f}:{channel}omax={min(gain, 1.0):.4f}")
    saturation = f"clip((val-128)*{AUTO_SATURATION}+128\\,minval\\,maxval)"
    return f"colorlevels={':'.join(parts)},format=yuv420p,lutyuv=u={saturation}:v={saturation}"


def apply_correction(rgb, correction):
    low, high, gains = correction
    rgb = np.clip(np.clip((rgb - low) / (high - low), 0.0, 1.0) * gains, 0.0, 1.0)
    return np.clip(saturate(rgb, AUTO_SATURATION), 0.0, 1.0)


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
