import { useMemo, useRef, type PointerEvent } from 'react'
import type { ISilenceAnalysis, IYouTubeChapter } from '../../../../../../../../../shared/i-cut'
import { formatDuration } from '@/utils/format-time'
import { speechSegments } from '@/utils/preview-edit'
import styles from './silence-timeline.module.css'

const RULER_STEPS = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600]

interface ISilenceTimelineProps {
  analysis: ISilenceAnalysis | null
  loading: boolean
  duration: number
  cutSilence: boolean
  minSilenceSeconds: number
  currentTime: number
  chapters: IYouTubeChapter[]
  onSeek: (seconds: number) => void
}

function percent(seconds: number, duration: number): string {
  return `${Math.max(0, Math.min(100, (seconds / duration) * 100))}%`
}

export function SilenceTimeline({
  analysis,
  loading,
  duration,
  cutSilence,
  minSilenceSeconds,
  currentTime,
  chapters,
  onSeek
}: ISilenceTimelineProps) {
  const draggingRef = useRef(false)
  const total = analysis && analysis.duration > 0 ? analysis.duration : duration

  const stats = useMemo(() => {
    if (!analysis || analysis.duration <= 0) return null
    const segments = speechSegments(analysis.silences, analysis.duration, minSilenceSeconds)
    const kept = segments.reduce((sum, [start, end]) => sum + (end - start), 0)
    const removed = Math.max(0, analysis.duration - kept)
    return { segments, kept, removed, cuts: Math.max(0, segments.length - 1) }
  }, [analysis, minSilenceSeconds])

  const ticks = useMemo(() => {
    if (total <= 0) return []
    const step = RULER_STEPS.find((value) => total / value <= 8) ?? 3600
    const result: number[] = []
    for (let at = 0; at < total - step * 0.4; at += step) result.push(at)
    return result
  }, [total])

  if (total <= 0) {
    return (
      <div className={styles.timeline}>
        <div className={styles.track} data-loading="true" />
      </div>
    )
  }

  const seekFromPointer = (event: PointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect()
    const ratio = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width))
    onSeek(ratio * total)
  }

  const summary = loading
    ? 'Ищу паузы…'
    : !stats
      ? null
      : cutSilence
        ? `Останется ${formatDuration(stats.kept)} из ${formatDuration(total)} · −${formatDuration(stats.removed)} · ${stats.cuts} склеек`
        : `Паузы длиннее ${minSilenceSeconds.toFixed(1)} с: ${formatDuration(stats.removed)} из ${formatDuration(total)}`

  return (
    <div className={styles.timeline}>
      <div className={styles.header}>
        <span className={styles.summary}>{summary}</span>
        <span className={styles.legend}>
          <span className={styles.legendItem}>
            <span className={styles.swatch} data-kind="speech" />
            Речь
          </span>
          <span className={styles.legendItem}>
            <span className={styles.swatch} data-kind="silence" data-active={cutSilence} />
            {cutSilence ? 'Вырежется' : 'Паузы'}
          </span>
        </span>
      </div>

      <div
        className={styles.scrubber}
        role="slider"
        tabIndex={0}
        aria-label="Таймлайн видео"
        aria-valuemin={0}
        aria-valuemax={Math.round(total)}
        aria-valuenow={Math.round(currentTime)}
        aria-valuetext={formatDuration(currentTime)}
        onPointerDown={(event) => {
          draggingRef.current = true
          event.currentTarget.setPointerCapture(event.pointerId)
          seekFromPointer(event)
        }}
        onPointerMove={(event) => {
          if (draggingRef.current) seekFromPointer(event)
        }}
        onPointerUp={(event) => {
          draggingRef.current = false
          event.currentTarget.releasePointerCapture(event.pointerId)
        }}
      >
        <div className={styles.markers}>
          {chapters.map((chapter, index) => (
            <span
              key={`${chapter.time}-${index}`}
              className={styles.marker}
              style={{ left: percent(chapter.time, total) }}
              title={`${formatDuration(chapter.time)} ${chapter.title}`}
            />
          ))}
        </div>

        <div className={styles.track} data-active={cutSilence} data-loading={loading}>
          {stats?.segments.map(([start, end], index) => (
            <span
              key={`${start}-${index}`}
              className={styles.segment}
              style={{ left: percent(start, total), width: percent(end - start, total) }}
            />
          ))}
        </div>

        <div className={styles.ruler}>
          {ticks.map((at) => (
            <span key={at} className={styles.tick} style={{ left: percent(at, total) }}>
              {formatDuration(at)}
            </span>
          ))}
        </div>

        <span className={styles.playhead} style={{ left: percent(currentTime, total) }} />
      </div>
    </div>
  )
}
