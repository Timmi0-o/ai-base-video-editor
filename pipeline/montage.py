"""Frame-exact chunks with captions burned in, joined without re-encoding video."""

from audio import audio_graph
from tools import FFMPEG, progress, run, status

CHUNK_SIZE = 12
ZOOM_SCALE = 1.1
AUDIO_EDGE = 0.012
SAMPLE_RATE = 48000
SEEK_MARGIN = 1.0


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


def chunk_graph(chunk, info, zoom, color, overlay_shift):
    rate = info["fps"]
    step = frame_seconds(rate)
    parts = []
    for index, (start, end) in enumerate(chunk["segments"]):
        frames = round((end - start) / step)
        samples = round(frames * step * SAMPLE_RATE)
        length = samples / SAMPLE_RATE
        edge = min(AUDIO_EDGE, length / 3)
        zoomed = zoom_filter(info["width"], info["height"]) if zoom and (chunk["offset"] + index) % 2 else ""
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


def render_chunk(source, chunk, path, info, zoom, color, captions, on_progress):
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
            chunk_graph(chunk, info, zoom, color, shift),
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


def render_montage(source, chunks, work, info, zoom, color, captions):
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
        render_chunk(source, chunk, path, info, zoom, color, captions, lambda fraction: report(index + fraction))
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
