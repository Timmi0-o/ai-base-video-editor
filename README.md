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
   - рисует субтитры в **Remotion** (`src/captions/`) прозрачным слоем ProRes 4444;
   - применяет автоцвет, стиль цвета (LUT) и зум на склейках при рендере фрагментов;
   - склеивает фрагменты, кладёт слой субтитров поверх, чистит звук и подмешивает музыку, кодирует H.264 через **VideoToolbox**.
4. На выходе — один MP4.

## Улучшения

| Переключатель | Что делает | Где код |
|---------------|------------|---------|
| Чистый звук | `highpass` → шумодав RNNoise (`arnndn`, модель `pipeline/models/sh.rnnn`) → компрессор → `loudnorm` до −14 LUFS | `pipeline/audio.py` |
| Автоцвет | По ~24 кадрам считает уровни и баланс белого, применяет постоянные `colorlevels` + `colorchannelmixer` | `pipeline/color.py` |
| Стиль цвета | «Кино», «Тёплый», «Холодный» — LUT `.cube` 33³, генерируется формулами во временной папке | `pipeline/color.py` |
| Зум на склейках | Каждый второй кусок приближен до 110% | `pipeline/edit.py` (`ZOOM_SCALE`) |
| Ключевые слова | LLM выбирает ~10% важных слов, Remotion красит их жёлтым. Ошибка модели не роняет сборку | `pipeline/keywords.py` |
| Фоновая музыка | Свой файл по кругу, громкость 0.16, `sidechaincompress` от голоса | `pipeline/audio.py` |

## Требования к системе

| Компонент | Зачем |
|-----------|--------|
| **macOS** с **Apple Silicon** | `h264_videotoolbox`, MLX |
| **Node.js** 20+ | Electron, Remotion |
| **Python 3.10+** | Пайплайн |
| **FFmpeg-full** | Нарезка, `arnndn`, `lut3d`, ProRes |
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

- `--min-silence` — минимальная длина паузы (0.2–3.0 с);
- `--language` — `ru`, `en` или `auto`;
- `--look` — `none`, `film`, `warm`, `cool`;
- флаги улучшений можно не передавать.

Прогресс печатается в stdout строками `STATUS\t…`, ошибки — `ERROR\t…`.

## Время и место

Для 20-минутной записи: распознавание ~4 мин, субтитры ~7–8 мин (30 fps), фрагменты и склейка ~5 мин, ключевые слова ещё ~1–2 мин. Временный слой субтитров ~3–4 ГБ, удаляется после сборки. Частота анимации субтитров — `CAPTION_FPS_MAX` в `pipeline/edit.py`.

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
│   └── render-captions.mjs   # bundle + renderMedia для субтитров
├── pipeline/
│   ├── edit.py         # Оркестрация сборки
│   ├── tools.py        # STATUS/ERROR, ffmpeg
│   ├── audio.py        # Чистка звука, музыка
│   ├── color.py        # Автоцвет, LUT
│   ├── keywords.py     # Ключевые слова через mlx-lm
│   ├── fonts/          # Montserrat-ExtraBold.ttf
│   └── models/         # RNNoise sh.rnnn
└── job-plans/          # Планы крупных изменений
```

## Типичные проблемы

| Симптом | Что проверить |
|---------|----------------|
| «Не установлен mlx-whisper» | `pip3 install mlx-whisper`, тот же `python3`, что в PATH для Electron |
| «Не найден Node.js» | Node в `PATH` или `/opt/homebrew/bin/node` |
| Ошибка на шаге «субтитры» | `ffmpeg-full`, есть ли `pipeline/models/sh.rnnn` |
| «Нет mlx-lm, ключевые слова пропускаю» | `pip3 install mlx-lm` |
| Очень долгий первый запуск | Скачивание моделей и браузера Remotion |

## Лицензии

- Montserrat — `pipeline/Montserrat-OFL.txt` (SIL Open Font License).
- Модель RNNoise — `pipeline/models/rnnoise-models-README.md` (по словам авторов, модели не являются объектом авторского права).
- Remotion — бесплатен для частных лиц и небольших команд, компаниям побольше нужна лицензия: [remotion.dev/license](https://remotion.dev/license).
