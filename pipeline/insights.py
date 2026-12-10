#!/usr/bin/env python3
"""Generate YouTube chapters, description, and viral clip suggestions via local Qwen."""

import argparse
import json
import re
import sys
from pathlib import Path

from cache import digest, read_json, write_json
from edit import probe
from keywords import MODEL
from transcribe import transcribe_video

PROMPT = (
    "Ниже расшифровка видео с таймкодами в секундах (в квадратных скобках). "
    "Ответь ТОЛЬКО валидным JSON без markdown и пояснений со следующей структурой:\n"
    '{{\n'
    '  "description": "Короткое описание ролика для YouTube на 2-3 предложения",\n'
    '  "chapters": [{{"time": 0, "title": "Вступление"}}],\n'
    '  "clips": [{{"title": "Цепляющий заголовок", "reason": "Почему момент сильный", "start": 10, "end": 45}}]\n'
    '}}\n'
    "Правила:\n"
    "- chapters: от 3 до 8 глав по смыслу, первая начинается с time: 0, время в секундах по возрастанию.\n"
    "- clips: от 2 до 5 самых сильных цельных фрагментов длительностью 15-60 секунд в пределах длительности видео ({duration} с).\n"
    "- Пиши по-русски, коротко и живо.\n\n"
    "{transcript}"
)


def compact_transcript(words, max_chars=9000):
    lines = []
    bucket_start = None
    bucket_words = []
    for word in words:
        start = float(word["start"])
        if bucket_start is None:
            bucket_start = start
        if start - bucket_start >= 10.0 and bucket_words:
            lines.append(f"[{int(bucket_start)}s] {' '.join(bucket_words)}")
            bucket_start = start
            bucket_words = []
        bucket_words.append(str(word["text"]).strip())
    if bucket_words and bucket_start is not None:
        lines.append(f"[{int(bucket_start)}s] {' '.join(bucket_words)}")
    text = "\n".join(lines)
    if len(text) <= max_chars:
        return text
    step = max(1, len(lines) // 80)
    return "\n".join(lines[::step])[:max_chars]


def extract_json(raw):
    text = re.sub(r"<think>[\s\S]*?</think>", "", raw).strip()
    match = re.search(r"\{[\s\S]*\}", text)
    if not match:
        return {}
    try:
        parsed = json.loads(match.group(0))
        return parsed if isinstance(parsed, dict) else {}
    except ValueError:
        return {}


def sanitize_insights(parsed, duration):
    description = str(parsed.get("description") or "").strip()
    chapters = []
    raw_chapters = parsed.get("chapters") if isinstance(parsed.get("chapters"), list) else []
    for item in raw_chapters:
        if not isinstance(item, dict):
            continue
        title = str(item.get("title") or "").strip()
        try:
            time = float(item.get("time", 0))
        except (TypeError, ValueError):
            continue
        if title and 0 <= time < duration:
            chapters.append({"time": round(time), "title": title})
    chapters.sort(key=lambda item: item["time"])
    if not chapters or chapters[0]["time"] > 3:
        chapters.insert(0, {"time": 0, "title": "Вступление"})
    else:
        chapters[0]["time"] = 0

    clips = []
    raw_clips = parsed.get("clips") if isinstance(parsed.get("clips"), list) else []
    for item in raw_clips:
        if not isinstance(item, dict):
            continue
        title = str(item.get("title") or "").strip()
        reason = str(item.get("reason") or "").strip()
        try:
            start = max(0.0, float(item.get("start", 0)))
            end = min(duration, float(item.get("end", 0)))
        except (TypeError, ValueError):
            continue
        if title and end - start >= 5.0:
            clips.append({"title": title, "reason": reason, "start": round(start, 1), "end": round(end, 1)})
    return {"description": description, "chapters": chapters[:10], "clips": clips[:5]}


def build_insights(source, language="ru"):
    info = probe(source)
    duration = float(info["duration"])
    words = transcribe_video(source, language)
    if not words:
        raise RuntimeError("Речь не распозналась, не из чего собрать главы")
    key = digest("insights", MODEL, round(duration, 1), [word["text"] for word in words])
    cached = read_json("insights", key)
    if isinstance(cached, dict) and isinstance(cached.get("chapters"), list):
        return cached
    try:
        from mlx_lm import generate, load
    except ImportError as error:
        raise RuntimeError("Не установлена mlx-lm для локальной модели") from error

    model, tokenizer = load(MODEL)
    transcript = compact_transcript(words)
    messages = [{"role": "user", "content": PROMPT.format(duration=int(duration), transcript=transcript)}]
    prompt = tokenizer.apply_chat_template(messages, add_generation_prompt=True, tokenize=False)
    answer = generate(model, tokenizer, prompt=prompt, max_tokens=900, verbose=False)
    result = sanitize_insights(extract_json(answer), duration)
    write_json("insights", key, result)
    return result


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
        result = build_insights(source, args.language)
    except Exception as error:
        print(str(error), file=sys.stderr)
        sys.exit(1)
    print(json.dumps(result, ensure_ascii=False))


if __name__ == "__main__":
    main()
