import { Button, Modal, Popover } from '@timmi0-o/frontend-core/ui-kit'
import { useState } from 'react'
import type { ICutProgress, ICutStage } from '../../../../shared/i-cut'
import { CutProgress, cutOverallFraction } from '@/components/cut-progress'
import { type IQueueItem, type IQueueStatus } from '@/components/queue-panel'
import { fileLabel } from '@/utils/file-label'
import styles from './export-progress.module.css'

type IPhase = 'idle' | 'running' | 'done' | 'error'

interface IExportJob {
  id: string
  title: string
  outputPath: string
  status: IQueueStatus
  error?: string
  live: boolean
}

interface IExportProgressProps {
  phase: IPhase
  stages: ICutStage[]
  progress: ICutProgress
  startedAt: number
  error: string
  inputPath: string
  resultPath: string | null
  queue: IQueueItem[]
  onCancel: () => void
  onReveal: (filePath: string) => void
}

const statusLabels: Record<IQueueStatus, string> = {
  pending: 'Ждёт',
  running: 'Собирается',
  done: 'Готово',
  error: 'Ошибка'
}

const ringRadius = 10
const ringLength = 2 * Math.PI * ringRadius

function statusOf(phase: 'running' | 'done' | 'error'): IQueueStatus {
  if (phase === 'running') return 'running'
  if (phase === 'done') return 'done'
  return 'error'
}

function jobsOf(
  queue: IQueueItem[],
  phase: IPhase,
  inputPath: string,
  resultPath: string | null,
  error: string
): IExportJob[] {
  const fromQueue = queue.map((item) => ({
    id: item.id,
    title: fileLabel(item.inputPath),
    outputPath: item.outputPath,
    status: item.status,
    error: item.error,
    live: item.status === 'running' || (phase !== 'idle' && resultPath !== null && item.outputPath === resultPath && item.status !== 'pending')
  }))
  if (fromQueue.some((job) => job.live) || phase === 'idle' || !resultPath) return fromQueue
  return [
    {
      id: 'current',
      title: fileLabel(inputPath),
      outputPath: resultPath,
      status: statusOf(phase),
      error: phase === 'error' ? error : undefined,
      live: true
    },
    ...fromQueue
  ]
}

function ringLabel(phase: IPhase, percent: number): string {
  if (phase === 'running') return `Сборка, ${percent}%`
  if (phase === 'done') return 'Ролик готов'
  if (phase === 'error') return 'Сборка остановилась'
  return 'Очередь сборки'
}

export function ExportProgress({
  phase,
  stages,
  progress,
  startedAt,
  error,
  inputPath,
  resultPath,
  queue,
  onCancel,
  onReveal
}: IExportProgressProps) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [pickedId, setPickedId] = useState<string | null>(null)
  const jobs = jobsOf(queue, phase, inputPath, resultPath, error)
  const picked = jobs.find((job) => job.id === pickedId) ?? null
  const fraction = phase === 'idle' || stages.length === 0 ? 0 : cutOverallFraction(phase, stages, progress)
  const percent = Math.round(fraction * 100)

  if (jobs.length === 0) return null

  const openJob = (id: string) => {
    setMenuOpen(false)
    setPickedId(id)
  }

  return (
    <>
      <Popover open={menuOpen} onOpenChange={setMenuOpen} placement="bottom-end" offset={6}>
        <Popover.Trigger>
          <Button variant="ghost" size="sm" isIconOnly className={styles.trigger} data-phase={phase} aria-label={ringLabel(phase, percent)}>
            <svg className={styles.ring} width="22" height="22" viewBox="0 0 28 28" aria-hidden="true">
              <circle className={styles.track} cx="14" cy="14" r={ringRadius} />
              {fraction > 0 ? (
                <circle
                  className={styles.value}
                  cx="14"
                  cy="14"
                  r={ringRadius}
                  strokeDasharray={`${ringLength} ${ringLength}`}
                  strokeDashoffset={ringLength * (1 - fraction)}
                  transform="rotate(-90 14 14)"
                />
              ) : null}
            </svg>
          </Button>
        </Popover.Trigger>
        <Popover.Content className={styles.menu}>
          <ul className={styles.list}>
            {jobs.map((job) => (
              <li key={job.id}>
                <button type="button" className={styles.row} onClick={() => openJob(job.id)}>
                  <span className={styles.name}>{job.title}</span>
                  <span className={styles.badge} data-status={job.status}>
                    {job.live && phase === 'running' ? `${percent}%` : statusLabels[job.status]}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </Popover.Content>
      </Popover>

      <Modal open={picked !== null} onOpenChange={(open) => { if (!open) setPickedId(null) }} title={picked?.title ?? 'Сборка'}>
        {picked ? (
          <>
            <Modal.Header>
              <Modal.Title>{picked.title}</Modal.Title>
              <Modal.Description>{statusLabels[picked.status]}</Modal.Description>
              <Modal.CloseButton />
            </Modal.Header>
            <Modal.Body>
              {picked.live && stages.length > 0 ? (
                <>
                  <CutProgress plain phase={phase === 'idle' ? 'running' : phase} stages={stages} progress={progress} startedAt={startedAt} />
                  {phase === 'error' && error ? <p className={styles.error}>{error}</p> : null}
                </>
              ) : (
                <div className={styles.plain}>
                  {picked.error ? <p className={styles.error}>{picked.error}</p> : null}
                  <p className={styles.path}>{fileLabel(picked.outputPath)}</p>
                </div>
              )}
            </Modal.Body>
            <Modal.Footer>
              {phase === 'running' && picked.live ? (
                <Button variant="danger" size="sm" onClick={onCancel}>
                  Остановить
                </Button>
              ) : (
                <>
                  <Button variant="ghost" size="sm" onClick={() => setPickedId(null)}>
                    Закрыть
                  </Button>
                  {picked.status === 'done' ? (
                    <Button variant="primary" size="sm" onClick={() => onReveal(picked.outputPath)}>
                      Показать в Finder
                    </Button>
                  ) : null}
                </>
              )}
            </Modal.Footer>
          </>
        ) : null}
      </Modal>
    </>
  )
}
