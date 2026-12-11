import { Button } from '@timmi0-o/frontend-core/ui-kit'
import { FileText, RotateCcw, Scissors, Sparkles, Undo2 } from 'lucide-react'
import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { ITranscriptWord } from '../../../../../../../shared/i-cut'
import styles from './transcript-editor.module.css'
import { phraseAround } from '@/utils/preview-edit'

interface ITranscriptEditorProps {
  words: ITranscriptWord[] | null
  loading: boolean
  error: string
  currentTime: number
  followPlayback: boolean
  disabled: boolean
  onTranscribe: () => void
  onChange: (words: ITranscriptWord[]) => void
  onSeek: (seconds: number) => void
  hookRange: [number, number] | null
  hookPinned: boolean
  canUndo: boolean
  onPinHook: (start: number, end: number) => void
  onClearHook: () => void
  onUndo: () => void
}

const skeletonWidths = [92, 76, 88, 64, 82, 70, 90, 58]
const INDICATOR_EASE =
  'left 0.22s cubic-bezier(0.22, 1, 0.36, 1), top 0.22s cubic-bezier(0.22, 1, 0.36, 1), width 0.22s cubic-bezier(0.22, 1, 0.36, 1), height 0.22s cubic-bezier(0.22, 1, 0.36, 1)'

function playingWordIndex(words: ITranscriptWord[], time: number): number {
  let index = -1
  for (let cursor = 0; cursor < words.length; cursor += 1) {
    if (words[cursor].start <= time) index = cursor
    else break
  }
  if (index < 0) return -1
  const word = words[index]
  const next = words[index + 1]
  const holdEnd = next ? next.start : word.end + 0.5
  return time <= holdEnd ? index : -1
}

export function TranscriptEditor({
  words,
  loading,
  error,
  currentTime,
  followPlayback,
  disabled,
  onTranscribe,
  onChange,
  onSeek,
  hookRange,
  hookPinned,
  canUndo,
  onPinHook,
  onClearHook,
  onUndo
}: ITranscriptEditorProps) {
  const [cutMode, setCutMode] = useState(false)
  const [editingId, setEditingId] = useState<number | null>(null)
  const [draft, setDraft] = useState('')
  const [anchorIndex, setAnchorIndex] = useState<number | null>(null)
  const wordsRef = useRef<HTMLDivElement>(null)
  const playheadRef = useRef<HTMLSpanElement>(null)
  const playheadIndex = useRef(-1)
  const playingIndexRef = useRef(-1)

  const deletedCount = words ? words.filter((word) => word.deleted).length : 0
  const fillerCount = words ? words.filter((word) => word.filler && !word.deleted).length : 0
  const playingIndex = words ? playingWordIndex(words, currentTime) : -1
  playingIndexRef.current = playingIndex

  const placePlayhead = (animate: boolean) => {
    const container = wordsRef.current
    const playhead = playheadRef.current
    if (!container || !playhead) return
    const index = playingIndexRef.current
    if (index < 0) {
      playhead.style.opacity = '0'
      return
    }
    const node = container.querySelector<HTMLElement>(`[data-index="${index}"]`)
    if (!node) return
    const previous = playheadIndex.current
    const jumped = previous >= 0 && Math.abs(index - previous) > 3
    playheadIndex.current = index
    playhead.style.transition = animate && previous >= 0 && !jumped ? INDICATOR_EASE : 'none'
    playhead.style.opacity = '1'
    playhead.style.left = `${node.offsetLeft}px`
    playhead.style.top = `${node.offsetTop}px`
    playhead.style.width = `${node.offsetWidth}px`
    playhead.style.height = `${node.offsetHeight}px`
    if (!animate || previous < 0 || jumped) void playhead.offsetWidth
  }

  useLayoutEffect(() => {
    placePlayhead(true)
  }, [playingIndex, words])

  useEffect(() => {
    const container = wordsRef.current
    if (!container) return
    const observer = new ResizeObserver(() => placePlayhead(false))
    observer.observe(container)
    return () => observer.disconnect()
  }, [words])

  useEffect(() => {
    if (!followPlayback || playingIndex < 0) return
    const container = wordsRef.current
    const node = container?.querySelector<HTMLElement>(`[data-index="${playingIndex}"]`)
    if (!container || !node) return
    const top = node.offsetTop
    if (top < container.scrollTop + 24 || top > container.scrollTop + container.clientHeight - 48) {
      container.scrollTo({ top: top - container.clientHeight / 3, behavior: 'smooth' })
    }
  }, [followPlayback, playingIndex])

  const toggleRange = (from: number, to: number, deleted: boolean) => {
    if (!words) return
    const start = Math.min(from, to)
    const end = Math.max(from, to)
    onChange(words.map((word, index) => (index >= start && index <= end ? { ...word, deleted } : word)))
  }

  const commitEdit = (id: number) => {
    if (!words) return
    const trimmed = draft.trim()
    if (trimmed) {
      onChange(words.map((word) => (word.id === id ? { ...word, text: trimmed } : word)))
    }
    setEditingId(null)
  }

  return (
    <aside className={styles.panel}>
      <div className={styles.header}>
        <h2 className={styles.title}>Текст</h2>
        {words ? (
          <Button variant="ghost" size="xs" isDisabled={disabled} isPending={loading} onClick={onTranscribe}>
            Распознать заново
          </Button>
        ) : null}
      </div>

      {error ? <p className={styles.error}>{error}</p> : null}

      {loading && !words ? (
        <div className={styles.skeleton} aria-label="Распознаю речь">
          <span className={styles.skeletonCaption}>Распознаю речь…</span>
          {skeletonWidths.map((width, index) => (
            <span key={index} className={styles.skeletonLine} style={{ width: `${width}%` }} />
          ))}
        </div>
      ) : null}

      {!loading && !words ? (
        <div className={styles.empty}>
          <span className={styles.emptyIcon} aria-hidden="true">
            <FileText size={20} strokeWidth={1.75} />
          </span>
          <h3 className={styles.emptyTitle}>Монтаж по тексту</h3>
          <p className={styles.emptyHint}>
            Распознай речь, чтобы исправить опечатки в субтитрах и вырезать неудачные дубли прямо из текста.
          </p>
          <Button variant="primary" size="sm" isDisabled={disabled} onClick={onTranscribe}>
            Распознать речь
          </Button>
        </div>
      ) : null}

      {words && words.length > 0 ? (
        <>
          <div className={styles.toolbar}>
            <Button
              variant={cutMode ? 'danger' : 'secondary'}
              size="xs"
              isDisabled={disabled}
              onClick={() => setCutMode((value) => !value)}
            >
              <Scissors size={13} strokeWidth={2} aria-hidden="true" />
              {cutMode ? 'Вырезка вкл' : 'Вырезать'}
            </Button>
            {fillerCount > 0 ? (
              <Button
                variant="secondary"
                size="xs"
                isDisabled={disabled}
                onClick={() => onChange(words.map((word) => (word.filler ? { ...word, deleted: true } : word)))}
              >
                <Sparkles size={13} strokeWidth={2} aria-hidden="true" />
                Паразиты · {fillerCount}
              </Button>
            ) : null}
            {deletedCount > 0 ? (
              <Button
                variant="ghost"
                size="xs"
                isDisabled={disabled}
                onClick={() => onChange(words.map((word) => ({ ...word, deleted: false })))}
              >
                <RotateCcw size={13} strokeWidth={2} aria-hidden="true" />
                Вернуть · {deletedCount}
              </Button>
            ) : null}
            <Button
              variant="secondary"
              size="xs"
              isDisabled={disabled}
              onClick={() => {
                const index = anchorIndex ?? (playingIndex >= 0 ? playingIndex : 0)
                const phrase = phraseAround(words, index)
                if (phrase) onPinHook(phrase[0], phrase[1])
              }}
            >
              Фраза в начало
            </Button>
            {hookPinned ? (
              <Button variant="ghost" size="xs" isDisabled={disabled} onClick={onClearHook}>
                Автовыбор
              </Button>
            ) : null}
            <Button variant="ghost" size="xs" isDisabled={disabled || !canUndo} onClick={onUndo}>
              <Undo2 size={13} strokeWidth={2} aria-hidden="true" />
              Отменить
            </Button>
          </div>

          <div ref={wordsRef} className={styles.words}>
            <span ref={playheadRef} className={styles.playhead} />
            {words.map((word, index) => {
              if (editingId === word.id) {
                return (
                  <Fragment key={word.id}>
                    <input
                      className={styles.editInput}
                      value={draft}
                      autoFocus
                      onChange={(event) => setDraft(event.target.value)}
                      onBlur={() => commitEdit(word.id)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') commitEdit(word.id)
                        if (event.key === 'Escape') setEditingId(null)
                      }}
                    />{' '}
                  </Fragment>
                )
              }
              return (
                <Fragment key={word.id}>
                <button
                  type="button"
                  className={styles.word}
                  data-index={index}
                  data-deleted={Boolean(word.deleted)}
                  data-filler={Boolean(word.filler)}
                  data-playing={index === playingIndex}
                  data-hook={Boolean(hookRange && !word.deleted && word.end > hookRange[0] && word.start < hookRange[1])}
                  data-cut-mode={cutMode}
                  disabled={disabled}
                  onClick={(event) => {
                    const shouldCut = cutMode || event.altKey || event.shiftKey
                    if (shouldCut) {
                      const nextDeleted = !word.deleted
                      if (event.shiftKey && anchorIndex !== null) {
                        toggleRange(anchorIndex, index, nextDeleted)
                      } else {
                        onChange(words.map((item) => (item.id === word.id ? { ...item, deleted: nextDeleted } : item)))
                      }
                      setAnchorIndex(index)
                      return
                    }
                    setAnchorIndex(index)
                    onSeek(word.start)
                  }}
                  onDoubleClick={() => {
                    if (disabled) return
                    setEditingId(word.id)
                    setDraft(word.text)
                  }}
                >
                  {word.text}
                </button>{' '}
                </Fragment>
              )
            })}
          </div>

          <p className={styles.footer}>Клик — перейти · Двойной клик — исправить · Shift+клик — вырезать отрезок</p>
        </>
      ) : null}
    </aside>
  )
}
