import { Button, Input } from '@timmi0-o/frontend-core/ui-kit'
import { Sparkles } from 'lucide-react'
import { useState } from 'react'
import type { IClipSuggestion, IVideoInsights } from '../../../../../../../shared/i-cut'
import styles from './insights-panel.module.css'

interface IInsightsPanelProps {
  insights: IVideoInsights | null
  loading: boolean
  error: string
  disabled: boolean
  onGenerate: () => void
  onSeek: (seconds: number) => void
  onChange: (insights: IVideoInsights) => void
  onExportClip: (clip: IClipSuggestion, index: number) => void
}

function parseStamp(value: string): number | null {
  const parts = value.trim().split(':')
  if (parts.length < 2 || parts.length > 3) return null
  const numbers = parts.map((part) => Number(part))
  if (numbers.some((part) => !Number.isFinite(part) || part < 0)) return null
  const seconds = numbers[numbers.length - 1]
  const minutes = numbers[numbers.length - 2]
  const hours = numbers.length === 3 ? numbers[0] : 0
  if (seconds === undefined || minutes === undefined || hours === undefined) return null
  if (minutes >= 60 || seconds >= 60) return null
  return hours * 3600 + minutes * 60 + seconds
}

function formatStamp(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds))
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const secs = total % 60
  if (hours > 0) return `${hours}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
  return `${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
}

export function InsightsPanel({
  insights,
  loading,
  error,
  disabled,
  onGenerate,
  onSeek,
  onChange,
  onExportClip
}: IInsightsPanelProps) {
  const [copied, setCopied] = useState(false)

  const copyForYouTube = async () => {
    if (!insights) return
    const chaptersText = insights.chapters.map((chapter) => `${formatStamp(chapter.time)} ${chapter.title}`).join('\n')
    const full = [insights.description, chaptersText].filter(Boolean).join('\n\n')
    await navigator.clipboard.writeText(full)
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1800)
  }

  return (
    <section className={styles.card}>
      <div className={styles.header}>
        <span className={styles.headerIcon} aria-hidden="true">
          <Sparkles size={16} strokeWidth={2} />
        </span>
        <div className={styles.headerText}>
          <h2 className={styles.title}>Главы YouTube и клипы</h2>
          <p className={styles.hint}>Локальная модель соберёт таймкоды, описание и лучшие моменты для Shorts</p>
        </div>
      </div>
      <Button
        variant={insights ? 'secondary' : 'primary'}
        size="sm"
        fullWidth
        isDisabled={disabled}
        isPending={loading}
        onClick={onGenerate}
      >
        {insights ? 'Сгенерировать заново' : 'Сгенерировать'}
      </Button>

      {error ? <p className={styles.error}>{error}</p> : null}

      {insights ? (
        <div className={styles.content}>
          {insights.description ? <p className={styles.description}>{insights.description}</p> : null}

          <div className={styles.section}>
            <div className={styles.sectionHeader}>
              <span className={styles.sectionTitle}>Главы</span>
              <Button variant="ghost" size="xs" onClick={() => void copyForYouTube()}>
                {copied ? 'Скопировано' : 'Скопировать для YouTube'}
              </Button>
            </div>
            <ul className={styles.chapters}>
              {insights.chapters.map((chapter, index) => (
                <li key={`${index}-${chapter.time}`} className={styles.chapterRow}>
                  <input
                    className={styles.timeInput}
                    aria-label={`Время главы ${index + 1}`}
                    defaultValue={formatStamp(chapter.time)}
                    onBlur={(event) => {
                      const next = parseStamp(event.target.value)
                      if (next === null) {
                        event.target.value = formatStamp(chapter.time)
                        return
                      }
                      const chapters = insights.chapters.map((item, itemIndex) =>
                        itemIndex === index ? { ...item, time: next } : item
                      )
                      chapters.sort((left, right) => left.time - right.time)
                      onChange({ ...insights, chapters })
                    }}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') event.currentTarget.blur()
                    }}
                  />
                  <Input
                    size="sm"
                    maxLength={80}
                    aria-label={`Название главы ${index + 1}`}
                    value={chapter.title}
                    onChange={(event) => {
                      const chapters = insights.chapters.map((item, itemIndex) =>
                        itemIndex === index ? { ...item, title: event.target.value } : item
                      )
                      onChange({ ...insights, chapters })
                    }}
                  />
                  <Button variant="ghost" size="xs" onClick={() => onSeek(chapter.time)}>
                    К главе
                  </Button>
                </li>
              ))}
            </ul>
          </div>

          {insights.clips.length > 0 ? (
            <div className={styles.section}>
              <span className={styles.sectionTitle}>Моменты для клипов</span>
              <div className={styles.clips}>
                {insights.clips.map((clip, index) => (
                  <div key={`${clip.start}-${index}`} className={styles.clip}>
                    <div className={styles.clipBody}>
                      <div className={styles.clipTop}>
                        <span className={styles.clipTitle}>{clip.title}</span>
                        <span className={styles.stamp}>
                          {formatStamp(clip.start)}–{formatStamp(clip.end)}
                        </span>
                      </div>
                      {clip.reason ? <p className={styles.clipReason}>{clip.reason}</p> : null}
                    </div>
                    <div className={styles.clipActions}>
                      <Button variant="ghost" size="xs" onClick={() => onSeek(clip.start)}>
                        Смотреть
                      </Button>
                      <Button
                        variant="secondary"
                        size="xs"
                        isDisabled={disabled}
                        onClick={() => onExportClip(clip, index)}
                      >
                        Выгрузить клип
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  )
}
