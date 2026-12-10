import { Button } from '@timmi0-o/frontend-core/ui-kit'
import type { ICutAspect } from '../../../../shared/i-cut'
import { FolderOpen, Layers, Plus, X } from 'lucide-react'
import { fileLabel } from '@/utils/file-label'
import styles from './queue-panel.module.css'

export type IQueueStatus = 'pending' | 'running' | 'done' | 'error'

export interface IQueueItem {
  id: string
  inputPath: string
  outputPath: string
  status: IQueueStatus
  aspect?: ICutAspect
  captionPosition?: number
  error?: string
}

interface IQueuePanelProps {
  items: IQueueItem[]
  activeInputPath: string | null
  running: boolean
  onAddFiles: () => void
  onSelect: (item: IQueueItem) => void
  onRemove: (id: string) => void
  onReveal: (filePath: string) => void
  onRunQueue: () => void
}

const statusLabels: Record<IQueueStatus, string> = {
  pending: 'Ждёт',
  running: 'Собирается',
  done: 'Готово',
  error: 'Ошибка'
}

export function QueuePanel({
  items,
  activeInputPath,
  running,
  onAddFiles,
  onSelect,
  onRemove,
  onReveal,
  onRunQueue
}: IQueuePanelProps) {
  const pendingCount = items.filter((item) => item.status === 'pending' || item.status === 'error').length

  return (
    <div className={styles.queue}>
      <p className={styles.hint}>Соберёт файлы по очереди с текущими настройками редактора.</p>

      {items.length > 0 ? (
        <ul className={styles.list}>
          {items.map((item) => (
            <li key={item.id} className={styles.item} data-active={item.inputPath === activeInputPath}>
              <button type="button" className={styles.nameBtn} disabled={running} onClick={() => onSelect(item)}>
                <span className={styles.name}>{fileLabel(item.inputPath)}</span>
                {item.error ? <span className={styles.errorText}>{item.error}</span> : null}
              </button>
              <span className={styles.badge} data-status={item.status}>
                {statusLabels[item.status]}
              </span>
              {item.status === 'done' ? (
                <Button
                  variant="ghost"
                  size="xs"
                  isIconOnly
                  aria-label="Показать в Finder"
                  onClick={() => onReveal(item.outputPath)}
                >
                  <FolderOpen size={14} strokeWidth={2} />
                </Button>
              ) : null}
              {item.status !== 'running' ? (
                <Button
                  variant="ghost"
                  size="xs"
                  isIconOnly
                  isDisabled={running}
                  aria-label={`Убрать ${fileLabel(item.inputPath)} из очереди`}
                  onClick={() => onRemove(item.id)}
                >
                  <X size={14} strokeWidth={2} />
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <div className={styles.empty}>
          <Layers size={20} strokeWidth={1.75} aria-hidden="true" />
          <span>Очередь пуста</span>
        </div>
      )}

      <div className={styles.actions}>
        <Button variant="secondary" size="sm" fullWidth isDisabled={running} onClick={onAddFiles}>
          <Plus size={14} strokeWidth={2} aria-hidden="true" />
          Добавить видео
        </Button>
        {pendingCount > 0 ? (
          <Button variant="primary" size="sm" fullWidth isDisabled={running} onClick={onRunQueue}>
            Собрать очередь · {pendingCount}
          </Button>
        ) : null}
      </div>
    </div>
  )
}
