"""Frame-exact chunks with captions burned in, joined without re-encoding video."""

import re
import subprocess
from pathlib import Path

from audio import audio_graph
from cache import digest, read_json, source_identity, write_json
from tools import FFMPEG, log, progress, run, status

CHUNK_SIZE = 12
ZOOM_SCALE = 1.1
PUSH = 0.07
FULL_PUSH_SECONDS = 1.6
SCENE_THRESHOLD = 0.4
MIN_SHOT = 0.5
AUDIO_EDGE = 0.012
SAMPLE_RATE = 48000
SEEK_MARGIN = 1.0
SCENE_TIME = re.compile(r"pts_time:([0-9.]+)")
SCENE_SCORE = re.compile(r"lavfi\.scene_score=([0-9.]+)")


def frame_seconds(rate):
    num, den = rate.split("/")
    return float(den) / float(num)


def snap_segments(segments, rate):
    step = frame_seconds(rate)
    return [[start, start + max(1, round((end - start) / step)) * step] for start, end in segments]


def plan_chunks(segments):
    chunks = []
    cursor = 0.0
    for offset in range(0, len(segments), CHUNK_SIZE):
        group = segments[offset : offset + CHUNK_SIZE]
        length = sum(end - start for start, end in group)
        chunks.append({"index": len(chunks), "offset": offset, "segments": group, "start": cursor, "end": cursor + length})
        cursor += length
    return chunks


def zoom_filter(width, height):
    crop_w = int(width / ZOOM_SCALE) // 2 * 2
    crop_h = int(height / ZOOM_SCALE) // 2 * 2
    return f",crop={crop_w}:{crop_h},scale={width}:{height}:flags=lanczos,setsar=1"


def scene_cuts(source, duration):
    source = Path(source)
    key = digest("scenes", source_identity(source), round(duration, 3), SCENE_THRESHOLD, MIN_SHOT)
    cached = read_json("scenes", key)
    if isinstance(cached, list):
        status("Смены кадра уже найдены, беру из кэша")
        return [float(item) for item in cached if isinstance(item, (int, float))]
    status("Ищу смены кадра")
    proc = subprocess.run(
        [
            FFMPEG,
            "-hide_banner",
            "-t",
            f"{duration:.3f}",
            "-i",
            str(source),
            "-an",
            "-vf",
            f"scale=320:-2,select='gt(scene,{SCENE_THRESHOLD})',metadata=print",
            "-f",
            "null",
            "-",
        ],
        capture_output=True,
        text=True,
        errors="replace",
    )
    if proc.returncode != 0:
        tail = proc.stderr.strip().splitlines()
        reason = next((line for line in reversed(tail) if "rror" in line or "nvalid" in line), tail[-1] if tail else "")
        raise RuntimeError(f"Не удалось найти смены кадра: {reason or 'без сообщения'}")
    pending = None
    found = []
    for line in proc.stderr.splitlines():
        time_match = SCENE_TIME.search(line)
        if time_match:
            pending = float(time_match.group(1))
            continue
        score_match = SCENE_SCORE.search(line)
        if score_match and pending is not None and float(score_match.group(1)) >= SCENE_THRESHOLD:
            found.append(pending)
        if score_match:
            pending = None
    cuts = []
    for time in found:
        if time < MIN_SHOT or time > duration - MIN_SHOT:
            continue
        if cuts and time - cuts[-1] < MIN_SHOT:
            continue
        cuts.append(round(time, 3))
    write_json("scenes", key, cuts)
    log(f"scene cuts: {len(cuts)}")
    return cuts


def push_amount(span):
    return PUSH * min(1.0, max(0.0, span) / FULL_PUSH_SECONDS)


def piece_zoom(start_at, end_at, zoom_start, zoom_end, fps):
    span = max(end_at - start_at, 0.001)
    return f"({zoom_start:.5f}+{(zoom_end - zoom_start):.5f}*((on/{fps:.4f})-{start_at:.4f})/{span:.4f})"


def segment_zoom_expr(start, end, cuts, fps, min_span):
    edges = [start, *[cut for cut in cuts if start + 0.04 < cut < end - 0.04], end]
    pieces = []
    for left, right in zip(edges, edges[1:]):
        span = right - left
        if span < 0.04:
            continue
        end_zoom = 1.0 if span < min_span else 1.0 + push_amount(span)
        pieces.append((left - start, right - start, 1.0, end_zoom))
    if not pieces:
        return ""
    if all(abs(zoom_start - 1.0) < 0.004 and abs(zoom_end - 1.0) < 0.004 for _, _, zoom_start, zoom_end in pieces):
        return ""
    expr = piece_zoom(*pieces[-1], fps)
    for start_at, end_at, zoom_start, zoom_end in reversed(pieces[:-1]):
        expr = f"if(lt(on/{fps:.4f}\\,{end_at:.4f})\\,{piece_zoom(start_at, end_at, zoom_start, zoom_end, fps)}\\,{expr})"
    return expr


def drift_filter(width, height, expr, fps):
    return (
        f",zoompan=z='{expr}':d=1"
        f":x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)'"
        f":s={width}x{height}:fps={fps:.4f}"
    )


def chunk_graph(chunk, info, zoom, color, overlay_shift, drifts=None):
    rate = info["fps"]
    step = frame_seconds(rate)
    parts = []
    for index, (start, end) in enumerate(chunk["segments"]):
        frames = round((end - start) / step)
        samples = round(frames * step * SAMPLE_RATE)
        length = samples / SAMPLE_RATE
        edge = min(AUDIO_EDGE, length / 3)
        expr = drifts[chunk["offset"] + index] if drifts is not None else ""
        if expr:
            zoomed = drift_filter(info["width"], info["height"], expr, 1 / frame_seconds(rate))
        elif zoom and (chunk["offset"] + index) % 2:
            zoomed = zoom_filter(info["width"], info["height"])
        else:
            zoomed = ""
        parts.append(
            f"[0:v]trim=start={start:.4f}:end={end + step * 2:.4f},setpts=PTS-STARTPTS,fps={rate},"
            f"tpad=stop_mode=clone:stop=2,trim=end_frame={frames}{zoomed},format=yuv420p[v{index}]"
        )
        parts.append(
            f"[0:a]atrim=start={start:.4f}:end={start + length:.4f},asetpts=PTS-STARTPTS,"
            f"aformat=sample_fmts=fltp:channel_layouts=mono:sample_rates={SAMPLE_RATE},"
            f"apad=whole_len={samples},atrim=end_sample={samples},"
            f"afade=t=in:st=0:d={edge:.3f},afade=t=out:st={max(0.0, length - edge):.4f}:d={edge:.3f}[a{index}]"
        )
    joined = "".join(f"[v{index}][a{index}]" for index in range(len(chunk["segments"])))
    parts.append(f"{joined}concat=n={len(chunk['segments'])}:v=1:a=1[vraw][aout]")
    parts.append(f"[vraw]{color},format=yuv420p[vc]" if color else "[vraw]null[vc]")
    if overlay_shift is None:
        parts.append("[vc]null[vout]")
    else:
        parts.append(f"[1:v]trim=start={overlay_shift:.6f},setpts=PTS-STARTPTS[ov]")
        parts.append("[vc][ov]overlay=0:H-h:eof_action=pass:format=auto,format=yuv420p[vout]")
    return ";\n".join(parts)


def render_chunk(source, chunk, path, info, zoom, color, captions, on_progress, drifts=None):
    seek = max(0.0, chunk["segments"][0][0] - SEEK_MARGIN)
    span = chunk["segments"][-1][1] - seek + SEEK_MARGIN
    overlay = []
    shift = None
    if captions is not None:
        frames, shift = captions.overlay_for(chunk["index"])
        overlay = ["-framerate", f"{captions.fps:.6f}", "-pattern_type", "glob", "-i", str(frames / "*.png")]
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
            *overlay,
            "-filter_complex",
            chunk_graph(chunk, info, zoom, color, shift, drifts),
            "-map",
            "[vout]",
            "-map",
            "[aout]",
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
            "pcm_s24le",
            str(path),
        ],
        f"фрагмент {chunk['index'] + 1}",
        chunk["end"] - chunk["start"],
        on_progress,
    )


def render_montage(source, chunks, work, info, zoom, color, captions, drifts=None):
    folder = work / "chunks"
    folder.mkdir()
    total = len(chunks)
    paths = []

    def report(done):
        if captions is None:
            progress(done / total)
            return
        progress((captions.fraction + done / total) / 2)

    for chunk in chunks:
        index = chunk["index"]
        if captions is not None:
            if not captions.ready[index].is_set():
                status("Рисую субтитры")
            captions.wait(index, lambda: report(index))
        status(f"Собираю фрагмент {index + 1} из {total}")
        path = folder / f"chunk_{index:03d}.mov"
        render_chunk(source, chunk, path, info, zoom, color, captions, lambda fraction: report(index + fraction), drifts)
        paths.append(path)
    return paths


def join_chunks(paths, work, output, clean_audio, music, duration):
    listing = work / "chunks.txt"
    listing.write_text("".join("file '{}'\n".format(str(path).replace("'", "'\\''")) for path in paths), encoding="utf-8")
    inputs = ["-f", "concat", "-safe", "0", "-i", str(listing)]
    music_index = None
    if music:
        music_index = 1
        inputs.extend(["-stream_loop", "-1", "-i", str(music)])
    sound, audio_out = audio_graph("0:a", clean_audio, music_index, duration)
    run(
        [
            FFMPEG,
            "-y",
            *inputs,
            "-filter_complex",
            ";\n".join(sound),
            "-map",
            "0:v",
            "-map",
            f"[{audio_out}]",
            "-c:v",
            "copy",
            "-c:a",
            "aac",
            "-b:a",
            "160k",
            "-movflags",
            "+faststart",
            str(output),
        ],
        "сведение звука",
        duration,
    )
