import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react'
import type { IClipSuggestion, ICutAspect, ICutRequest, ICutStage, ITranscriptWord } from '../../../../../../shared/i-cut'
import type { IQueueItem } from '@/types/i-queue'
import { fileLabel } from '@/utils/file-label'
import { toCutRequestSettings, type IEditorSettings } from '@/utils/editor-settings'
import { withSuffix } from '@/utils/output-path'
import { emptyProgress, errorMessage, runStages, type IPhase } from '../editor.utils'

interface IUseEditorExportParams {
  inputPath: string
  outputPath: string
  settings: IEditorSettings
  transcriptWords: ITranscriptWord[] | null
  queue: IQueueItem[]
  setQueue: Dispatch<SetStateAction<IQueueItem[]>>
  setIsQueueOpen: Dispatch<SetStateAction<boolean>>
}

export function useEditorExport({
  inputPath,
  outputPath,
  settings,
  transcriptWords,
  queue,
  setQueue,
  setIsQueueOpen
}: IUseEditorExportParams) {
  const [phase, setPhase] = useState<IPhase>('idle')
  const [progress, setProgress] = useState(emptyProgress)
  const [stages, setStages] = useState<ICutStage[]>([])
  const [startedAt, setStartedAt] = useState(0)
  const [resultPath, setResultPath] = useState<string | null>(null)
  const [error, setError] = useState('')
  const cancelQueueRef = useRef(false)

  useEffect(() => {
    if (!window.cut) return
    window.cut.onProgress(setProgress)
  }, [])

  const resetRun = () => {
    setPhase('idle')
    setProgress(emptyProgress)
    setError('')
  }

  const buildRequest = (source: string, target: string, extra: Partial<ICutRequest> = {}): ICutRequest => ({
    inputPath: source,
    outputPath: target,
    ...toCutRequestSettings(settings),
    previewSeconds: null,
    ...extra
  })

  const start = async (previewSeconds: number | null, clip?: { start: number; end: number; suffix: string }) => {
    if (!window.cut || !inputPath || !outputPath) return
    const target = clip
      ? withSuffix(outputPath, clip.suffix, '.mp4')
      : previewSeconds
        ? withSuffix(outputPath, '-проба', '.mp4')
        : outputPath
    setPhase('running')
    setError('')
    setResultPath(target)
    setProgress({ ...emptyProgress, message: 'Запускаю' })
    setStages(runStages(settings, Boolean(transcriptWords?.length)))
    setStartedAt(Date.now())
    try {
      await window.cut.start(
        buildRequest(inputPath, target, {
          previewSeconds: clip ? null : previewSeconds,
          clipStart: clip ? clip.start : null,
          clipEnd: clip ? clip.end : null,
          transcriptWords
        })
      )
      setPhase('done')
    } catch (caught) {
      setPhase('error')
      setError(errorMessage(caught))
    }
  }

  const exportBothFormats = () => {
    if (!inputPath || !outputPath) return
    const aspects: { aspect: ICutAspect; suffix: string }[] = [
      { aspect: 'original', suffix: '-16x9' },
      { aspect: '9:16', suffix: '-9x16' }
    ]
    const added: IQueueItem[] = aspects.map(({ aspect, suffix }) => ({
      id: `${inputPath}-${aspect}-${Date.now()}`,
      inputPath,
      outputPath: withSuffix(outputPath, suffix, '.mp4'),
      status: 'pending',
      aspect,
      captionPosition: aspect === '9:16' ? settings.captionPositionVertical : settings.captionPosition
    }))
    setQueue((current) => [...current, ...added])
    setIsQueueOpen(true)
  }

  const exportClip = (clip: IClipSuggestion, index: number) => {
    void start(null, { start: clip.start, end: clip.end, suffix: `-клип-${index + 1}` })
  }

  const runQueue = async () => {
    if (!window.cut) return
    const items = queue.filter((item) => item.status === 'pending' || item.status === 'error')
    if (items.length === 0) return
    cancelQueueRef.current = false
    setIsQueueOpen(false)
    setPhase('running')
    setError('')
    for (const item of items) {
      if (cancelQueueRef.current) break
      setQueue((current) =>
        current.map((entry) => (entry.id === item.id ? { ...entry, status: 'running', error: undefined } : entry))
      )
      setResultPath(item.outputPath)
      setProgress({ ...emptyProgress, message: `Очередь: ${fileLabel(item.inputPath)}` })
      setStages(runStages(settings, false))
      setStartedAt(Date.now())
      try {
        await window.cut.start(
          buildRequest(item.inputPath, item.outputPath, {
            ...(item.aspect ? { aspect: item.aspect } : {}),
            ...(typeof item.captionPosition === 'number' ? { captionPosition: item.captionPosition } : {}),
            transcriptWords: item.inputPath === inputPath ? transcriptWords : null
          })
        )
        setQueue((current) => current.map((entry) => (entry.id === item.id ? { ...entry, status: 'done' } : entry)))
      } catch (caught) {
        const message = errorMessage(caught)
        setQueue((current) =>
          current.map((entry) => (entry.id === item.id ? { ...entry, status: 'error', error: message } : entry))
        )
        if (message === 'Остановлено' || cancelQueueRef.current) {
          setPhase('error')
          setError(message)
          return
        }
      }
    }
    setPhase('done')
  }

  const cancelRun = () => {
    cancelQueueRef.current = true
    void window.cut?.cancel()
  }

  const idleRun = () => {
    setPhase('idle')
  }

  return {
    phase,
    progress,
    stages,
    startedAt,
    resultPath,
    error,
    running: phase === 'running',
    resetRun,
    idleRun,
    start,
    exportBothFormats,
    exportClip,
    runQueue,
    cancelRun
  }
}
