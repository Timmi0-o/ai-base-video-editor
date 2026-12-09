"""Progress protocol and ffmpeg helpers shared by pipeline steps."""

import subprocess
import sys
from pathlib import Path

PIPELINE_DIR = Path(__file__).resolve().parent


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
        elif "UDTA parsing failed" in line:
            continue
        elif "Error" in line or "Invalid" in line:
            tail = line.strip()
    code = proc.wait()
    if code != 0:
        raise RuntimeError(tail or f"ffmpeg завершился с ошибкой на шаге «{label}»")
