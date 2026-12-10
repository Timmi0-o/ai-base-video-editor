#!/usr/bin/env python3
"""Cut silences with hard joins and burn word-highlighted captions."""

import argparse
import json
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

from cache import digest, read_json, source_identity, write_json
from captions import CaptionPieces, render_intro
from color import build_color_filter
from keywords import mark_keywords
from montage import (
    frame_seconds,
    join_chunks,
    output_dimensions,
    plan_chunks,
    render_montage,
    scene_cuts,
    segment_zoom_expr,
    snap_segments,
)
from tools import FFMPEG, FFPROBE, fail, run, stage, start_log, status

MIN_SEG = 0.34
PAD_PRE = 0.04
PAD_POST = 0.06
WHISPER_MODEL = "mlx-community/whisper-large-v3-turbo"
FASTER_WHISPER_MODEL = "large-v3-turbo"


def whisper_cache_model():
    try:
        import mlx_whisper  # noqa: F401
    except ImportError:
        return f"faster-whisper/{FASTER_WHISPER_MODEL}"
    return WHISPER_MODEL
LOOKS = ("none", "clean", "film", "sunset", "warm", "cool", "fade", "vivid")
CAPTION_STYLES = ("pill", "outline", "shadow", "caps", "karaoke", "neon")
CAPTION_LAYOUTS = ("line", "reveal", "word")
CAPTION_ANIMATIONS = ("rise", "fade", "zoom", "bounce", "slide", "none")
ASPECTS = ("original", "9:16")
HEX_COLOR = re.compile(r"^#[0-9a-fA-F]{6}$")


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


def transcribe_faster_whisper(audio_path, language):
    try:
        from faster_whisper import WhisperModel
    except ImportError:
        fail(
            "Для распознавания на Linux/Windows: pip install faster-whisper. "
            "На macOS с Apple Silicon: pip install mlx-whisper."
        )

    model = WhisperModel(FASTER_WHISPER_MODEL, device="auto", compute_type="auto")
    lang = None if language == "auto" else language
    segments_out = []
    segments_iter, _info = model.transcribe(
        str(audio_path),
        language=lang,
        word_timestamps=True,
        vad_filter=True,
    )
    for segment in segments_iter:
        words = []
        for word in segment.words or []:
            text = (word.word or "").strip()
            if not text:
                continue
            words.append({"word": text, "start": word.start, "end": word.end})
        segments_out.append(
            {
                "start": segment.start,
                "end": segment.end,
                "text": segment.text,
                "words": words,
            }
        )
    return {"segments": segments_out}


def transcribe(audio_path, language):
    try:
        import mlx_whisper
    except ImportError:
        return transcribe_faster_whisper(audio_path, language)

    options = {
        "path_or_hf_repo": WHISPER_MODEL,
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


def pick_hook(words, duration):
    spoken = [
        word
        for word in words
        if isinstance(word, dict) and str(word.get("text", "")).strip() and float(word.get("end", 0)) > float(word.get("start", 0))
    ]
    if len(spoken) < 4:
        return None
    later = [word for word in spoken if float(word["start"]) >= 8 and float(word["end"]) <= duration - 3]
    pool = later or spoken
    best = None
    best_score = 0
    for index, word in enumerate(pool):
        start = float(word["start"])
        chosen = []
        for nxt in pool[index:]:
            if float(nxt["start"]) - start > 5.5:
                break
            if chosen and float(nxt["start"]) - float(chosen[-1]["end"]) > 0.8:
                break
            chosen.append(nxt)
            span = float(chosen[-1]["end"]) - start
            if span < 2.2:
                continue
            score = sum(len(str(item.get("text", "")).strip()) for item in chosen)
            if score > best_score:
                best_score = score
                best = (start, float(chosen[-1]["end"]))
    return best


def hook_ranges(segments, words, duration, explicit=None):
    if explicit:
        start, end = explicit
        if end - start < 0.8 or end - start > 12:
            return []
        min_total = 0.8
    else:
        window = pick_hook(words, duration)
        min_total = 1.5
        if window is None:
            return []
        start, end = window
    hook_parts = []
    for seg_start, seg_end in segments:
        left = max(seg_start, start)
        right = min(seg_end, end)
        if right - left >= 0.25:
            hook_parts.append([left, right])
    if sum(right - left for left, right in hook_parts) < min_total:
        return []
    return hook_parts


def srt_stamp(seconds):
    millis = max(0, int(round(seconds * 1000)))
    hours, millis = divmod(millis, 3_600_000)
    minutes, millis = divmod(millis, 60_000)
    secs, millis = divmod(millis, 1000)
    return f"{hours:02d}:{minutes:02d}:{secs:02d},{millis:03d}"


def write_srt(words, path):
    groups = []
    current = []
    for word in words:
        if current and (word["start"] - current[-1]["end"] > 0.55 or word["end"] - current[0]["start"] > 4.4):
            groups.append(current)
            current = []
        current.append(word)
    if current:
        groups.append(current)
    lines = []
    for index, group in enumerate(groups, start=1):
        text = " ".join(str(word["text"]).strip() for word in group)
        lines.append(f"{index}\n{srt_stamp(group[0]['start'])} --> {srt_stamp(group[-1]['end'])}\n{text}\n")
    path.write_text("\n".join(lines), encoding="utf-8")


def recognize(source, audio, language, limit):
    key = digest("speech", whisper_cache_model(), source_identity(source), language, limit)
    cached = read_json("speech", key)
    if cached is not None:
        status("Речь уже распознана, беру из кэша")
        return cached
    status("Распознаю речь")
    words = words_from(transcribe(audio, language))
    write_json("speech", key, words)
    return words


def subtract_ranges(segments, cuts):
    if not cuts:
        return segments
    merged_cuts = []
    for start, end in sorted((max(0.0, s - 0.02), e + 0.02) for s, e in cuts if e > s):
        if merged_cuts and start <= merged_cuts[-1][1] + 0.06:
            merged_cuts[-1][1] = max(merged_cuts[-1][1], end)
        else:
            merged_cuts.append([start, end])
    kept = []
    for seg_start, seg_end in segments:
        cursor = seg_start
        for cut_start, cut_end in merged_cuts:
            if cut_end <= cursor:
                continue
            if cut_start >= seg_end:
                break
            if cut_start - cursor >= 0.25:
                kept.append([cursor, cut_start])
            cursor = max(cursor, cut_end)
        if seg_end - cursor >= 0.25:
            kept.append([cursor, seg_end])
    return kept


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", required=True)
    parser.add_argument("--output", required=True)
    parser.add_argument("--min-silence", type=float)
    parser.add_argument("--no-captions", action="store_true")
    parser.add_argument("--caption-scale", type=float, default=1.0)
    parser.add_argument("--caption-style", choices=CAPTION_STYLES, default="pill")
    parser.add_argument("--caption-layout", choices=CAPTION_LAYOUTS, default="line")
    parser.add_argument("--caption-animation", choices=CAPTION_ANIMATIONS, default="rise")
    parser.add_argument("--caption-position", type=float, default=0.08)
    parser.add_argument("--caption-offset-x", type=float, default=0.0)
    parser.add_argument("--caption-accent", default="#4F46E5")
    parser.add_argument("--caption-active-text", default="#FFFFFF")
    parser.add_argument("--caption-text", default="#FFFFFF")
    parser.add_argument("--caption-keyword", default="#FCD34D")
    parser.add_argument("--aspect", choices=ASPECTS, default="original")
    parser.add_argument("--frame-fill", choices=("crop", "blur"), default="crop")
    parser.add_argument("--crop-x", type=float, default=0.0)
    parser.add_argument("--hook", action="store_true")
    parser.add_argument("--hook-start", type=float)
    parser.add_argument("--hook-end", type=float)
    parser.add_argument("--intro-title", default="")
    parser.add_argument("--intro-subtitle", default="")
    parser.add_argument("--language", default="ru")
    parser.add_argument("--clean-audio", action="store_true")
    parser.add_argument("--audio-fade", action="store_true")
    parser.add_argument("--auto-color", action="store_true")
    parser.add_argument("--zoom-cuts", action="store_true")
    parser.add_argument("--shot-zoom", action="store_true")
    parser.add_argument("--shot-zoom-min", type=float, default=2.0)
    parser.add_argument("--keywords", action="store_true")
    parser.add_argument("--cut-fillers", action="store_true")
    parser.add_argument("--transcript-file")
    parser.add_argument("--look", choices=LOOKS, default="none")
    parser.add_argument("--music")
    parser.add_argument("--music-volume", type=float, default=0.16)
    parser.add_argument("--preview-seconds", type=float)
    parser.add_argument("--clip-start", type=float)
    parser.add_argument("--clip-end", type=float)
    args = parser.parse_args()
    start_log(sys.argv[1:])

    source = Path(args.input)
    output = Path(args.output)
    if not source.is_file():
        fail("Видео не найдено")
    if args.min_silence is not None and (args.min_silence < 0.2 or args.min_silence > 3):
        fail("Слишком странный порог паузы")
    if args.caption_scale < 0.6 or args.caption_scale > 1.8:
        fail("Слишком странный размер субтитров")
    if args.caption_position < 0.04 or args.caption_position > 0.55:
        fail("Слишком странная высота субтитров")
    if args.caption_offset_x < -0.4 or args.caption_offset_x > 0.4:
        fail("Слишком странный сдвиг субтитров")
    caption_colors = (args.caption_accent, args.caption_active_text, args.caption_text, args.caption_keyword)
    if any(not HEX_COLOR.match(color) for color in caption_colors):
        fail("Неверный цвет субтитров")
    if args.music_volume < 0.02 or args.music_volume > 0.6:
        fail("Слишком странная громкость музыки")
    if args.crop_x < -1.0 or args.crop_x > 1.0:
        fail("Слишком странный сдвиг кадра")
    if args.shot_zoom and (args.shot_zoom_min < 1 or args.shot_zoom_min > 8):
        fail("Слишком странный порог зума")
    music = Path(args.music) if args.music else None
    if music and not music.is_file():
        fail("Файл музыки не найден")
    output.parent.mkdir(parents=True, exist_ok=True)

    work = Path(tempfile.mkdtemp(prefix="cutter-"))
    captions = None
    try:
        stage("prepare")
        status("Читаю видео")
        info = probe(source)
        if not info["has_audio"]:
            fail("В видео нет звука")
        limit = None
        if args.preview_seconds and args.preview_seconds < info["duration"]:
            limit = args.preview_seconds
            info["duration"] = limit

        need_words = not args.no_captions
        transcript_path = Path(args.transcript_file) if args.transcript_file else None
        if transcript_path and not transcript_path.is_file():
            fail("Файл правок текста не найден")
        need_whisper = (need_words or args.cut_fillers or args.hook) and transcript_path is None
        audio = work / "audio.wav"
        if need_whisper or args.min_silence is not None:
            status("Извлекаю звук")
            run(
                [
                    FFMPEG,
                    "-y",
                    "-i",
                    str(source),
                    *(["-t", f"{limit:.3f}"] if limit else []),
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

        if args.min_silence is not None:
            stage("silence")
            status("Ищу паузы")
            segments = speech_segments(detect_silences(audio, args.min_silence), info["duration"])
            if not segments:
                fail("Не нашёл речь, которую можно оставить")
        else:
            segments = [[0.0, info["duration"]]]

        raw_words = None
        cut_ranges = []
        if transcript_path is not None:
            loaded = json.loads(transcript_path.read_text(encoding="utf-8"))
            words_list = loaded.get("words", []) if isinstance(loaded, dict) else loaded
            raw_words = [
                word
                for word in words_list
                if isinstance(word, dict) and float(word.get("start", 0)) < info["duration"]
            ]
            for word in raw_words:
                if word.get("deleted"):
                    cut_ranges.append((float(word["start"]), min(info["duration"], float(word["end"]))))
            raw_words = [word for word in raw_words if not word.get("deleted") and str(word.get("text", "")).strip()]
        elif need_whisper:
            stage("speech")
            recognized = recognize(source, audio, args.language, limit)
            if args.cut_fillers:
                from transcribe import mark_fillers

                tagged = mark_fillers(recognized)
                for word in tagged:
                    if word.get("filler"):
                        cut_ranges.append((float(word["start"]), min(info["duration"], float(word["end"]))))
                raw_words = [word for word in tagged if not word.get("filler")]
            else:
                raw_words = recognized

        if cut_ranges:
            segments = subtract_ranges(segments, cut_ranges)
            if not segments:
                fail("После вырезки текста не осталось видео")
        if args.clip_start is not None or args.clip_end is not None:
            clip_start = max(0.0, args.clip_start or 0.0)
            clip_end = min(info["duration"], args.clip_end if args.clip_end is not None else info["duration"])
            if clip_end - clip_start < 0.5:
                fail("Слишком короткий диапазон клипа")
            clipped = []
            for start, end in segments:
                left = max(start, clip_start)
                right = min(end, clip_end)
                if right - left >= 0.25:
                    clipped.append([left, right])
            if not clipped:
                fail("В выбранном диапазоне клипа нет видео")
            segments = clipped
        segments = snap_segments(segments, info["fps"])
        explicit = None
        if args.hook_start is not None and args.hook_end is not None:
            explicit = (float(args.hook_start), float(args.hook_end))
        hook_parts = (
            hook_ranges(segments, raw_words or [], info["duration"], explicit) if args.hook and (explicit or raw_words) else []
        )
        if hook_parts:
            status("Ставлю сильную фразу в начало")
            segments = hook_parts + segments

        duration = sum(end - start for start, end in segments)
        chunks = plan_chunks(segments)
        out_w, out_h = output_dimensions(info, args.aspect)
        out_info = {**info, "width": out_w, "height": out_h}
        if need_words:
            if hook_parts:
                body = segments[len(hook_parts) :]
                shift = sum(end - start for start, end in hook_parts)
                words = map_words(raw_words or [], hook_parts)
                for word in map_words(raw_words or [], body):
                    word["start"] += shift
                    word["end"] += shift
                    words.append(word)
            else:
                words = map_words(raw_words or [], segments)
            if not words:
                fail("Речь не распозналась, субтитры не из чего собрать")
            if args.keywords:
                stage("keywords")
                words = mark_keywords(words)
            captions = CaptionPieces(
                words,
                out_info,
                duration,
                chunks,
                work,
                args.caption_scale,
                args.caption_style,
                args.caption_position,
                args.caption_accent,
                args.caption_active_text,
                args.caption_text,
                args.caption_keyword,
                args.caption_layout,
                args.caption_animation,
                args.caption_offset_x,
            )
            captions.start()
        if args.auto_color or args.look != "none":
            stage("color")
        color = build_color_filter(source, segments, work, args.auto_color, args.look)
        stage("montage")
        intro = render_intro(args.intro_title, args.intro_subtitle, out_info, duration, work, args.caption_accent)
        drifts = None
        if args.shot_zoom:
            cuts = scene_cuts(source, info["duration"])
            fps = 1 / frame_seconds(info["fps"])
            drifts = [segment_zoom_expr(start, end, cuts, fps, args.shot_zoom_min) for start, end in segments]
        paths = render_montage(
            source,
            chunks,
            work,
            info,
            args.zoom_cuts and not args.shot_zoom,
            color,
            captions,
            drifts,
            args.aspect,
            args.crop_x,
            intro,
            args.frame_fill,
        )
        stage("final")
        status("Свожу звук" if args.clean_audio or music or args.audio_fade else "Склеиваю ролик")
        join_chunks(paths, work, output, args.clean_audio, music, duration, args.music_volume, args.audio_fade)
        if need_words:
            srt_path = output.with_suffix(".srt")
            status("Пишу файл субтитров")
            write_srt(words, srt_path)
        status("Готово")
    except RuntimeError as error:
        fail(str(error))
    finally:
        if captions:
            captions.stop()
        shutil.rmtree(work, ignore_errors=True)


if __name__ == "__main__":
    main()
