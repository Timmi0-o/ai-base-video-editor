import { useEffect, useState } from 'react'
import {
  Check,
  Clapperboard,
  FileVideo,
  Mic,
  PackageCheck,
  Palette,
  Scissors,
  Sparkles,
  X,
  type LucideIcon
} from 'lucide-react'
import type { ICutProgress, ICutStage } from '../../../../../../../../../shared/i-cut'
import styles from './cut-progress.module.css'

type IRunPhase = 'running' | 'done' | 'error'
type IStageState = 'pending' | 'active' | 'done' | 'error'

const stageMeta: Record<ICutStage, { label: string; weight: number; icon: LucideIcon }> = {
  prepare: { label: 'Подготовка', weight: 1, icon: FileVideo },
  silence: { label: 'Поиск пауз', weight: 1, icon: Scissors },
  speech: { label: 'Распознавание речи', weight: 8, icon: Mic },
  keywords: { label: 'Ключевые слова', weight: 3, icon: Sparkles },
  color: { label: 'Цвет', weight: 0.3, icon: Palette },
  montage: { label: 'Монтаж и субтитры', weight: 9, icon: Clapperboard },
  final: { label: 'Сведение звука', weight: 0.7, icon: PackageCheck }
}

interface ICutProgressProps {
  phase: IRunPhase
  stages: ICutStage[]
  progress: ICutProgress
  startedAt: number
  plain?: boolean
}

export function cutOverallFraction(phase: IRunPhase, stages: ICutStage[], progress: ICutProgress): number {
  if (phase === 'done') return 1
  const found = progress.stage ? stages.indexOf(progress.stage) : 0
  const currentIndex = found >= 0 ? found : 0
  return overallFraction(stages, currentIndex, progress.fraction)
}

function formatElapsed(milliseconds: number): string {
  const total = Math.max(0, Math.floor(milliseconds / 1000))
  const minutes = Math.floor(total / 60)
  const seconds = total % 60
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}

function useElapsed(startedAt: number, running: boolean): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!running) return
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [running])
  return now - startedAt
}

function useStageDurations(stages: ICutStage[], currentIndex: number, phase: IRunPhase, startedAt: number) {
  const [durations, setDurations] = useState<Partial<Record<ICutStage, number>>>({})
  const [mark, setMark] = useState({ index: 0, at: startedAt })

  if (mark.at < startedAt) {
    setMark({ index: 0, at: startedAt })
    setDurations({})
  }

  useEffect(() => {
    const finished = phase === 'done' ? stages.length : currentIndex
    if (finished <= mark.index) return
    const now = Date.now()
    setDurations((current) => {
      const next = { ...current }
      for (let index = mark.index; index < finished; index += 1) {
        next[stages[index]] = index === mark.index ? now - mark.at : 0
      }
      return next
    })
    setMark({ index: finished, at: now })
  }, [currentIndex, phase, stages, mark])

  return durations
}

function overallFraction(stages: ICutStage[], currentIndex: number, fraction: number | null): number {
  const total = stages.reduce((sum, stage) => sum + stageMeta[stage].weight, 0)
  const before = stages.slice(0, currentIndex).reduce((sum, stage) => sum + stageMeta[stage].weight, 0)
  const current = stages[currentIndex] ? stageMeta[stages[currentIndex]].weight * (fraction ?? 0) : 0
  return total ? (before + current) / total : 0
}

function StageIcon({ stage, state }: { stage: ICutStage; state: IStageState }) {
  const Icon = stageMeta[stage].icon
  return (
    <span className={styles.icon} aria-hidden="true">
      {state === 'active' ? <span className={styles.ring} /> : null}
      <Icon className={styles.glyph} size={16} strokeWidth={2} />
      {state === 'done' ? (
        <span key="done" className={styles.badge} data-kind="done">
          <Check size={10} strokeWidth={3.5} />
        </span>
      ) : null}
      {state === 'error' ? (
        <span key="error" className={styles.badge} data-kind="error">
          <X size={10} strokeWidth={3.5} />
        </span>
      ) : null}
    </span>
  )
}

export function CutProgress({ phase, stages, progress, startedAt, plain = false }: ICutProgressProps) {
  const elapsed = useElapsed(startedAt, phase === 'running')
  const found = progress.stage ? stages.indexOf(progress.stage) : 0
  const currentIndex = found >= 0 ? found : 0
  const durations = useStageDurations(stages, currentIndex, phase, startedAt)
  const overall = phase === 'done' ? 1 : overallFraction(stages, currentIndex, progress.fraction)
  const percent = Math.round(overall * 100)
  const title = phase === 'done' ? 'Ролик готов' : phase === 'error' ? 'Сборка остановилась' : 'Собираю ролик'

  return (
    <div className={styles.progress} data-phase={phase} data-plain={plain}>
      <div className={styles.header}>
        <span className={styles.title}>{title}</span>
        <span className={styles.numbers}>
          <span>{percent}%</span>
          <span className={styles.elapsed}>{formatElapsed(elapsed)}</span>
        </span>
      </div>

      <div
        className={styles.bar}
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
      >
        <span className={styles.fill} style={{ width: `${Math.max(percent, 2)}%` }} />
      </div>

      <ol className={styles.stages}>
        {stages.map((stage, index) => {
          const state: IStageState =
            phase === 'done' || index < currentIndex
              ? 'done'
              : index > currentIndex
                ? 'pending'
                : phase === 'error'
                  ? 'error'
                  : 'active'
          const showDetail = state === 'active' || state === 'error'
          return (
            <li
              key={stage}
              className={styles.stage}
              data-state={state}
              style={{ animationDelay: `${index * 40}ms` }}
            >
              <StageIcon stage={stage} state={state} />
              <span className={styles.body}>
                <span className={styles.label}>{stageMeta[stage].label}</span>
                {showDetail && progress.message ? (
                  <span key={progress.message} className={styles.message}>
                    {progress.message}
                  </span>
                ) : null}
                {state === 'active' ? (
                  <span className={styles.stageBar} data-indeterminate={progress.fraction === null}>
                    <span
                      className={styles.stageFill}
                      style={progress.fraction === null ? undefined : { width: `${progress.fraction * 100}%` }}
                    />
                  </span>
                ) : null}
              </span>
              {state === 'done' && durations[stage] !== undefined ? (
                <span className={styles.duration}>{formatElapsed(durations[stage] ?? 0)}</span>
              ) : null}
            </li>
          )
        })}
      </ol>
    </div>
  )
}
