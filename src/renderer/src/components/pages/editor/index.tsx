import { Button, Drawer } from '@timmi0-o/frontend-core/ui-kit'
import { useNavigate } from '@tanstack/react-router'
import { Layers } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import captionFont from '../../../../../../pipeline/fonts/Montserrat-ExtraBold.ttf'
import { useAppShell } from '@/components/providers/app-shell'
import { applyPresetSettings } from '@/utils/editor-settings'
import { fileLabel } from '@/utils/file-label'
import { BUILTIN_PRESETS } from '@/utils/presets'
import { CoverTab } from './components/editor-inspector/cover-tab'
import { EditorInspector } from './components/editor-inspector'
import { EditorTopbar } from './components/editor-topbar'
import { ExportMenu } from './components/export-menu'
import { ExportProgress } from './components/export-progress'
import { InsightsPanel } from './components/insights-panel'
import { PresetsMenu } from './components/presets-menu'
import { QueuePanel } from './components/queue-panel'
import { TranscriptEditor } from './components/transcript-editor'
import { VideoStage } from './components/video-stage'
import { PREVIEW_SECONDS, videoMeta } from './editor.utils'
import { useEditorExport } from './hooks/use-editor-export'
import { useEditorPanes } from './hooks/use-editor-panes'
import { useEditorSession } from './hooks/use-editor-session'
import styles from './editor.module.css'

interface IEditorScreenProps {
  inputPath: string
  outputPath: string
}

export function EditorScreen({ inputPath, outputPath: outputPathProp }: IEditorScreenProps) {
  const navigate = useNavigate()
  const { dropping, queue, setQueue, openEditor, addVideosToQueue } = useAppShell()
  const [isQueueOpen, setIsQueueOpen] = useState(false)
  const resetRunRef = useRef<() => void>(() => {})
  const panes = useEditorPanes()
  const session = useEditorSession({ inputPath, outputPathProp, resetRunRef })
  const exp = useEditorExport({
    inputPath,
    outputPath: session.outputPath,
    settings: session.settings,
    transcriptWords: session.transcriptWords,
    queue,
    setQueue,
    setIsQueueOpen
  })
  resetRunRef.current = exp.resetRun

  useEffect(() => {
    const face = new FontFace('Montserrat', `url(${captionFont})`, { weight: '800' })
    void face.load().then((loaded) => document.fonts.add(loaded))
  }, [])

  const closeVideo = () => {
    session.videoRef.current?.pause()
    session.setProjectPath(null)
    exp.idleRun()
    void navigate({ to: '/' })
  }

  const queuePending = queue.filter((item) => item.status === 'pending' || item.status === 'error').length

  const inspectorInsights = useMemo(
    () => (
      <InsightsPanel
        insights={session.insights}
        loading={session.loadingInsights}
        error={session.insightsError}
        disabled={exp.running}
        onGenerate={() => void session.runInsights()}
        onSeek={session.seekVideo}
        onChange={session.setInsights}
        onExportClip={exp.exportClip}
      />
    ),
    [session.insights, session.loadingInsights, session.insightsError, session.seekVideo, exp.running]
  )

  const inspectorCover = useMemo(
    () => (
      <CoverTab
        preset={session.coverPreset}
        title={session.coverTitle}
        imagePath={session.coverPath}
        loading={session.coverLoading}
        error={session.coverError}
        disabled={exp.running}
        onPreset={session.setCoverPreset}
        onTitle={session.setCoverTitle}
        onGenerate={() => void session.runCover()}
        onReveal={(filePath) => void window.cut?.reveal(filePath)}
      />
    ),
    [session.coverPreset, session.coverTitle, session.coverPath, session.coverLoading, session.coverError, exp.running]
  )

  return (
    <main
      ref={panes.editorRef}
      className={styles.editor}
      data-dragging={panes.dragSide !== null}
      style={{ gridTemplateColumns: `${panes.widths.left}px minmax(0, 1fr) ${panes.widths.right}px` }}
    >
      {dropping ? <div className={styles.dropCover}>Отпустите видео, чтобы открыть</div> : null}
      <div className={styles.topbar}>
        <EditorTopbar
          title={fileLabel(inputPath)}
          meta={videoMeta(session.videoInfo)}
          backDisabled={exp.running}
          onBack={closeVideo}
          actions={
            <>
              <ExportProgress
                phase={exp.phase}
                stages={exp.stages}
                progress={exp.progress}
                startedAt={exp.startedAt}
                error={exp.error}
                inputPath={inputPath}
                resultPath={exp.resultPath}
                queue={queue}
                onCancel={exp.cancelRun}
                onReveal={(filePath) => void window.cut?.reveal(filePath)}
              />
              <PresetsMenu
                builtinPresets={BUILTIN_PRESETS}
                customPresets={session.customPresets}
                disabled={exp.running}
                onApply={(preset) => session.setSettings((current) => applyPresetSettings(current, preset))}
                onSave={session.savePreset}
                onDelete={session.deletePreset}
              />
              <Button variant="ghost" size="sm" onClick={() => setIsQueueOpen(true)}>
                <Layers size={15} strokeWidth={2} aria-hidden="true" />
                Очередь
                {queuePending > 0 ? <span className={styles.count}>{queuePending}</span> : null}
              </Button>
              <span className={styles.divider} aria-hidden="true" />
              <ExportMenu
                outputPath={session.outputPath}
                resultPath={exp.phase === 'done' ? exp.resultPath : null}
                disabled={exp.running}
                onExport={() => void exp.start(null)}
                onPreview={() => void exp.start(PREVIEW_SECONDS)}
                onExportBoth={exp.exportBothFormats}
                onChooseOutput={() => void session.chooseOutput()}
                onReveal={(filePath) => void window.cut.reveal(filePath)}
              />
            </>
          }
        />
      </div>

      <div
        className={styles.paneHandle}
        data-side="left"
        data-active={panes.dragSide === 'left'}
        style={{ left: panes.widths.left }}
        role="separator"
        aria-orientation="vertical"
        aria-label="Ширина текста"
        onPointerDown={(event) => panes.startPaneDrag('left', event)}
        onPointerMove={panes.movePaneDrag}
        onPointerUp={panes.endPaneDrag}
        onPointerCancel={panes.endPaneDrag}
      />
      <TranscriptEditor
        words={session.transcriptWords}
        loading={session.transcribing}
        error={session.transcriptError}
        currentTime={session.currentTime}
        followPlayback={session.playing}
        disabled={exp.running}
        onTranscribe={() => void session.runTranscribe()}
        onChange={session.rememberWords}
        onSeek={session.seekVideo}
        hookRange={session.hookRange}
        hookPinned={session.settings.hookStart !== null && session.settings.hookEnd !== null}
        canUndo={session.canUndo}
        onPinHook={(start, end) => session.updateSettings({ hook: true, hookStart: start, hookEnd: end })}
        onClearHook={() => session.updateSettings({ hookStart: null, hookEnd: null })}
        onUndo={session.undoWords}
      />

      <VideoStage
        inputPath={inputPath}
        settings={session.settings}
        videoRef={session.videoRef}
        currentTime={session.currentTime}
        analysis={session.silenceAnalysis}
        analyzing={session.analyzingSilence}
        chapters={session.insights?.chapters ?? []}
        words={session.transcriptWords}
        onTimeChange={session.handleTimeChange}
        onPlayingChange={session.setPlaying}
        onSeek={session.seekVideo}
      />

      <div
        className={styles.paneHandle}
        data-side="right"
        data-active={panes.dragSide === 'right'}
        style={{ right: panes.widths.right }}
        role="separator"
        aria-orientation="vertical"
        aria-label="Ширина настроек"
        onPointerDown={(event) => panes.startPaneDrag('right', event)}
        onPointerMove={panes.movePaneDrag}
        onPointerUp={panes.endPaneDrag}
        onPointerCancel={panes.endPaneDrag}
      />
      <EditorInspector
        settings={session.settings}
        locked={exp.running}
        onChange={session.updateSettings}
        onEnhancementsChange={session.updateEnhancements}
        onChooseMusic={session.chooseMusic}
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
            running={exp.running}
            onAddFiles={() => {
              void addVideosToQueue().then(() => setIsQueueOpen(true))
            }}
            onSelect={(item) => {
              void openEditor(item.inputPath, item.outputPath)
              setIsQueueOpen(false)
            }}
            onRemove={(id) => setQueue((current) => current.filter((item) => item.id !== id))}
            onReveal={(filePath) => void window.cut?.reveal(filePath)}
            onRunQueue={() => void exp.runQueue()}
          />
        </Drawer.Body>
      </Drawer>
    </main>
  )
}
