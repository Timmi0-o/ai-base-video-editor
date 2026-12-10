# Нарезка (editor)

Локальное десктоп-приложение для **macOS**: убирает длинные паузы из записи, склеивает фрагменты резким монтажом и **вшивает анимированные субтитры** с индикатором текущего слова. Обработка идёт на вашем компьютере — видео никуда не отправляется.

## Что делает приложение

1. Вы выбираете исходное видео (MP4, MOV, MKV, WebM, M4V), порог паузы (0.3–1.2 с), язык и улучшения.
2. Electron-интерфейс запускает Python-скрипт `pipeline/edit.py`.
3. Пайплайн:
   - извлекает аудио и ищет тишину через **FFmpeg** (`silencedetect`);
   - строит сегменты речи и нарезает видео по ним резкими склейками;
   - распознаёт речь через **mlx-whisper** (`mlx-community/whisper-large-v3-turbo`);
   - по желанию отмечает ключевые слова локальной LLM через **mlx-lm** (`mlx-community/Qwen3-4B-Instruct-2507-4bit`);
   - рисует субтитры в **Remotion** (`src/captions/`) прозрачными PNG-кадрами двумя браузерами сразу, пока идёт монтаж;
   - собирает фрагменты кадр в кадр: автоцвет, стиль цвета, зум и субтитры сразу, одно кодирование H.264 через **VideoToolbox**;
   - склеивает фрагменты без перекодирования видео, чистит звук и подмешивает музыку.
4. На выходе — один MP4.

## Улучшения

| Переключатель | Что делает | Где код |
|---------------|------------|---------|
| Чистый звук | `highpass` → шумодав RNNoise (`arnndn`, модель `pipeline/models/sh.rnnn`) → компрессор → `loudnorm` до −14 LUFS | `pipeline/audio.py` |
| Автоцвет | Общий контраст по яркости, баланс белого только по нейтральным участкам и не сильнее 1,5%. Кожу не перекрашивает | `pipeline/color.py` |
| Стиль цвета | LUT `.cube` 33³: Чисто, Кино, Закат, Тёплый, Холодный, Плёнка, Сочно. Формулы, без чужих файлов. Со стилем работает `lut3d`, это медленнее автоцвета | `pipeline/color.py` |
| Зум на склейках | Каждый второй кусок приближен до 110% | `pipeline/montage.py` (`ZOOM_SCALE`) |
| Ключевые слова | LLM выбирает ~10% важных слов, Remotion красит их жёлтым. Ошибка модели не роняет сборку | `pipeline/keywords.py` |
| Фоновая музыка | Свой файл по кругу, громкость 0.16, `sidechaincompress` от голоса | `pipeline/audio.py` |

## Требования к системе

| Компонент | Зачем |
|-----------|--------|
| **macOS** с **Apple Silicon** | `h264_videotoolbox`, MLX |
| **Node.js** 20+ | Electron, Remotion |
| **Python 3.10+** | Пайплайн |
| **FFmpeg-full** | Нарезка, `arnndn`, `lut3d`, VideoToolbox |
| **mlx-whisper**, **numpy** | Распознавание, автоцвет |
| **mlx-lm** | Только для ключевых слов |

## Установка

```bash
brew install ffmpeg-full
pip3 install mlx-whisper mlx-lm numpy
cd editor
npm install
```

Скрипт ищет FFmpeg сначала в `/opt/homebrew/opt/ffmpeg-full/bin`, потом в `PATH`. Python должен быть тем же `python3`, который видит Electron.

При первом запуске скачиваются: модель Whisper, браузер Chromium Headless Shell для Remotion (~100 МБ) и, если включены ключевые слова, модель Qwen (~2.3 ГБ).

## Запуск

```bash
npm run dev
```

### Пайплайн из терминала

```bash
python3 pipeline/edit.py \
  --input /path/to/video.mp4 \
  --output /path/to/output.mp4 \
  --min-silence 0.5 \
  --language ru \
  --clean-audio --auto-color --zoom-cuts --keywords \
  --look film \
  --music /path/to/music.mp3
```

- `--min-silence` — если передан, вырезает паузы длиннее этого порога (0.2–3.0 с). Без флага ролик не режется;
- `--no-captions` — собрать без субтитров;
- `--caption-scale` — размер субтитров, 1 это обычный (от 0.6 до 1.8);
- `--language` — `ru`, `en` или `auto`;
- `--look` — `none`, `clean`, `film`, `sunset`, `warm`, `cool`, `fade`, `vivid`;
- `--shot-zoom` — плавно приближает картинку и сбрасывает зум на каждой склейке и смене кадра. Вместе с `--zoom-cuts` не складывается: остаётся только плавный;
- `--shot-zoom-min` — зум только у склеек не короче этого числа секунд (1–8, по умолчанию 2). Более короткие остаются как есть;
- `--preview-seconds 60` — собрать только начало исходника (кнопка «Проба 1 мин»);
- флаги улучшений можно не передавать.

Прогресс печатается в stdout строками `STAGE\t…`, `PROGRESS\t…`, `STATUS\t…`, ошибки — `ERROR\t…`. Полный лог последнего запуска с выводом упавших команд ffmpeg — `~/Library/Logs/cutter/last-run.log`.

## Время, кэш и место

На M1 90 секунд записи со всеми улучшениями собираются ~105 с при первом запуске и ~32 с повторно (речь, ключевые слова и субтитры из кэша). Самое долгое — распознавание речи (~2× реального времени) и рисование субтитров; монтаж упирается в аппаратный кодировщик (~3× реального времени).

Кэш лежит в `~/Library/Caches/cutter/`: распознанная речь и ключевые слова (килобайты) и PNG-кадры субтитров (~2,5 ГБ на 17 минут ролика). Кадры другого ролика удаляются, если их не трогали больше часа. Папку можно удалить целиком — всё пересчитается. Частота анимации субтитров — `CAPTION_FPS_MAX` в `pipeline/captions.py`.

## Структура проекта

```
editor/
├── src/
│   ├── main/           # Electron: окно, IPC, запуск python3 pipeline/edit.py
│   ├── preload/        # Мост API window.cut
│   ├── renderer/       # React UI: cut-screen, cut-enhancements
│   ├── shared/         # ICutRequest, ICutEnhancements
│   └── captions/       # Remotion-композиция субтитров
├── scripts/
│   └── render-captions.mjs   # bundle + renderFrames кусками для субтитров
├── pipeline/
│   ├── edit.py         # Оркестрация: паузы, речь, порядок шагов
│   ├── montage.py      # Фрагменты кадр в кадр, склейка без перекодирования
│   ├── captions.py     # План кусков субтитров, запуск Remotion
│   ├── cache.py        # Кэш речи, ключевых слов, кадров субтитров
│   ├── tools.py        # Протокол прогресса, лог, ffmpeg
│   ├── audio.py        # Чистка звука, музыка
│   ├── color.py        # Автоцвет, LUT
│   ├── keywords.py     # Ключевые слова через mlx-lm
│   ├── fonts/          # Montserrat-ExtraBold.ttf
│   └── models/         # RNNoise sh.rnnn
└── job-plans/          # Планы крупных изменений
```

## Linux (без Apple Silicon)

Речь на Mac идёт через **mlx-whisper**; модели с Mac сюда не переносятся. На Linux нужен **faster-whisper** (скачает свою модель при первом распознавании):

```bash
python3 -m venv .venv-pipeline
source .venv-pipeline/bin/activate
pip install -r pipeline/requirements-linux.txt
pnpm dev
```

Electron в dev сам возьмёт `./.venv-pipeline/bin/python3`, если папка есть. Или явно: `CUTTER_PYTHON=/path/to/python3 pnpm dev`

Кэш распознанной речи: `~/.cache/cutter/` (на macOS — `~/Library/Caches/cutter/`). Нужны **ffmpeg** и **ffprobe** в `PATH` (`sudo apt install ffmpeg`).

Полная сборка ролика на Linux пока не доведена (нет VideoToolbox/MLX); из UI обычно работают анализ тишины, распознавание и правка текста.

## Типичные проблемы

| Симптом | Что проверить |
|---------|----------------|
| «Ошибка анализа» / не распознаёт речь | Linux: `pip install faster-whisper` в venv, тот же `python3` в PATH; macOS: `mlx-whisper` |
| «Не установлен mlx-whisper» | `pip3 install mlx-whisper`, тот же `python3`, что в PATH для Electron |
| «Не найден Node.js» | Node в `PATH` или `/opt/homebrew/bin/node` |
| «ffmpeg упал на шаге …» | Строка ошибки в сообщении, полный вывод — в `~/Library/Logs/cutter/last-run.log`; `ffmpeg-full`, есть ли `pipeline/models/sh.rnnn` |
| «Нет mlx-lm, ключевые слова пропускаю» | `pip3 install mlx-lm` |
| Очень долгий первый запуск | Скачивание моделей и браузера Remotion |

## Лицензии

- Montserrat — `pipeline/Montserrat-OFL.txt` (SIL Open Font License).
- Модель RNNoise — `pipeline/models/rnnoise-models-README.md` (по словам авторов, модели не являются объектом авторского права).
- Remotion — бесплатен для частных лиц и небольших команд, компаниям побольше нужна лицензия: [remotion.dev/license](https://remotion.dev/license).
