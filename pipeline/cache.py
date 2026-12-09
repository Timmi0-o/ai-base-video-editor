"""Reusable results between runs: speech, keywords and caption frames."""

import hashlib
import json
import os
import shutil
import time
from pathlib import Path

from tools import log

CACHE_DIR = Path.home() / "Library" / "Caches" / "cutter"
FRAMES_KEEP_SECONDS = 3600


def digest(*parts):
    payload = json.dumps(parts, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()[:32]


def files_digest(paths):
    hasher = hashlib.sha256()
    for path in sorted(paths):
        hasher.update(str(path).encode("utf-8"))
        hasher.update(path.read_bytes())
    return hasher.hexdigest()[:32]


def source_identity(path):
    stat = path.stat()
    return [str(path.resolve()), stat.st_size, stat.st_mtime_ns]


def read_json(kind, key):
    path = CACHE_DIR / kind / f"{key}.json"
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None


def write_json(kind, key, value):
    folder = CACHE_DIR / kind
    try:
        folder.mkdir(parents=True, exist_ok=True)
        partial = folder / f"{key}.partial"
        partial.write_text(json.dumps(value, ensure_ascii=False), encoding="utf-8")
        partial.replace(folder / f"{key}.json")
    except OSError as error:
        log(f"cache write failed {kind}/{key}: {error}")


def frames_dir(key):
    root = CACHE_DIR / "captions"
    root.mkdir(parents=True, exist_ok=True)
    folder = root / key
    folder.mkdir(exist_ok=True)
    os.utime(folder)
    stale_before = time.time() - FRAMES_KEEP_SECONDS
    for other in root.iterdir():
        if other.name != key and other.stat().st_mtime < stale_before:
            shutil.rmtree(other, ignore_errors=True)
    return folder
