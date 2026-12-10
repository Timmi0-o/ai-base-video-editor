#!/usr/bin/env python3
"""Fast silence analysis for live preview timeline in the editor UI."""

import argparse
import json
import re
import subprocess
import sys
from pathlib import Path

from cache import digest, read_json, source_identity, write_json
from edit import probe
from tools import FFMPEG

MIN_ANALYZE_SILENCE = 0.2
SILENCE_PATTERN = re.compile(r"silence_end: ([0-9.]+) \| silence_duration: ([0-9.]+)")


def analyze_silences(source):
    info = probe(source)
    if not info["has_audio"]:
        return {"duration": info["duration"], "silences": []}
    key = digest("silence-map", source_identity(source), MIN_ANALYZE_SILENCE)
    cached = read_json("silence-map", key)
    if isinstance(cached, dict) and isinstance(cached.get("silences"), list):
        return cached
    proc = subprocess.run(
        [
            FFMPEG,
            "-hide_banner",
            "-i",
            str(source),
            "-vn",
            "-af",
            f"silencedetect=noise=-35dB:d={MIN_ANALYZE_SILENCE}",
            "-f",
            "null",
            "-",
        ],
        capture_output=True,
        text=True,
        errors="replace",
        check=True,
    )
    silences = []
    for line in proc.stderr.splitlines():
        match = SILENCE_PATTERN.search(line)
        if not match:
            continue
        end = float(match.group(1))
        dur = float(match.group(2))
        if dur >= MIN_ANALYZE_SILENCE:
            silences.append([round(max(0.0, end - dur), 3), round(min(info["duration"], end), 3)])
    result = {"duration": round(info["duration"], 3), "silences": silences}
    write_json("silence-map", key, result)
    return result


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", required=True)
    args = parser.parse_args()
    source = Path(args.input)
    if not source.is_file():
        print("Видео не найдено", file=sys.stderr)
        sys.exit(1)
    print(json.dumps(analyze_silences(source), ensure_ascii=False))


if __name__ == "__main__":
    main()
