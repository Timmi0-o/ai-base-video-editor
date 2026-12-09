"""Mark important caption words with a small local LLM."""

import math
import re

from cache import digest, read_json, write_json
from tools import progress, status

MODEL = "mlx-community/Qwen3-4B-Instruct-2507-4bit"
CHUNK_WORDS = 120
SHARE = 0.1

PROMPT = (
    "Ниже пронумерованные слова из речи блогера. Выбери самые важные для смысла: "
    "ключевые существительные, числа, имена, сильные эмоциональные слова. "
    "Не выбирай служебные слова, местоимения и союзы. "
    "Выбери не больше {limit} слов. Ответь только номерами через запятую, без текста.\n\n{numbered}"
)


def pick_indices(model, tokenizer, generate, chunk):
    limit = max(1, math.ceil(len(chunk) * SHARE))
    numbered = " ".join(f"{index}:{word['text']}" for index, word in enumerate(chunk, start=1))
    messages = [{"role": "user", "content": PROMPT.format(limit=limit, numbered=numbered)}]
    prompt = tokenizer.apply_chat_template(messages, add_generation_prompt=True, tokenize=False)
    answer = generate(model, tokenizer, prompt=prompt, max_tokens=80, verbose=False)
    picked = []
    for match in re.findall(r"\d+", answer):
        index = int(match) - 1
        if 0 <= index < len(chunk) and index not in picked:
            picked.append(index)
    return picked[:limit]


def mark_keywords(words):
    key = digest("keywords", MODEL, PROMPT, CHUNK_WORDS, SHARE, [word["text"] for word in words])
    cached = read_json("keywords", key)
    if cached is not None:
        status("Ключевые слова уже найдены, беру из кэша")
        for index in cached:
            if 0 <= index < len(words):
                words[index]["emphasis"] = True
        return words

    try:
        from mlx_lm import generate, load
    except ImportError:
        status("Нет mlx-lm, ключевые слова пропускаю")
        return words

    try:
        status("Загружаю модель для ключевых слов")
        model, tokenizer = load(MODEL)
        total = math.ceil(len(words) / CHUNK_WORDS)
        picked = []
        for chunk_index, offset in enumerate(range(0, len(words), CHUNK_WORDS)):
            status(f"Ищу ключевые слова {chunk_index + 1} из {total}")
            progress(chunk_index / total)
            chunk = words[offset : offset + CHUNK_WORDS]
            picked.extend(offset + index for index in pick_indices(model, tokenizer, generate, chunk))
    except Exception as error:
        status(f"Ключевые слова не получились, собираю без них: {error}")
        return words
    for index in picked:
        words[index]["emphasis"] = True
    write_json("keywords", key, picked)
    return words
