#!/usr/bin/env python3
"""Cut silences with hard joins and burn word-highlighted captions."""

import argparse
import json
import re
import shutil
import subprocess
import tempfile
from pathlib import Path

from audio import audio_graph
from color import build_color_filter
from keywords import mark_keywords
from tools import FFMPEG, FFPROBE, PIPELINE_DIR, fail, progress, run, stage, status

MIN_SEG = 0.34
PAD_PRE = 0.04
PAD_POST = 0.06
AUDIO_EDGE = 0.012
CHUNK_SIZE = 12
ZOOM_SCALE = 1.1
CAPTION_FPS_MAX = 30
CAPTIONS_SCRIPT = PIPELINE_DIR.parent / "scripts" / "render-captions.mjs"
LOOKS = ("none", "film", "warm", "cool")


def probe(path):
    result = subprocess.run(
        [
            FFPROBE,
            "-v",
            "error",
            "-show_entries",
            "format=duration:stream=codec_type,width,height,avg_frame_rate",
            "-of",
            "json",
            str(path),
        ],
        capture_output=True,
        text=True,
        check=True,
    )
    payload = json.loads(result.stdout)
    duration = float(payload["format"]["duration"])
    video = next(stream for stream in payload["streams"] if stream.get("codec_type") == "video")
    rate = video.get("avg_frame_rate") or "30/1"
    num, den = rate.split("/")
    fps = float(num) / float(den) if float(den) else 0.0
    if fps < 1 or fps > 120:
        rate = "30/1"
    has_audio = any(stream.get("codec_type") == "audio" for stream in payload["streams"])
    return {
        "duration": duration,
        "width": int(video["width"]),
        "height": int(video["height"]),
        "fps": rate,
        "has_audio": has_audio,
    }


def detect_silences(audio_path, min_silence):
    proc = subprocess.run(
        [
            FFMPEG,
            "-i",
            str(audio_path),
            "-af",
            f"silencedetect=noise=-35dB:d={min_silence:.2f}",
            "-f",
            "null",
            "-",
        ],
        capture_output=True,
        text=True,
    )
    silences = []
    for line in proc.stderr.splitlines():
        match = re.search(
            r"silence_end: ([0-9.]+) \| silence_duration: ([0-9.]+)", line
        )
        if not match:
            continue
        end = float(match.group(1))
        dur = float(match.group(2))
        if dur >= min_silence:
            silences.append((end - dur, end))
    return silences


def speech_segments(silences, duration):
    cursor = 0.0
    raw = []
    for start, end in silences:
        if start - cursor >= 0.28:
            raw.append([cursor, start])
        cursor = end
    if duration - cursor >= 0.28:
        raw.append([cursor, duration])

    padded = []
    for start, end in raw:
        new_start = max(0.0, start - PAD_PRE)
        new_end = min(duration, end + PAD_POST)
        if padded and new_start < padded[-1][1]:
            new_start = padded[-1][1]
        if new_end - new_start >= MIN_SEG:
            padded.append([new_start, new_end])

    merged = []
    for start, end in padded:
        if merged and start <= merged[-1][1] + 0.08:
            merged[-1][1] = max(merged[-1][1], end)
        else:
            merged.append([start, end])
    return merged


def transcribe(audio_path, language):
    try:
        import mlx_whisper
    except ImportError:
        fail("Не установлен mlx-whisper. Он нужен, чтобы поставить субтитры.")

    options = {
        "path_or_hf_repo": "mlx-community/whisper-large-v3-turbo",
        "word_timestamps": True,
        "verbose": False,
        "condition_on_previous_text": True,
        "hallucination_silence_threshold": 0.4,
    }
    if language != "auto":
        options["language"] = language
    return mlx_whisper.transcribe(str(audio_path), **options)


def words_from(transcript):
    words = []
    for segment in transcript.get("segments") or []:
        segment_words = segment.get("words") or []
        if not segment_words:
            text = (segment.get("text") or "").strip()
            if text:
                words.append(
                    {
                        "text": text,
                        "start": float(segment["start"]),
                        "end": float(segment["end"]),
                    }
                )
            continue
        for word in segment_words:
            text = (word.get("word") or word.get("text") or "").strip()
            if not text:
                continue
            words.append(
                {
                    "text": text,
                    "start": float(word["start"]),
                    "end": float(word["end"]),
                }
            )
    return words


def map_words(words, segments):
    offsets = []
    acc = 0.0
    for start, end in segments:
        offsets.append(acc - start)
        acc += end - start

    mapped = []
    for word in words:
        best_index = None
        best_overlap = 0.0
        for index, (start, end) in enumerate(segments):
            overlap = min(word["end"], end) - max(word["start"], start)
            if overlap > best_overlap:
                best_overlap = overlap
                best_index = index
        if best_index is None:
            best_dist = 0.2
            for index, (start, end) in enumerate(segments):
                if word["end"] < start:
                    dist = start - word["end"]
                elif word["start"] > end:
                    dist = word["start"] - end
                else:
                    dist = 0.0
                if dist < best_dist:
                    best_dist = dist
                    best_index = index
        if best_index is None:
            continue
        start, end = segments[best_index]
        offset = offsets[best_index]
        word_start = max(start, word["start"]) + offset
        word_end = min(end, word["end"]) + offset
        if word_end - word_start < 0.04:
            if word["end"] <= start:
                word_start = start + offset
            else:
                word_start = max(start + offset, end + offset - 0.08)
            word_end = word_start + 0.08
        mapped.append({"text": word["text"], "start": word_start, "end": word_end})
    mapped.sort(key=lambda item: (item["start"], item["end"]))
    for index in range(1, len(mapped)):
        previous = mapped[index - 1]
        if mapped[index]["start"] < previous["end"]:
            mapped[index]["start"] = previous["end"]
        if mapped[index]["end"] < mapped[index]["start"] + 0.05:
            mapped[index]["end"] = mapped[index]["start"] + 0.05
    return mapped


def node_binary():
    found = shutil.which("node")
    if found:
        return found
    for candidate in ("/opt/homebrew/bin/node", "/usr/local/bin/node"):
        if Path(candidate).exists():
            return candidate
    fail("Не найден Node.js. Он нужен, чтобы нарисовать субтитры.")


def fps_value(rate):
    num, den = rate.split("/")
    return float(num) / float(den)


def render_captions(words, work, info, duration):
    props = work / "captions.json"
    overlay = work / "captions.mov"
    props.write_text(
        json.dumps(
            {
                "words": words,
                "videoWidth": info["width"],
                "videoHeight": info["height"],
                "fps": min(fps_value(info["fps"]), CAPTION_FPS_MAX),
                "durationInSeconds": duration,
            },
            ensure_ascii=False,
        ),
        encoding="utf-8",
    )
    log_path = work / "captions.log"
    with log_path.open("w", encoding="utf-8") as log:
        proc = subprocess.Popen(
            [node_binary(), str(CAPTIONS_SCRIPT), "--props", str(props), "--out", str(overlay)],
            cwd=str(CAPTIONS_SCRIPT.parent.parent),
            stdout=subprocess.PIPE,
            stderr=log,
            text=True,
        )
        assert proc.stdout is not None
        message = ""
        for line in proc.stdout:
            kind, _, text = line.rstrip("\n").partition("\t")
            if kind == "STATUS":
                status(text)
            elif kind == "PROGRESS":
                progress(float(text))
            elif kind == "ERROR":
                message = text
        code = proc.wait()
    if code != 0:
        errors = log_path.read_text(encoding="utf-8").strip().splitlines()
        raise RuntimeError(message or (errors[-1] if errors else "Не получилось нарисовать субтитры"))
    return overlay


def zoom_filter(width, height):
    crop_w = int(width / ZOOM_SCALE) // 2 * 2
    crop_h = int(height / ZOOM_SCALE) // 2 * 2
    return f",crop={crop_w}:{crop_h},scale={width}:{height}:flags=lanczos,setsar=1"


def piece_graph(segments, fps, offset, info, zoom, color):
    parts = []
    for index, (start, end) in enumerate(segments):
        dur = end - start
        edge = min(AUDIO_EDGE, dur / 3)
        zoomed = zoom_filter(info["width"], info["height"]) if zoom and (offset + index) % 2 else ""
        parts.append(
            f"[0:v]trim=start={start:.3f}:end={end:.3f},setpts=PTS-STARTPTS,fps={fps}{zoomed},format=yuv420p[v{index}]"
        )
        parts.append(
            "[0:a]atrim=start={start:.3f}:end={end:.3f},asetpts=PTS-STARTPTS,"
            "afade=t=in:st=0:d={edge:.3f},afade=t=out:st={out_st:.3f}:d={edge:.3f},"
            "aformat=sample_fmts=fltp:channel_layouts=mono:sample_rates=48000[a{index}]".format(
                start=start,
                end=end,
                edge=edge,
                out_st=max(0.0, dur - edge),
                index=index,
            )
        )
    joined = "".join(f"[v{index}][a{index}]" for index in range(len(segments)))
    if color:
        parts.append(f"{joined}concat=n={len(segments)}:v=1:a=1[vraw][aout]")
        parts.append(f"[vraw]{color},format=yuv420p[vc]")
    else:
        parts.append(f"{joined}concat=n={len(segments)}:v=1:a=1[vc][aout]")
    return ";\n".join(parts)


def encode_args(output, faststart):
    args = [
        "-c:v",
        "h264_videotoolbox",
        "-b:v",
        "10M",
        "-maxrate",
        "14M",
        "-bufsize",
        "20M",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        "-b:a",
        "160k",
    ]
    if faststart:
        args.extend(["-movflags", "+faststart"])
    args.append(str(output))
    return args


def render_chunks(source, segments, work, info, zoom, color):
    fps = info["fps"]
    chunk_dir = work / "chunks"
    chunk_dir.mkdir()
    paths = []
    total = (len(segments) + CHUNK_SIZE - 1) // CHUNK_SIZE
    for chunk_index, offset in enumerate(range(0, len(segments), CHUNK_SIZE)):
        group = segments[offset : offset + CHUNK_SIZE]
        path = chunk_dir / f"chunk_{offset:03d}.mp4"
        seek = max(0.0, group[0][0] - 1.0)
        span = group[-1][1] - seek + 1.0
        status(f"Собираю фрагмент {chunk_index + 1} из {total}")
        progress(chunk_index / total)
        run(
            [
                FFMPEG,
                "-y",
                "-copyts",
                "-ss",
                f"{seek:.3f}",
                "-t",
                f"{span:.3f}",
                "-i",
                str(source),
                "-filter_complex",
                piece_graph(group, fps, offset, info, zoom, color),
                "-map",
                "[vc]",
                "-map",
                "[aout]",
                *encode_args(path, False),
            ],
            f"фрагмент {chunk_index + 1}",
        )
        paths.append(path)
    return paths


def join_chunks(paths, overlay, output, fps, clean_audio, music, duration):
    parts = []
    inputs = []
    for index, path in enumerate(paths):
        inputs.extend(["-i", str(path)])
        parts.append(f"[{index}:v]fps={fps},format=yuv420p,setpts=PTS-STARTPTS[v{index}]")
        parts.append(
            f"[{index}:a]aformat=sample_fmts=fltp:channel_layouts=mono:sample_rates=48000,"
            f"asetpts=PTS-STARTPTS[a{index}]"
        )
    joined = "".join(f"[v{index}][a{index}]" for index in range(len(paths)))
    parts.append(f"{joined}concat=n={len(paths)}:v=1:a=1[vc][aout]")
    overlay_index = len(paths)
    inputs.extend(["-i", str(overlay)])
    parts.append(f"[{overlay_index}:v]setpts=PTS-STARTPTS[ov]")
    parts.append(f"[vc][ov]overlay=0:H-h:eof_action=pass:format=auto,format=yuv420p[vout]")
    music_index = None
    if music:
        music_index = overlay_index + 1
        inputs.extend(["-stream_loop", "-1", "-i", str(music)])
    sound, audio_out = audio_graph("aout", clean_audio, music_index, duration)
    parts.extend(sound)
    stage("final")
    status("Вшиваю субтитры и свожу звук" if clean_audio or music else "Вшиваю субтитры")
    run(
        [
            FFMPEG,
            "-y",
            *inputs,
            "-filter_complex",
            ";\n".join(parts),
            "-map",
            "[vout]",
            "-map",
            f"[{audio_out}]",
            *encode_args(output, True),
        ],
        "субтитры",
        duration,
    )


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", required=True)
    parser.add_argument("--output", required=True)
    parser.add_argument("--min-silence", type=float, default=0.5)
    parser.add_argument("--language", default="ru")
    parser.add_argument("--clean-audio", action="store_true")
    parser.add_argument("--auto-color", action="store_true")
    parser.add_argument("--zoom-cuts", action="store_true")
    parser.add_argument("--keywords", action="store_true")
    parser.add_argument("--look", choices=LOOKS, default="none")
    parser.add_argument("--music")
    args = parser.parse_args()

    source = Path(args.input)
    output = Path(args.output)
    if not source.is_file():
        fail("Видео не найдено")
    if args.min_silence < 0.2 or args.min_silence > 3:
        fail("Слишком странный порог паузы")
    music = Path(args.music) if args.music else None
    if music and not music.is_file():
        fail("Файл музыки не найден")
    output.parent.mkdir(parents=True, exist_ok=True)

    work = Path(tempfile.mkdtemp(prefix="cutter-"))
    try:
        stage("prepare")
        status("Читаю видео")
        info = probe(source)
        if not info["has_audio"]:
            fail("В видео нет звука, паузы не из чего вырезать")

        status("Извлекаю звук")
        audio = work / "audio.wav"
        run(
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
            "звук",
            info["duration"],
        )

        stage("silence")
        status("Ищу паузы")
        segments = speech_segments(detect_silences(audio, args.min_silence), info["duration"])
        if not segments:
            fail("Не нашёл речь, которую можно оставить")

        stage("speech")
        status("Распознаю речь")
        words = map_words(words_from(transcribe(audio, args.language)), segments)
        if not words:
            fail("Речь не распозналась, субтитры не из чего собрать")

        if args.keywords:
            stage("keywords")
            words = mark_keywords(words)

        duration = sum(end - start for start, end in segments)
        stage("captions")
        overlay = render_captions(words, work, info, duration)
        if args.auto_color or args.look != "none":
            stage("color")
        color = build_color_filter(source, segments, work, args.auto_color, args.look)
        stage("montage")
        chunks = render_chunks(source, segments, work, info, args.zoom_cuts, color)
        join_chunks(chunks, overlay, output, info["fps"], args.clean_audio, music, duration)
        status("Готово")
    except RuntimeError as error:
        fail(str(error))
    finally:
        shutil.rmtree(work, ignore_errors=True)


if __name__ == "__main__":
    main()
