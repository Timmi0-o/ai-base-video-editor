"""Caption frames from Remotion, rendered piece by piece next to the montage."""

import json
import math
import shutil
import subprocess
import threading
from pathlib import Path

from cache import CACHE_DIR, digest, files_digest, frames_dir
from montage import frame_seconds
from tools import PIPELINE_DIR, fail, log, status

CAPTION_FPS_MAX = 30
EDITOR_DIR = PIPELINE_DIR.parent
CAPTIONS_SCRIPT = EDITOR_DIR / "scripts" / "render-captions.mjs"
CAPTION_SOURCES = (EDITOR_DIR / "src" / "captions", PIPELINE_DIR / "fonts")


def node_binary():
    found = shutil.which("node")
    if found:
        return found
    for candidate in ("/opt/homebrew/bin/node", "/usr/local/bin/node"):
        if Path(candidate).exists():
            return candidate
    fail("Не найден Node.js. Он нужен, чтобы нарисовать субтитры.")


def code_digest():
    files = [CAPTIONS_SCRIPT]
    for folder in CAPTION_SOURCES:
        files.extend(path for path in folder.rglob("*") if path.is_file())
    return files_digest(files)


class CaptionPieces:
    """One folder of PNG frames per montage chunk, cached between runs."""

    def __init__(
        self,
        words,
        info,
        duration,
        chunks,
        work,
        font_scale,
        style="pill",
        position=0.08,
        accent_color="#4F46E5",
        active_text_color="#FFFFFF",
        text_color="#FFFFFF",
        keyword_color="#FCD34D",
        layout="line",
        animation="rise",
        align_x=0.0,
    ):
        self.fps = min(1 / frame_seconds(info["fps"]), CAPTION_FPS_MAX)
        self.props = {
            "words": words,
            "videoWidth": info["width"],
            "videoHeight": info["height"],
            "fps": self.fps,
            "durationInSeconds": duration,
            "fontScale": font_scale,
            "style": style,
            "layout": layout,
            "animation": animation,
            "alignX": align_x,
            "accentColor": accent_color,
            "activeTextColor": active_text_color,
            "textColor": text_color,
            "keywordColor": keyword_color,
        }
        strip_height = max(2, round(info["height"] * 0.3 / 2) * 2)
        safe_bottom = round(info["height"] * 0.03)
        bottom_px = round(info["height"] * position)
        self.overlay_y = max(0, min(info["height"] - strip_height, info["height"] - bottom_px - strip_height + safe_bottom))
        self.work = work
        self.root = frames_dir(digest("captions", self.props, code_digest()))
        total = max(1, math.ceil(duration * self.fps))
        self.pieces = []
        for chunk in chunks:
            first = min(total - 1, math.floor(chunk["start"] * self.fps + 1e-6))
            last = max(first, min(total - 1, math.ceil(chunk["end"] * self.fps)))
            self.pieces.append(
                {
                    "index": chunk["index"],
                    "from": first,
                    "to": last,
                    "dir": str(self.root / f"{first}-{last}"),
                    "shift": max(0.0, chunk["start"] - first / self.fps),
                }
            )
        self.missing = [piece for piece in self.pieces if not Path(piece["dir"]).is_dir()]
        self.ready = {piece["index"]: threading.Event() for piece in self.pieces}
        for piece in self.pieces:
            if piece not in self.missing:
                self.ready[piece["index"]].set()
        self.fraction = 0.0 if self.missing else 1.0
        self.error = ""
        self.proc = None

    def start(self):
        if not self.missing:
            status("Субтитры уже нарисованы, беру из кэша")
            return
        props_path = self.work / "captions.json"
        plan_path = self.work / "captions-plan.json"
        props_path.write_text(json.dumps(self.props, ensure_ascii=False), encoding="utf-8")
        plan = [{key: piece[key] for key in ("index", "from", "to", "dir")} for piece in self.missing]
        plan_path.write_text(json.dumps(plan), encoding="utf-8")
        self.log = (self.work / "captions.log").open("w", encoding="utf-8")
        self.proc = subprocess.Popen(
            [node_binary(), str(CAPTIONS_SCRIPT), "--props", str(props_path), "--plan", str(plan_path)],
            cwd=str(EDITOR_DIR),
            stdout=subprocess.PIPE,
            stderr=self.log,
            text=True,
        )
        threading.Thread(target=self._read, daemon=True).start()

    def _read(self):
        assert self.proc is not None and self.proc.stdout is not None
        for line in self.proc.stdout:
            kind, _, value = line.rstrip("\n").partition("\t")
            if kind == "PIECE":
                self.ready[int(value)].set()
            elif kind == "PROGRESS":
                self.fraction = float(value)
            elif kind == "STATUS":
                status(value)
            elif kind == "ERROR":
                self.error = value
        code = self.proc.wait()
        self.log.close()
        if code == 0:
            self.fraction = 1.0
            return
        if not self.error:
            lines = (self.work / "captions.log").read_text(encoding="utf-8").strip().splitlines()
            self.error = lines[-1] if lines else "Не получилось нарисовать субтитры"
        log(f"captions failed: {self.error}")
        for event in self.ready.values():
            event.set()

    def overlay_for(self, index):
        piece = self.pieces[index]
        return Path(piece["dir"]), piece["shift"]

    def wait(self, index, on_tick):
        event = self.ready[index]
        while not event.wait(0.5):
            on_tick()
        if self.error:
            raise RuntimeError(f"Субтитры не нарисовались: {self.error}")

    def stop(self):
        if self.proc and self.proc.poll() is None:
            self.proc.terminate()


INTRO_SECONDS = 3.5


def render_intro(title, subtitle, info, duration, work, accent_color="#4F46E5"):
    clean_title = title.strip()
    if not clean_title:
        return None
    intro_seconds = min(INTRO_SECONDS, max(0.5, duration))
    fps = min(1 / frame_seconds(info["fps"]), CAPTION_FPS_MAX)
    props = {
        "title": clean_title,
        "subtitle": subtitle.strip(),
        "videoWidth": info["width"],
        "videoHeight": info["height"],
        "fps": fps,
        "durationInSeconds": intro_seconds,
        "accentColor": accent_color,
    }
    key = digest("intro", props, code_digest())
    root = CACHE_DIR / "intro" / key
    piece_dir = root / "frames"
    if not piece_dir.is_dir():
        root.mkdir(parents=True, exist_ok=True)
        total = max(1, math.ceil(intro_seconds * fps))
        props_path = work / "intro.json"
        plan_path = work / "intro-plan.json"
        props_path.write_text(json.dumps(props, ensure_ascii=False), encoding="utf-8")
        plan_path.write_text(
            json.dumps([{"index": 0, "from": 0, "to": total - 1, "dir": str(piece_dir)}]),
            encoding="utf-8",
        )
        status("Рисую начальный титр")
        proc = subprocess.run(
            [
                node_binary(),
                str(CAPTIONS_SCRIPT),
                "--composition",
                "intro",
                "--props",
                str(props_path),
                "--plan",
                str(plan_path),
            ],
            cwd=str(EDITOR_DIR),
            capture_output=True,
            text=True,
        )
        if proc.returncode != 0:
            reason = proc.stderr.strip().splitlines()[-1] if proc.stderr.strip() else "ошибка Remotion"
            raise RuntimeError(f"Начальный титр не нарисовался: {reason}")
    return {"dir": piece_dir, "fps": fps}
