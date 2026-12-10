#!/usr/bin/env python3
"""Duration, frame size and a small preview frame for the recent videos list."""

import argparse
import json
import subprocess
import sys
from pathlib import Path

from cache import CACHE_DIR, digest, read_json, source_identity, write_json
from tools import FFMPEG, FFPROBE

THUMB_WIDTH = 480


def probe_info(source):
    result = subprocess.run(
        [
            FFPROBE,
            "-v",
            "error",
            "-select_streams",
            "v:0",
            "-show_entries",
            "format=duration:stream=width,height",
            "-of",
            "json",
            str(source),
        ],
        capture_output=True,
        text=True,
        check=True,
    )
    payload = json.loads(result.stdout)
    stream = (payload.get("streams") or [{}])[0]
    return {
        "duration": float(payload["format"]["duration"]),
        "width": int(stream.get("width") or 0),
        "height": int(stream.get("height") or 0),
    }


def video_info(source):
    key = digest("thumb", source_identity(source), THUMB_WIDTH)
    thumb = CACHE_DIR / "thumbs" / f"{key}.jpg"
    cached = read_json("thumbs", key)
    if isinstance(cached, dict) and thumb.is_file():
        return {**cached, "thumbnail": str(thumb)}

    info = probe_info(source)
    thumb.parent.mkdir(parents=True, exist_ok=True)
    at = min(max(info["duration"] * 0.1, 0.5), 5.0, max(info["duration"] - 0.1, 0.0))
    grabbed = subprocess.run(
        [
            FFMPEG,
            "-hide_banner",
            "-loglevel",
            "error",
            "-y",
            "-ss",
            f"{at:.2f}",
            "-i",
            str(source),
            "-frames:v",
            "1",
            "-vf",
            f"scale={THUMB_WIDTH}:-2",
            "-q:v",
            "4",
            str(thumb),
        ],
        capture_output=True,
        check=False,
    )
    write_json("thumbs", key, info)
    return {**info, "thumbnail": str(thumb) if grabbed.returncode == 0 and thumb.is_file() else None}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", required=True)
    args = parser.parse_args()
    source = Path(args.input)
    if not source.is_file():
        print("Видео не найдено", file=sys.stderr)
        sys.exit(1)
    print(json.dumps(video_info(source), ensure_ascii=False))


if __name__ == "__main__":
    main()
