# Волны

## Волна 1 — Токены, окно, стартовая страница
- `styles.css`: новые токены под `:root` / `html.dark`, алиасы старых имён.
- `src/main/index.ts`: `hiddenInset`, фон окна по теме, IPC `cut:video-info`, `image/jpeg` в `media://`.
- `pipeline/thumbnail.py`: `ffprobe` + кадр `480px` JPEG с кэшем.
- `src/shared/i-cut.ts`: `IVideoInfo`; preload + `env.d.ts`.
- `utils/recent-videos.ts`, `components/home-screen`, `components/recent-videos`.
- **DoD**: стартовая страница показывает недавние с превью; отсутствующий файл помечен; клик открывает редактор.

## Волна 2 — Каркас редактора
- `utils/editor-settings.ts`: `IEditorSettings`, значения по умолчанию, перевод в пресет и в поля запроса.
- `components/editor-topbar`, `components/video-stage` (плеер + свои контролы + таймлайн), `components/editor-inspector`
  (вкладки), транскрипт — левая панель на всю высоту.
- Удаляются `presets-bar` и `cut-enhancements` (их содержимое переезжает в инспектор и меню пресетов).
- **DoD**: все настройки прошлой версии доступны во вкладках; `tsc` + build зелёные.

## Волна 3 — Прогресс, очередь, меню
- Прогресс сборки — плавающая карточка над видео (Остановить / Показать в Finder / Закрыть).
- Очередь — `Drawer` справа; меню пресетов (`DropdownMenu` + `Modal` сохранения/удаления); меню экспорта.
- **DoD**: скриншоты стартовой страницы и редактора в светлой и тёмной теме через mock-мост.
