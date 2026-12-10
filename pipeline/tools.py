"""Progress protocol, run log and ffmpeg helpers shared by pipeline steps."""

import os
import re
import subprocess
import sys
import time
from collections import deque
from pathlib import Path

PIPELINE_DIR = Path(__file__).resolve().parent


def log_path():
    if sys.platform == "darwin":
        return Path.home() / "Library" / "Logs" / "cutter" / "last-run.log"
    xdg = os.environ.get("XDG_STATE_HOME")
    if xdg:
        return Path(xdg) / "cutter" / "last-run.log"
    return Path.home() / ".local" / "state" / "cutter" / "last-run.log"


LOG_PATH = log_path()
TIME_PATTERN = re.compile(r"time=(\d+):(\d+):(\d+(?:\.\d+)?)")
STATS_PATTERN = re.compile(r"^(frame|size)=|time=\S+.*speed=")
NOISE = ("UDTA parsing failed",)
STDERR_TAIL = 40


def start_log(arguments):
    LOG_PATH.parent.mkdir(parents=True, exist_ok=True)
    LOG_PATH.write_text(f"{time.strftime('%Y-%m-%d %H:%M:%S')} {' '.join(arguments)}\n", encoding="utf-8")


def log(line):
    try:
        with LOG_PATH.open("a", encoding="utf-8") as handle:
            handle.write(f"{time.strftime('%H:%M:%S')} {line}\n")
    except OSError:
        pass


def status(message):
    log(f"STATUS {message}")
    print(f"STATUS\t{message}", flush=True)


def stage(key):
    log(f"STAGE {key}")
    print(f"STAGE\t{key}", flush=True)


def progress(fraction):
    print(f"PROGRESS\t{min(1.0, max(0.0, fraction)):.3f}", flush=True)


def fail(message):
    log(f"ERROR {message}")
    print(f"ERROR\t{message}", flush=True)
    sys.exit(1)


def tool(name):
    bundled = Path("/opt/homebrew/opt/ffmpeg-full/bin") / name
    if bundled.exists():
        return str(bundled)
    return name


FFMPEG = tool("ffmpeg")
FFPROBE = tool("ffprobe")


def run(cmd, label, total_seconds=None, on_progress=None):
    proc = subprocess.Popen(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True, errors="replace")
    assert proc.stderr is not None
    tail = deque(maxlen=STDERR_TAIL)
    for line in proc.stderr:
        text = line.strip()
        if not text or any(noise in text for noise in NOISE):
            continue
        if STATS_PATTERN.search(text):
            match = TIME_PATTERN.search(text)
            if match and total_seconds:
                hours, minutes, seconds = match.groups()
                fraction = (int(hours) * 3600 + int(minutes) * 60 + float(seconds)) / total_seconds
                (on_progress or progress)(min(1.0, fraction))
            continue
        tail.append(text)
    code = proc.wait()
    if code == 0:
        return
    log(f"FAILED «{label}» code {code}: {' '.join(cmd)}")
    for text in tail:
        log(f"  {text}")
    reason = next((text for text in reversed(tail) if "rror" in text or "nvalid" in text), tail[-1] if tail else "")
    raise RuntimeError(f"ffmpeg упал на шаге «{label}» (код {code}): {reason or 'без сообщения'}. Лог: {LOG_PATH}")
