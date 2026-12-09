# Нарезка (editor)

Локальное десктоп-приложение для **macOS**: убирает длинные паузы из записи, склеивает фрагменты резким монтажом и **вшивает субтитры** с подсветкой текущего слова. Обработка идёт на вашем компьютере — видео никуда не отправляется.

## Что делает приложение

1. Вы выбираете исходное видео (MP4, MOV, MKV, WebM, M4V) и порог паузы (0.3–1.2 с).
2. Electron-интерфейс запускает Python-скрипт `pipeline/edit.py`.
3. Пайплайн:
   - извлекает аудио и ищет тишину через **FFmpeg** (`silencedetect`);
   - строит сегменты речи и нарезает видео по ним (с лёгким fade на стыках аудио);
   - распознаёт речь через **mlx-whisper** (модель `mlx-community/whisper-large-v3-turbo`, при первом запуске скачивается с Hugging Face);
   - раскладывает строки субтитров (шрифт **Montserrat ExtraBold**, Pillow) и генерирует **ASS** с анимацией «таблетки» под активным словом;
   - кодирует H.264 через **VideoToolbox** и вшивает субтитры фильтром `subtitles` (нужен FFmpeg с **libass**).
4. На выходе — один MP4 с субтитрами в кадре.

Язык распознавания: русский, английский или автоопределение.

## Требования к системе

| Компонент | Зачем |
|-----------|--------|
| **macOS** с чипом **Apple Silicon** (M1/M2/M3…) | Кодирование `h264_videotoolbox`, распознавание через MLX |
| **Node.js** 20+ | Electron, сборка UI |
| **Python 3.10+** | Пайплайн `edit.py` |
| **FFmpeg + FFprobe** с libass | Нарезка, тишина, вшивание ASS |
| **mlx-whisper** | Транскрипция с таймкодами слов |
| **Pillow** | Расчёт ширины строк субтитров |

Приложение рассчитано на Mac с Apple Silicon. На Intel-mac или Linux пайплайн по умолчанию не заработает без замены кодека и бэкенда Whisper.

## Установка инструментов

### Homebrew

Если Homebrew ещё нет: [https://brew.sh](https://brew.sh)

### FFmpeg (рекомендуется полная сборка)

Скрипт сначала ищет бинарники в `/opt/homebrew/opt/ffmpeg-full/bin`, иначе — `ffmpeg`/`ffprobe` из `PATH`.

```bash
brew install ffmpeg-full
```

Проверка:

```bash
ffmpeg -filters 2>&1 | grep subtitles
ffprobe -version
```

В списке фильтров должно быть `subtitles` (libass).

### Python-зависимости

В том же окружении, откуда вызывается `python3` (тот же интерпретатор, что видит Electron):

```bash
pip3 install mlx-whisper Pillow
```

При первой нарезке mlx-whisper скачает модель Whisper (~несколько ГБ). Нужен доступ в интернет только для этой загрузки.

### Node-зависимости

Из корня проекта `editor/`:

```bash
cd editor
npm install
```

## Запуск приложения

### Режим разработки

```bash
npm run dev
```

Откроется окно **«Нарезка»**: выбор файла → настройки → **Собрать**. Ход работы отображается в статусе; по завершении можно открыть файл в Finder.

### Сборка

```bash
npm run build
npm run preview   # просмотр собранной версии
```

## Запуск пайплайна из терминала

Без Electron, для отладки:

```bash
python3 pipeline/edit.py \
  --input /path/to/video.mp4 \
  --output /path/to/output.mp4 \
  --min-silence 0.5 \
  --language ru
```

Параметры:

- `--min-silence` — минимальная длина паузы для вырезания (0.2–3.0 с, по умолчанию `0.5`);
- `--language` — `ru`, `en` или `auto`.

Прогресс печатается в stdout строками `STATUS\t…`, ошибки — `ERROR\t…`.

## Структура проекта

```
editor/
├── src/
│   ├── main/           # Electron: окно, IPC, запуск python3 pipeline/edit.py
│   ├── preload/        # Мост API window.cut для renderer
│   ├── renderer/       # React UI (экран «Нарезка»)
│   ├── shared/         # Типы запроса нарезки (ICutRequest)
│   └── captions/       # Remotion-композиция для превью стиля субтитров
├── pipeline/
│   ├── edit.py         # Вся обработка видео
│   └── fonts/          # Montserrat-ExtraBold.ttf для ASS
├── electron.vite.config.ts
└── package.json
```

### Remotion (опционально, для разработки субтитров)

В `src/captions/` лежит превью оверлея субтитров (тот же визуальный язык, что в ASS). Финальный ролик рендерит Python через FFmpeg, не Remotion.

Превью в Remotion Studio (после `npm install`):

```bash
npx remotion studio src/captions/index.ts
```

## NPM-скрипты

| Команда | Описание |
|---------|----------|
| `npm run dev` | Electron + hot reload |
| `npm run build` | Сборка main/preload/renderer в `out/` |
| `npm run preview` | Запуск после `build` |

## Основные npm-зависимости

- **electron**, **electron-vite**, **vite**, **typescript** — оболочка приложения
- **react**, **react-dom** — интерфейс
- **remotion**, **@remotion/\*** — превью и замеры текста для субтитров

## Типичные проблемы

| Симптом | Что проверить |
|---------|----------------|
| «Не установлен mlx-whisper» | `pip3 install mlx-whisper`, тот же `python3`, что в PATH для Electron |
| «Не установлен Pillow» | `pip3 install Pillow` |
| Ошибка на шаге «субтитры» | FFmpeg с libass (`ffmpeg-full`), шрифт `pipeline/fonts/Montserrat-ExtraBold.ttf` |
| «В видео нет звука» | В исходнике должен быть аудиодорожка |
| Очень долгий первый запуск | Скачивание модели Whisper |
| ffmpeg не найден | `brew install ffmpeg-full` или добавьте FFmpeg в `PATH` |

## Лицензия шрифта

Montserrat — см. `pipeline/Montserrat-OFL.txt` (SIL Open Font License).