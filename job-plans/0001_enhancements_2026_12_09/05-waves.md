# Волны

## 1. Контракт и UI

Файлы: `src/shared/i-cut.ts`, `src/main/index.ts`, `src/preload/index.ts`, `src/renderer/src/env.d.ts`, `cut-screen/index.tsx`, `cut-screen.module.css`.

DoD: переключатели и выбор музыки на экране, флаги доходят до `edit.py`, typecheck и build проходят.

## 2. Звук и музыка

Файлы: `pipeline/edit.py`, `pipeline/models/`.

DoD: на фикстуре громкость около −14 LUFS (`ebur128`), с музыкой голос слышно поверх неё.

## 3. Автоцвет, LUT, зум

Файлы: `pipeline/edit.py`.

DoD: кадры до и после сравнены глазами, у зума на соседних сегментах разный масштаб.

## 4. Ключевые слова

Файлы: `pipeline/edit.py`, `src/captions/*`.

DoD: на фикстуре часть слов отмечена и окрашена; без модели сборка не падает.

## 5. Документация и прогон

DoD: README отражает Remotion и новые флаги, полная сборка фикстуры со всеми флагами.
