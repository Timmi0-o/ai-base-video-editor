import { Button, Drawer } from '@timmi0-o/frontend-core/ui-kit'
import { useNavigate } from '@tanstack/react-router'
import { Layers } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import captionFont from '../../../../../pipeline/fonts/Montserrat-ExtraBold.ttf'
import type {
  IClipSuggestion,
  ICutEnhancements,
  ICutProgress,
  ICutRequest,
  ICutAspect,
  ICutStage,
  ISilenceAnalysis,
  ITranscriptWord,
  IVideoInfo,
  IVideoInsights
} from '../../../../shared/i-cut'
import { CoverTab } from '@/components/editor-inspector/cover-tab'
import { EditorInspector } from '@/components/editor-inspector'
import { EditorTopbar } from '@/components/editor-topbar'
import { ExportMenu } from '@/components/export-menu'
import { ExportProgress } from '@/components/export-progress'
import { InsightsPanel } from '@/components/insights-panel'
import { useAppShell } from '@/context/app-shell'
import { PresetsMenu } from '@/components/presets-menu'
import { QueuePanel, type IQueueItem } from '@/components/queue-panel'
import { TranscriptEditor } from '@/components/transcript-editor'
import { VideoStage } from '@/components/video-stage'
import {
  DEFAULT_EDITOR_SETTINGS,
  applyPresetSettings,
  toCutRequestSettings,
  toPresetSettings,
  type IEditorSettings,
  type IEditorSettingsPatch
} from '@/utils/editor-settings'
import { fileLabel } from '@/utils/file-label'
import { readSavedProject, type ISavedProject } from '@/utils/project-store'
import { hookWindow } from '@/utils/preview-edit'
import { formatDuration } from '@/utils/format-time'
import { withSuffix } from '@/utils/output-path'
import { BUILTIN_PRESETS, loadCustomPresets, saveCustomPresets, type ICutPreset } from '@/utils/presets'
import { useSilenceAnalysis } from '@/services/video/use-silence-analysis'
import { useVideoInfo } from '@/services/video/use-video-info'
import styles from './editor-screen.module.css'

const PREVIEW_SECONDS = 60

type IPhase = 'idle' | 'running' | 'done' | 'error'

const emptyProgress: ICutProgress = { message: '', stage: null, fraction: null }

function runStages(settings: IEditorSettings, hasTranscript: boolean): ICutStage[] {
  const { enhancements } = settings
  const stages: ICutStage[] = ['prepare']
  if (settings.cutSilence) stages.push('silence')
  if ((settings.captions || enhancements.cutFillers || settings.hook) && !hasTranscript) stages.push('speech')
  if (settings.captions && enhancements.keywords) stages.push('keywords')
  if (enhancements.autoColor || enhancements.look !== 'none') stages.push('color')
  stages.push('montage', 'final')
  return stages
}

function errorMessage(caught: unknown): string {
  if (!(caught instanceof Error)) return 'Не удалось собрать ролик'
  return caught.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
}

function videoMeta(info: IVideoInfo | null): string {
  if (!info?.exists) return ''
  const parts: string[] = []
  if (info.duration) parts.push(formatDuration(info.duration))
  if (info.width && info.height) parts.push(`${info.width}×${info.height}`)
  return parts.join(' · ')
}

const PANE_KEY = 'cutter:panes:v1'
const PANE_MIN_LEFT = 220
const PANE_MIN_RIGHT = 288
const PANE_MAX_RATIO = 0.35
const PANE_DEFAULT = { left: 300, right: 352 }

function readPanes(): { left: number; right: number } {
  const raw = localStorage.getItem(PANE_KEY)
  if (!raw) return PANE_DEFAULT
  const [leftText, rightText] = raw.split(',')
  const left = Number(leftText)
  const right = Number(rightText)
  return {
    left: Number.isFinite(left) ? left : PANE_DEFAULT.left,
    right: Number.isFinite(right) ? right : PANE_DEFAULT.right
  }
}

function clampPane(px: number, total: number, side: 'left' | 'right'): number {
  const max = Math.floor(total * PANE_MAX_RATIO)
  const paneMin = side === 'right' ? PANE_MIN_RIGHT : PANE_MIN_LEFT
  const min = Math.min(paneMin, max)
  return Math.min(max, Math.max(min, Math.round(px)))
}

interface IEditorScreenProps {
  inputPath: string
  outputPath: string
}

export function EditorScreen({ inputPath: inputPathProp, outputPath: outputPathProp }: IEditorScreenProps) {
  const navigate = useNavigate()
  const { dropping, queue, setQueue, openEditor, addVideosToQueue } = useAppShell()
  const [outputOverride, setOutputOverride] = useState<string | null>(null)
  const inputPath = inputPathProp
  const outputPath = outputOverride ?? outputPathProp
  const [settings, setSettings] = useState<IEditorSettings>(DEFAULT_EDITOR_SETTINGS)
  const [phase, setPhase] = useState<IPhase>('idle')
  const [progress, setProgress] = useState(emptyProgress)
  const [stages, setStages] = useState<ICutStage[]>([])
  const [startedAt, setStartedAt] = useState(0)
  const [resultPath, setResultPath] = useState<string | null>(null)
  const [error, setError] = useState('')

  const videoRef = useRef<HTMLVideoElement>(null)
  const currentTimeRef = useRef(0)
  const [currentTime, setCurrentTime] = useState(0)
  const playingRef = useRef(false)
  const [playing, setPlaying] = useState(false)
  const { data: videoInfo = null } = useVideoInfo(inputPath)
  const { data: silenceAnalysis = null, isLoading: analyzingSilence } = useSilenceAnalysis(inputPath)
  const [transcriptWords, setTranscriptWords] = useState<ITranscriptWord[] | null>(null)
  const [transcribing, setTranscribing] = useState(false)
  const [transcriptError, setTranscriptError] = useState('')
  const [insights, setInsights] = useState<IVideoInsights | null>(null)
  const [loadingInsights, setLoadingInsights] = useState(false)
  const [insightsError, setInsightsError] = useState('')
  const [customPresets, setCustomPresets] = useState<ICutPreset[]>(() => loadCustomPresets())
  const [isQueueOpen, setIsQueueOpen] = useState(false)
  const [projectPath, setProjectPath] = useState<string | null>(null)
  const [canUndo, setCanUndo] = useState(false)
  const [coverPreset, setCoverPreset] = useState('clean')
  const [coverTitle, setCoverTitle] = useState('')
  const [coverPath, setCoverPath] = useState<string | null>(null)
  const [coverLoading, setCoverLoading] = useState(false)
  const [coverError, setCoverError] = useState('')
  const [panes, setPanes] = useState(readPanes)
  const [dragSide, setDragSide] = useState<'left' | 'right' | null>(null)
  const editorRef = useRef<HTMLElement>(null)
  const dragRef = useRef<{ side: 'left' | 'right'; startX: number; startWidth: number } | null>(null)
  const cancelQueueRef = useRef(false)
  const undoStack = useRef<ITranscriptWord[][]>([])
  const transcriptRef = useRef<ITranscriptWord[] | null>(null)
  transcriptRef.current = transcriptWords

  useEffect(() => {
    if (!window.cut) return
    window.cut.onProgress(setProgress)
  }, [])

  useEffect(() => {
    playingRef.current = playing
  }, [playing])

  const handleTimeChange = useCallback((seconds: number) => {
    currentTimeRef.current = seconds
    const minDelta = playingRef.current ? 0.15 : 0.03
    setCurrentTime((prev) => (Math.abs(prev - seconds) < minDelta ? prev : seconds))
  }, [])

  useEffect(() => {
    const fit = () => {
      const total = editorRef.current?.clientWidth ?? window.innerWidth
      setPanes((current) => {
        const left = clampPane(current.left, total, 'left')
        const right = clampPane(current.right, total, 'right')
        if (left === current.left && right === current.right) return current
        return { left, right }
      })
    }
    fit()
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [])

  useEffect(() => {
    localStorage.setItem(PANE_KEY, `${panes.left},${panes.right}`)
  }, [panes])

  const startPaneDrag = (side: 'left' | 'right', event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return
    dragRef.current = {
      side,
      startX: event.clientX,
      startWidth: side === 'left' ? panes.left : panes.right
    }
    setDragSide(side)
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  const movePaneDrag = (event: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current
    if (!drag) return
    const total = editorRef.current?.clientWidth ?? window.innerWidth
    const delta = event.clientX - drag.startX
    const next = drag.side === 'left' ? drag.startWidth + delta : drag.startWidth - delta
    const width = clampPane(next, total, drag.side)
    setPanes((current) => (drag.side === 'left' ? { ...current, left: width } : { ...current, right: width }))
  }

  const endPaneDrag = () => {
    dragRef.current = null
    setDragSide(null)
  }

  useEffect(() => {
    const face = new FontFace('Montserrat', `url(${captionFont})`, { weight: '800' })
    void face.load().then((loaded) => document.fonts.add(loaded))
  }, [])

  const seekVideo = useCallback((seconds: number) => {
    const video = videoRef.current
    if (!video) return
    video.currentTime = seconds
    currentTimeRef.current = seconds
    setCurrentTime(seconds)
  }, [])

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      setProjectPath(null)
      setOutputOverride(null)
      setCurrentTime(0)
      setTranscriptError('')
      setInsightsError('')
      setCoverPath(null)
      setCoverError('')
      setCoverLoading(false)
      setPhase('idle')
      setProgress(emptyProgress)
      setError('')
      const saved = window.cut?.loadProject ? await window.cut.loadProject(inputPath) : null
      if (cancelled) return
      const restored = readSavedProject(saved)
      if (restored) {
        setSettings(restored.settings)
        undoStack.current = []
        setCanUndo(false)
        setTranscriptWords(restored.transcriptWords)
        setInsights(restored.insights)
      } else {
        undoStack.current = []
        setCanUndo(false)
        setTranscriptWords(null)
        setInsights(null)
      }
      setProjectPath(inputPath)
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [inputPath, outputPathProp])

  useEffect(() => {
    if (!projectPath || projectPath !== inputPath || !outputPath || !window.cut?.saveProject) return
    const payload: ISavedProject = { version: 1, settings, transcriptWords, insights, outputPath }
    const handle = window.setTimeout(() => {
      void window.cut.saveProject(projectPath, payload)
    }, 400)
    return () => window.clearTimeout(handle)
  }, [projectPath, inputPath, outputPath, settings, transcriptWords, insights])

  const closeVideo = () => {
    videoRef.current?.pause()
    setProjectPath(null)
    setPhase('idle')
    void navigate({ to: '/' })
  }

  const rememberWords = (next: ITranscriptWord[] | null) => {
    const previous = transcriptRef.current
    if (previous) {
      undoStack.current.push(previous.map((word) => ({ ...word })))
      if (undoStack.current.length > 40) undoStack.current.shift()
      setCanUndo(true)
    }
    setTranscriptWords(next)
  }

  const undoWords = useCallback(() => {
    const previous = undoStack.current.pop()
    setCanUndo(undoStack.current.length > 0)
    if (previous) setTranscriptWords(previous)
  }, [])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'z' || event.shiftKey) return
      const target = event.target
      if (target instanceof HTMLElement) {
        if (target.isContentEditable) return
        if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) return
      }
      event.preventDefault()
      undoWords()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [undoWords])

  const hookRange = useMemo(() => {
    if (!settings.hook) return null
    return hookWindow(transcriptWords, videoInfo?.duration ?? 0, settings.hookStart, settings.hookEnd)
  }, [settings.hook, settings.hookStart, settings.hookEnd, transcriptWords, videoInfo])

  const updateSettings = useCallback((patch: IEditorSettingsPatch) => {
    setSettings((current) => ({ ...current, ...patch }))
  }, [])

  const updateEnhancements = useCallback((patch: Partial<ICutEnhancements>) => {
    setSettings((current) => {
      const { cutFillers } = patch
      if (cutFillers !== undefined && cutFillers !== current.enhancements.cutFillers && transcriptRef.current) {
        rememberWords(
          transcriptRef.current.map((word) => (word.filler ? { ...word, deleted: cutFillers } : word))
        )
      }
      return { ...current, enhancements: { ...current.enhancements, ...patch } }
    })
  }, [])

  const savePreset = (name: string) => {
    const updated = [...customPresets, { id: `custom-${Date.now()}`, name, settings: toPresetSettings(settings) }]
    setCustomPresets(updated)
    saveCustomPresets(updated)
  }

  const deletePreset = (id: string) => {
    const updated = customPresets.filter((item) => item.id !== id)
    setCustomPresets(updated)
    saveCustomPresets(updated)
  }

  const chooseOutput = async () => {
    if (!window.cut || !outputPath) return
    const nextPath = await window.cut.selectOutput(outputPath)
    if (nextPath) setOutputOverride(nextPath)
  }

  const runTranscribe = async () => {
    if (!window.cut?.transcribe || !inputPath) return
    setTranscribing(true)
    setTranscriptError('')
    try {
      const words = await window.cut.transcribe(inputPath, settings.language)
      rememberWords(
        settings.enhancements.cutFillers ? words.map((word) => (word.filler ? { ...word, deleted: true } : word)) : words
      )
    } catch (caught) {
      setTranscriptError(errorMessage(caught))
    } finally {
      setTranscribing(false)
    }
  }

  const runInsights = async () => {
    if (!window.cut?.insights || !inputPath) return
    setLoadingInsights(true)
    setInsightsError('')
    try {
      setInsights(await window.cut.insights(inputPath, settings.language))
    } catch (caught) {
      setInsightsError(errorMessage(caught))
    } finally {
      setLoadingInsights(false)
    }
  }

  const runCover = async () => {
    if (!inputPath) return
    if (!window.cut?.poster) {
      setCoverError('Генерация обложки доступна в приложении')
      return
    }
    setCoverLoading(true)
    setCoverError('')
    try {
      const result = await window.cut.poster(inputPath, coverPreset, coverTitle.trim(), currentTimeRef.current)
      setCoverPath(result.path)
    } catch (caught) {
      setCoverError(errorMessage(caught))
    } finally {
      setCoverLoading(false)
    }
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

  const running = phase === 'running'
  const queuePending = queue.filter((item) => item.status === 'pending' || item.status === 'error').length

  const chooseMusic = useCallback(() => {
    void (async () => {
      if (!window.cut) return
      const musicPath = await window.cut.selectMusic()
      if (musicPath) updateEnhancements({ musicPath })
    })()
  }, [updateEnhancements])

  const inspectorInsights = useMemo(
    () => (
      <InsightsPanel
        insights={insights}
        loading={loadingInsights}
        error={insightsError}
        disabled={running}
        onGenerate={() => void runInsights()}
        onSeek={seekVideo}
        onChange={setInsights}
        onExportClip={exportClip}
      />
    ),
    [insights, loadingInsights, insightsError, running, seekVideo]
  )

  const inspectorCover = useMemo(
    () => (
      <CoverTab
        preset={coverPreset}
        title={coverTitle}
        imagePath={coverPath}
        loading={coverLoading}
        error={coverError}
        disabled={running}
        onPreset={setCoverPreset}
        onTitle={setCoverTitle}
        onGenerate={() => void runCover()}
        onReveal={(filePath) => void window.cut?.reveal(filePath)}
      />
    ),
    [coverPreset, coverTitle, coverPath, coverLoading, coverError, running]
  )

  return (
    <main
      ref={editorRef}
      className={styles.editor}
      data-dragging={dragSide !== null}
      style={{ gridTemplateColumns: `${panes.left}px minmax(0, 1fr) ${panes.right}px` }}
    >
      {dropping ? <div className={styles.dropCover}>Отпустите видео, чтобы открыть</div> : null}
      <div className={styles.topbar}>
        <EditorTopbar
          title={fileLabel(inputPath)}
          meta={videoMeta(videoInfo)}
          backDisabled={running}
          onBack={closeVideo}
          actions={
            <>
              <ExportProgress
                phase={phase}
                stages={stages}
                progress={progress}
                startedAt={startedAt}
                error={error}
                inputPath={inputPath}
                resultPath={resultPath}
                queue={queue}
                onCancel={cancelRun}
                onReveal={(filePath) => void window.cut?.reveal(filePath)}
              />
              <PresetsMenu
                builtinPresets={BUILTIN_PRESETS}
                customPresets={customPresets}
                disabled={running}
                onApply={(preset) => setSettings((current) => applyPresetSettings(current, preset))}
                onSave={savePreset}
                onDelete={deletePreset}
              />
              <Button variant="ghost" size="sm" onClick={() => setIsQueueOpen(true)}>
                <Layers size={15} strokeWidth={2} aria-hidden="true" />
                Очередь
                {queuePending > 0 ? <span className={styles.count}>{queuePending}</span> : null}
              </Button>
              <span className={styles.divider} aria-hidden="true" />
              <ExportMenu
                outputPath={outputPath}
                resultPath={phase === 'done' ? resultPath : null}
                disabled={running}
                onExport={() => void start(null)}
                onPreview={() => void start(PREVIEW_SECONDS)}
                onExportBoth={exportBothFormats}
                onChooseOutput={() => void chooseOutput()}
                onReveal={(filePath) => void window.cut.reveal(filePath)}
              />
            </>
          }
        />
      </div>

      <div
        className={styles.paneHandle}
        data-side="left"
        data-active={dragSide === 'left'}
        style={{ left: panes.left }}
        role="separator"
        aria-orientation="vertical"
        aria-label="Ширина текста"
        onPointerDown={(event) => startPaneDrag('left', event)}
        onPointerMove={movePaneDrag}
        onPointerUp={endPaneDrag}
        onPointerCancel={endPaneDrag}
      />
      <TranscriptEditor
        words={transcriptWords}
        loading={transcribing}
        error={transcriptError}
        currentTime={currentTime}
        followPlayback={playing}
        disabled={running}
        onTranscribe={() => void runTranscribe()}
        onChange={rememberWords}
        onSeek={seekVideo}
        hookRange={hookRange}
        hookPinned={settings.hookStart !== null && settings.hookEnd !== null}
        canUndo={canUndo}
        onPinHook={(start, end) => updateSettings({ hook: true, hookStart: start, hookEnd: end })}
        onClearHook={() => updateSettings({ hookStart: null, hookEnd: null })}
        onUndo={undoWords}
      />

      <VideoStage
        inputPath={inputPath}
        settings={settings}
        videoRef={videoRef}
        currentTime={currentTime}
        analysis={silenceAnalysis}
        analyzing={analyzingSilence}
        chapters={insights?.chapters ?? []}
        words={transcriptWords}
        onTimeChange={handleTimeChange}
        onPlayingChange={setPlaying}
        onSeek={seekVideo}
      />

      <div
        className={styles.paneHandle}
        data-side="right"
        data-active={dragSide === 'right'}
        style={{ right: panes.right }}
        role="separator"
        aria-orientation="vertical"
        aria-label="Ширина настроек"
        onPointerDown={(event) => startPaneDrag('right', event)}
        onPointerMove={movePaneDrag}
        onPointerUp={endPaneDrag}
        onPointerCancel={endPaneDrag}
      />
      <EditorInspector
        settings={settings}
        locked={running}
        onChange={updateSettings}
        onEnhancementsChange={updateEnhancements}
        onChooseMusic={chooseMusic}
        insights={inspectorInsights}
        cover={inspectorCover}
      />

      <Drawer open={isQueueOpen} onOpenChange={setIsQueueOpen} title="Очередь" width={400} direction="right">
        <Drawer.Header>
          <Drawer.Title>Очередь</Drawer.Title>
          <Drawer.CloseButton />
        </Drawer.Header>
        <Drawer.Body>
          <QueuePanel
            items={queue}
            activeInputPath={inputPath}
            running={running}
            onAddFiles={() => {
              void addVideosToQueue().then(() => setIsQueueOpen(true))
            }}
            onSelect={(item) => {
              void openEditor(item.inputPath, item.outputPath)
              setIsQueueOpen(false)
            }}
            onRemove={(id) => setQueue((current) => current.filter((item) => item.id !== id))}
            onReveal={(filePath) => void window.cut?.reveal(filePath)}
            onRunQueue={() => void runQueue()}
          />
        </Drawer.Body>
      </Drawer>
    </main>
  )
}
