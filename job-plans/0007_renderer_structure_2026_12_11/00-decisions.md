# Решения

Эталон: `my-master-next-app` — `component-colocation`, `component-decomposition`, `page-folder-placement`, `folder-index`.

- Экраны маршрутов лежат в `src/renderer/src/components/pages/<экран>/`, точка входа `index.tsx`.
- Куски, которые снаружи экрана не импортируются, лежат в `pages/<экран>/components/`.
- Превью тянет подписи и таймлайн только внутрь себя: `video-stage/components/`.
- Прогресс нарезки нужен только экрану экспорта: `export-progress/components/cut-progress`.
- Примитивы `setting-switch` и `color-swatches` — `components/shared/`.
- `AppShell` — `components/providers/app-shell`.
- Query-хуки видео — `hooks/video`, не `services/`.
- Тип очереди `IQueueItem` живёт в `types/i-queue.ts`, чтобы провайдер не импортировал UI страницы.
- `routes/`, `lib/`, `utils/` остаются: это роутер и чистые хелперы приложения, не компоненты.
- Мёртвый реэкспорт `cut-screen` удаляется: на него нет импортов.
- Файл компонента длиннее 300 строк недопустим. Логика уходит в `hooks/`, чистые функции — в `*.utils.ts`.
