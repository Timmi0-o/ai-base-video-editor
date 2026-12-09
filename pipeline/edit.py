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

MIN_SEG = 0.34
PAD_PRE = 0.04
PAD_POST = 0.06
AUDIO_EDGE = 0.012
CHUNK_SIZE = 12
FONTS_DIR = Path(__file__).resolve().parent / "fonts"
CAPTION_FONT_FILE = FONTS_DIR / "Montserrat-ExtraBold.ttf"
CAPTION_FONT_NAME = "Montserrat ExtraBold"
# libass draws Montserrat smaller than Pillow at the same nominal size; measured on a 1080p frame.
CAPTION_WIDTH_SCALE = 0.6368


def status(message):
    print(f"STATUS\t{message}", flush=True)


def fail(message):
    print(f"ERROR\t{message}", flush=True)
    sys.exit(1)


def tool(name):
    bundled = Path("/opt/homebrew/opt/ffmpeg-full/bin") / name
    if bundled.exists():
        return str(bundled)
    return name


FFMPEG = tool("ffmpeg")
FFPROBE = tool("ffprobe")


def run(cmd, label):
    proc = subprocess.Popen(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True)
    assert proc.stderr is not None
    tail = ""
    for line in proc.stderr:
        if "time=" in line:
            tail = line.strip()
        elif "UDTA parsing failed" in line or "NISC18030" in line:
            continue
        elif "Error" in line or "Invalid" in line:
            tail = line.strip()
    code = proc.wait()
    if code != 0:
        raise RuntimeError(tail or f"ffmpeg завершился с ошибкой на шаге «{label}»")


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


def ass_time(seconds):
    seconds = max(0.0, seconds)
    hours = int(seconds // 3600)
    minutes = int((seconds % 3600) // 60)
    secs = seconds % 60
    return f"{hours}:{minutes:02d}:{secs:05.2f}"


def escape_ass(text):
    return text.replace("\\", "\\\\").replace("{", "\\{").replace("}", "\\}").replace("\n", " ")


def group_lines(words, font, max_width):
    lines = []
    current = []
    for word in words:
        gap = 0.0 if not current else word["start"] - current[-1]["end"]
        span = 0.0 if not current else word["end"] - current[0]["start"]
        candidate = " ".join(item["text"] for item in [*current, word])
        too_wide = text_width(font, candidate) > max_width
        if current and (gap > 0.55 or too_wide or span > 4.4):
            lines.append(current)
            current = []
        current.append(word)
    if current:
        lines.append(current)
    return lines


def caption_font(size):
    try:
        from PIL import ImageFont
    except ImportError:
        fail("Не установлен Pillow. Он нужен, чтобы собрать субтитры.")
    if not CAPTION_FONT_FILE.exists():
        fail("Не найден шрифт Montserrat в папке pipeline/fonts. Он нужен для субтитров.")
    return ImageFont.truetype(str(CAPTION_FONT_FILE), size)


def text_width(font, text):
    return font.getlength(text) * CAPTION_WIDTH_SCALE


def stadium_path(width, height):
    radius = min(height / 2, width / 2)
    curve = radius * 0.5522847498
    return (
        f"m {radius:.2f} 0 l {width - radius:.2f} 0 "
        f"b {width - radius + curve:.2f} 0 {width:.2f} {radius - curve:.2f} {width:.2f} {radius:.2f} "
        f"b {width:.2f} {radius + curve:.2f} {width - radius + curve:.2f} {height:.2f} {width - radius:.2f} {height:.2f} "
        f"l {radius:.2f} {height:.2f} "
        f"b {radius - curve:.2f} {height:.2f} 0 {radius + curve:.2f} 0 {radius:.2f} "
        f"b 0 {radius - curve:.2f} {radius - curve:.2f} 0 {radius:.2f} 0"
    )


def hold_end(line, index):
    word = line[index]
    end = line[index + 1]["start"] if index + 1 < len(line) else word["end"]
    if end < word["end"]:
        end = word["end"]
    if end - word["start"] < 0.05:
        end = word["start"] + 0.05
    return end


def clip_rect(center, thumb_width, thumb_height, center_y, scale=1):
    half_width = thumb_width * scale / 2
    half_height = thumb_height * scale / 2
    return (
        round(center - half_width),
        round(center_y - half_height),
        round(center + half_width),
        round(center_y + half_height),
    )


def layout_caption_line(words, font, play_x, play_y):
    font_size = font.size
    ascent, descent = font.getmetrics()
    em = (ascent + descent) * CAPTION_WIDTH_SCALE
    pad_x = font_size * 0.42
    pad_y = font_size * 0.20
    inset = max(5.0, font_size * 0.10)
    track_height = em + pad_y * 2
    thumb_height = max(8.0, track_height - inset * 2)
    em_bottom = play_y - play_y * 78 / 1080
    center_y = em_bottom - em / 2
    space = text_width(font, " ")
    widths = [max(text_width(font, word["text"]), 1) for word in words]
    total = sum(widths) + space * (len(words) - 1)
    cursor = (play_x - total) / 2
    thumbs = []
    for width in widths:
        thumbs.append((cursor + width / 2, max(width + pad_x * 2, thumb_height)))
        cursor += width + space
    track_left = min(center - thumb_width / 2 for center, thumb_width in thumbs) - inset
    track_right = max(center + thumb_width / 2 for center, thumb_width in thumbs) + inset
    return {
        "text": " ".join(escape_ass(word["text"]) for word in words),
        "em_bottom": em_bottom,
        "center_y": center_y,
        "track_height": track_height,
        "thumb_height": thumb_height,
        "thumbs": thumbs,
        "track_cx": (track_left + track_right) / 2,
        "track_width": track_right - track_left,
    }


def write_ass(words, path, width, height):
    font_size = max(40, round(min(width, height) * 70 / 1080))
    font = caption_font(font_size)
    header = f"""[Script Info]
ScriptType: v4.00+
PlayResX: {width}
PlayResY: {height}
WrapStyle: 2
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Caption,{CAPTION_FONT_NAME},{font_size},&H00FFFFFF,&H000000FF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,0,0,2,0,0,0,1
Style: Active,{CAPTION_FONT_NAME},{font_size},&H00FFFFFF,&H000000FF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,0,0,2,0,0,0,1
Style: Pill,{CAPTION_FONT_NAME},100,&H00E5464F,&H000000FF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,0,0,7,0,0,0,1
Style: Track,{CAPTION_FONT_NAME},100,&H3C141414,&H000000FF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,0,0,7,0,0,0,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""
    spoken = [word for word in words if str(word.get("text", "")).strip()]
    events = []
    for line in group_lines(spoken, font, min(width * 0.82, font_size * 18)):
        layout = layout_caption_line(line, font, width, height)
        line_start = line[0]["start"]
        line_end = hold_end(line, len(line) - 1)
        text = layout["text"]
        center_y = layout["center_y"]
        events.append(
            "Dialogue: 0,{start},{end},Track,,0,0,0,,"
            "{{\\an5\\pos({cx:.1f},{cy:.1f})\\p1}}{path}{{\\p0}}".format(
                start=ass_time(line_start),
                end=ass_time(line_end),
                cx=layout["track_cx"],
                cy=center_y,
                path=stadium_path(layout["track_width"], layout["track_height"]),
            )
        )
        events.append(
            f"Dialogue: 1,{ass_time(line_start)},{ass_time(line_end)},Caption,,0,0,0,,"
            f"{{\\q2\\an2\\pos({width / 2:.1f},{layout['em_bottom']:.1f})}}{text}"
        )
        for index, word in enumerate(line):
            start = word["start"]
            end = hold_end(line, index)
            duration = end - start
            slide = min(0.16, max(0.05, duration * 0.45))
            if slide > duration * 0.8:
                slide = max(0.03, duration * 0.8)
            slide_ms = max(1, int(round(slide * 1000)))
            center, thumb_width = layout["thumbs"][index]
            thumb_height = layout["thumb_height"]
            shape = stadium_path(thumb_width, thumb_height)
            if index == 0:
                box = clip_rect(center, thumb_width, thumb_height, center_y, 0.88)
                full = clip_rect(center, thumb_width, thumb_height, center_y)
                events.append(
                    f"Dialogue: 2,{ass_time(start)},{ass_time(end)},Pill,,0,0,0,,"
                    f"{{\\an5\\pos({center:.1f},{center_y:.1f})\\fscx88\\fscy88\\alpha&HFF&"
                    f"\\t(0,{slide_ms},\\fscx100\\fscy100\\alpha&H00&)\\p1}}{shape}{{\\p0}}"
                )
                events.append(
                    f"Dialogue: 3,{ass_time(start)},{ass_time(end)},Active,,0,0,0,,"
                    f"{{\\q2\\an2\\pos({width / 2:.1f},{layout['em_bottom']:.1f})"
                    f"\\alpha&HFF&\\clip({box[0]},{box[1]},{box[2]},{box[3]})"
                    f"\\t(0,{slide_ms},\\alpha&H00&\\clip({full[0]},{full[1]},{full[2]},{full[3]}))}}{text}"
                )
                continue
            previous_center, previous_width = layout["thumbs"][index - 1]
            start_scale = max(1, round(100 * previous_width / thumb_width))
            origin = clip_rect(previous_center, previous_width, thumb_height, center_y)
            destination = clip_rect(center, thumb_width, thumb_height, center_y)
            events.append(
                f"Dialogue: 2,{ass_time(start)},{ass_time(end)},Pill,,0,0,0,,"
                f"{{\\an5\\move({previous_center:.1f},{center_y:.1f},{center:.1f},{center_y:.1f},0,{slide_ms})"
                f"\\fscx{start_scale}\\t(0,{slide_ms},\\fscx100)\\p1}}{shape}{{\\p0}}"
            )
            events.append(
                f"Dialogue: 3,{ass_time(start)},{ass_time(end)},Active,,0,0,0,,"
                f"{{\\q2\\an2\\pos({width / 2:.1f},{layout['em_bottom']:.1f})"
                f"\\clip({origin[0]},{origin[1]},{origin[2]},{origin[3]})"
                f"\\t(0,{slide_ms},\\clip({destination[0]},{destination[1]},{destination[2]},{destination[3]}))}}{text}"
            )
    path.write_text(header + "\n".join(events) + "\n", encoding="utf-8")


def piece_graph(segments, fps):
    parts = []
    for index, (start, end) in enumerate(segments):
        dur = end - start
        edge = min(AUDIO_EDGE, dur / 3)
        parts.append(
            f"[0:v]trim=start={start:.3f}:end={end:.3f},setpts=PTS-STARTPTS,fps={fps},format=yuv420p[v{index}]"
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


def render_chunks(source, segments, work, fps):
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
                piece_graph(group, fps),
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


def join_chunks(paths, ass_path, output, fps):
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
    fonts = f":fontsdir={FONTS_DIR}" if FONTS_DIR.is_dir() else ""
    parts.append(f"[vc]subtitles={ass_path}{fonts}[vout]")
    status("Вшиваю субтитры")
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
            "[aout]",
            *encode_args(output, True),
        ],
        "субтитры",
    )


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", required=True)
    parser.add_argument("--output", required=True)
    parser.add_argument("--min-silence", type=float, default=0.5)
    parser.add_argument("--language", default="ru")
    args = parser.parse_args()

    source = Path(args.input)
    output = Path(args.output)
    if not source.is_file():
        fail("Видео не найдено")
    if args.min_silence < 0.2 or args.min_silence > 3:
        fail("Слишком странный порог паузы")
    output.parent.mkdir(parents=True, exist_ok=True)

    work = Path(tempfile.mkdtemp(prefix="cutter-"))
    try:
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
        )

        status("Ищу паузы")
        segments = speech_segments(detect_silences(audio, args.min_silence), info["duration"])
        if not segments:
            fail("Не нашёл речь, которую можно оставить")

        status("Распознаю речь")
        words = map_words(words_from(transcribe(audio, args.language)), segments)
        if not words:
            fail("Речь не распозналась, субтитры не из чего собрать")

        ass_path = work / "captions.ass"
        write_ass(words, ass_path, info["width"], info["height"])
        chunks = render_chunks(source, segments, work, info["fps"])
        join_chunks(chunks, ass_path, output, info["fps"])
        status("Готово")
    except RuntimeError as error:
        fail(str(error))
    finally:
        shutil.rmtree(work, ignore_errors=True)


if __name__ == "__main__":
    main()
