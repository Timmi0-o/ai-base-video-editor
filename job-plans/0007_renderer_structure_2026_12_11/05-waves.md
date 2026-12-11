# Волны

## Волна 1 — раскладка

Перенос папок, правка алиасов `@/` и относительных импортов в `shared` / `captions` / `pipeline`. Сборка `pnpm run build` проходит. Поведение то же.

DoD: нет `components/home-screen`, `components/editor-screen`, `context/`, `services/`. Импорты резолвятся.

## Волна 2 — экран редактора

`pages/editor/index.tsx` тоньше 300 строк. Панели, документ, экспорт и утилиты — в `hooks/` и `editor.utils.ts`.

DoD: файл экрана ≤ 300 строк, сборка проходит.

## Волна 3 — превью

`video-stage/index.tsx` тоньше 300 строк. Воспроизведение — в `hooks/`, хром Reels — в `components/reels-chrome`.

DoD: файл превью ≤ 300 строк, сборка проходит.
