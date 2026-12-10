#!/usr/bin/env python3
"""Local FLUX cover from the current frame. No ffmpeg text overlay."""

import argparse
import json
import subprocess
import sys
import tempfile
from pathlib import Path

from cache import CACHE_DIR, digest, source_identity
from tools import FFMPEG

MODEL = "dhairyashil/FLUX.1-schnell-mflux-4bit"
WIDTH = 768
HEIGHT = 432

PROMPTS = {
    "headline": (
        "cinematic youtube thumbnail of the same person, dramatic light, "
        'one huge bold title that reads exactly "{title}", no other words'
    ),
    "quote": (
        "editorial thumbnail of the same person, soft light, "
        'one short quote in large letters that reads exactly "{title}", no other words'
    ),
    "thesis": (
        "bold lecture thumbnail of the same person, clear light, "
        'one big thesis in large letters that reads exactly "{title}", no other words'
    ),
    "clean": "clean cinematic photograph of the same person, natural light, no text, no letters, no logo, no watermark",
    "cinema": "anamorphic film still of the same person, shallow depth of field, no text, no letters, no logo",
    "punch": "high contrast poster photograph of the same person, graphic light, no text, no letters, no logo",
}

TEXT_PRESETS = {"headline", "quote", "thesis"}


def die(message):
    print(message, file=sys.stderr)
    raise SystemExit(1)


def grab_frame(source, at, dest):
    grabbed = subprocess.run(
        [
            FFMPEG,
            "-hide_banner",
            "-loglevel",
            "error",
            "-y",
            "-ss",
            f"{max(0.0, at):.2f}",
            "-i",
            str(source),
            "-frames:v",
            "1",
            str(dest),
        ],
        capture_output=True,
        text=True,
        check=False,
    )
    if grabbed.returncode != 0 or not dest.is_file():
        reason = (grabbed.stderr or "").strip().splitlines()
        die(reason[-1] if reason else "Не удалось взять кадр")


def prompt_for(preset, title):
    template = PROMPTS.get(preset)
    if template is None:
        die("Неизвестный стиль обложки")
    if preset in TEXT_PRESETS:
        if not title:
            die("Для обложки с текстом нужна короткая фраза")
        return template.format(title=title)
    return template


def generate(frame, prompt, dest):
    from mflux.models.common.config.model_config import ModelConfig
    from mflux.models.flux.variants.txt2img.flux import Flux1

    held = sys.stdout
    sys.stdout = sys.stderr
    try:
        flux = Flux1(quantize=4, model_path=MODEL, model_config=ModelConfig.schnell())
        image = flux.generate_image(
            seed=7,
            prompt=prompt,
            num_inference_steps=4,
            height=HEIGHT,
            width=WIDTH,
            image_path=str(frame),
            image_strength=0.42,
        )
        image.save(dest, overwrite=True)
    finally:
        sys.stdout = held


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", required=True)
    parser.add_argument("--preset", required=True)
    parser.add_argument("--title", default="")
    parser.add_argument("--time", type=float, default=0)
    args = parser.parse_args()

    source = Path(args.input)
    if not source.is_file():
        die("Видео не найдено")
    title = " ".join(args.title.split())[:80]
    title = title.replace('"', "").replace("\\", "")
    prompt = prompt_for(args.preset, title)
    key = digest("poster-v1", source_identity(source), args.preset, title, round(max(0.0, args.time), 1))
    dest = CACHE_DIR / "posters" / f"{key}.jpg"
    dest.parent.mkdir(parents=True, exist_ok=True)
    if dest.is_file() and dest.stat().st_size > 0:
        print(json.dumps({"path": str(dest)}, ensure_ascii=False), flush=True)
        return

    with tempfile.TemporaryDirectory() as folder:
        frame = Path(folder) / "frame.jpg"
        grab_frame(source, args.time, frame)
        try:
            generate(frame, prompt, dest)
        except SystemExit:
            raise
        except Exception as error:
            die(str(error) or "Не удалось сгенерировать обложку")
    if not dest.is_file():
        die("Обложка не сохранилась")
    print(json.dumps({"path": str(dest)}, ensure_ascii=False), flush=True)


if __name__ == "__main__":
    main()
