#!/usr/bin/env python3
"""Transcribe speech (using shared Whisper cache) and mark filler words / stutters."""

import argparse
import json
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

from cache import digest, read_json, source_identity, write_json
from edit import probe, transcribe, whisper_cache_model, words_from
from tools import FFMPEG

SINGLE_FILLERS = {
    "э",
    "ээ",
    "эээ",
    "ээээ",
    "мм",
    "ммм",
    "аа",
    "ааа",
    "ну",
    "короче",
    "короч",
    "типа",
    "типо",
    "блин",
    "собственно",
    "um",
    "uh",
    "erm",
    "hmm",
}

PAIR_FILLERS = {
    ("как", "бы"),
    ("так", "сказать"),
    ("в", "общем"),
    ("в", "принципе"),
    ("типа", "того"),
    ("you", "know"),
}

CLEAN_WORD = re.compile(r"[^\wа-яА-ЯёЁ]+")


def normalize_word(text):
    return CLEAN_WORD.sub("", text.lower())


def mark_fillers(words):
    result = []
    for index, word in enumerate(words):
        result.append(
            {
                "id": index,
                "text": str(word["text"]),
                "start": round(float(word["start"]), 3),
                "end": round(float(word["end"]), 3),
                "filler": False,
            }
        )
    norms = [normalize_word(word["text"]) for word in result]
    for index, norm in enumerate(norms):
        if norm in SINGLE_FILLERS:
            result[index]["filler"] = True
        if index + 1 < len(norms) and (norm, norms[index + 1]) in PAIR_FILLERS:
            if result[index + 1]["start"] - result[index]["end"] < 0.35:
                result[index]["filler"] = True
                result[index + 1]["filler"] = True
        if index + 1 < len(norms) and norm and norm == norms[index + 1]:
            if result[index + 1]["start"] - result[index]["end"] < 0.6:
                result[index]["filler"] = True
    return result


def transcribe_video(source, language="ru"):
    info = probe(source)
    if not info["has_audio"]:
        raise RuntimeError("В видео нет звука")
    key = digest("speech", whisper_cache_model(), source_identity(source), language, None)
    cached = read_json("speech", key)
    if cached is None:
        work = Path(tempfile.mkdtemp(prefix="cutter-tr-"))
        try:
            audio = work / "audio.wav"
            subprocess.run(
                [
                    FFMPEG,
                    "-y",
                    "-i",
                    str(source),
                    "-vn",
                    "-ac",
                    "1",
                    "-ar",
                    "16000",
                    "-c:a",
                    "pcm_s16le",
                    str(audio),
                ],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                check=True,
            )
            cached = words_from(transcribe(audio, language))
            write_json("speech", key, cached)
        finally:
            shutil.rmtree(work, ignore_errors=True)
    return mark_fillers(cached)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", required=True)
    parser.add_argument("--language", default="ru")
    args = parser.parse_args()
    source = Path(args.input)
    if not source.is_file():
        print("Видео не найдено", file=sys.stderr)
        sys.exit(1)
    try:
        words = transcribe_video(source, args.language)
    except Exception as error:
        print(str(error), file=sys.stderr)
        sys.exit(1)
    print(json.dumps({"words": words}, ensure_ascii=False))


if __name__ == "__main__":
    main()
