import { Button } from '@timmi0-o/frontend-core/ui-kit'
import { Pause, Play, SkipBack, Volume2, VolumeX } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react'
import type { ISilenceAnalysis, ITranscriptWord, IYouTubeChapter } from '../../../../shared/i-cut'
import { CaptionPreview } from '@/components/caption-preview'
import { SilenceTimeline } from '@/components/silence-timeline'
import type { IEditorSettings } from '@/utils/editor-settings'
import { formatDuration } from '@/utils/format-time'
import { mediaSrc } from '@/utils/media-src'
import { previewSegments, previewZoom, snapToKept, type IPreviewSpan } from '@/utils/preview-edit'
import styles from './video-stage.module.css'

interface IVideoStageProps {
  inputPath: string
  settings: IEditorSettings
  videoRef: RefObject<HTMLVideoElement | null>
  currentTime: number
  analysis: ISilenceAnalysis | null
  analyzing: boolean
  chapters: IYouTubeChapter[]
  words: ITranscriptWord[] | null
  overlay: ReactNode
  onTimeChange: (seconds: number) => void
  onPlayingChange: (playing: boolean) => void
  onSeek: (seconds: number) => void
}

function isTextEntry(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  if (target.isContentEditable) return true
  return target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement
}

export function VideoStage({
  inputPath,
  settings,
  videoRef,
  currentTime,
  analysis,
  analyzing,
  chapters,
  words,
  overlay,
  onTimeChange,
  onPlayingChange,
  onSeek
}: IVideoStageProps) {
  const [frame, setFrame] = useState({ width: 0, height: 0 })
  const [sourceRatio, setSourceRatio] = useState(16 / 9)
  const [duration, setDuration] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [muted, setMuted] = useState(false)
  const [previewError, setPreviewError] = useState(false)
  const [liveTime, setLiveTime] = useState<number | null>(null)
  const blurRef = useRef<HTMLVideoElement>(null)
  const vertical = settings.aspect === '9:16'
  const shownTime = liveTime ?? currentTime
  const sourceDuration = analysis && analysis.duration > 0 ? analysis.duration : duration
  const segments = useMemo(
    () =>
      previewSegments({
        duration: sourceDuration,
        analysis,
        cutSilence: settings.cutSilence,
        minSilenceSeconds: settings.minSilenceSeconds,
        words
      }),
    [sourceDuration, analysis, settings.cutSilence, settings.minSilenceSeconds, words]
  )
  const segmentsRef = useRef<IPreviewSpan[]>(segments)
  segmentsRef.current = segments
  const zoomMode = settings.enhancements.shotZoom ? 'shot' : settings.enhancements.zoomCuts ? 'cuts' : 'none'
  const zoom = previewZoom(segments, shownTime, zoomMode, settings.enhancements.shotZoomMinSeconds)

  const seekKept = useCallback(
    (seconds: number) => {
      onSeek(snapToKept(seconds, segmentsRef.current))
    },
    [onSeek]
  )

  useEffect(() => {
    const video = videoRef.current
    if (!playing || !video) {
      setLiveTime(null)
      return
    }
    let frameId = 0
    const tick = () => {
      const kept = segmentsRef.current
      const snapped = snapToKept(video.currentTime, kept)
      if (Math.abs(snapped - video.currentTime) > 0.03) {
        const last = kept[kept.length - 1]
        if (last && video.currentTime > last[1]) video.pause()
        video.currentTime = snapped
      }
      setLiveTime(video.currentTime)
      frameId = window.requestAnimationFrame(tick)
    }
    frameId = window.requestAnimationFrame(tick)
    return () => window.cancelAnimationFrame(frameId)
  }, [playing, videoRef])

  useEffect(() => {
    const video = videoRef.current
    if (!video || playing) return
    const snapped = snapToKept(video.currentTime, segments)
    if (Math.abs(snapped - video.currentTime) > 0.03) onSeek(snapped)
  }, [segments, playing, videoRef, onSeek])

  useEffect(() => {
    setPreviewError(false)
    setPlaying(false)
    setDuration(0)
  }, [inputPath])

  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    const measure = () => setFrame({ width: video.clientWidth, height: video.clientHeight })
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(video)
    return () => observer.disconnect()
  }, [videoRef, inputPath, settings.aspect])

  const togglePlay = () => {
    const video = videoRef.current
    if (!video) return
    if (video.paused) void video.play()
    else video.pause()
  }

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (isTextEntry(event.target) || event.metaKey || event.ctrlKey || event.altKey) return
      const video = videoRef.current
      if (!video) return
      if (event.code === 'Space') {
        event.preventDefault()
        if (video.paused) void video.play()
        else video.pause()
      } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault()
        const delta = event.key === 'ArrowLeft' ? -5 : 5
        seekKept(Math.max(0, Math.min(video.duration || 0, video.currentTime + delta)))
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [videoRef, seekKept])

  const blurFill = vertical && settings.frameFill === 'blur'
  const syncBlur = (video: HTMLVideoElement) => {
    const plate = blurRef.current
    if (!plate || !blurFill) return
    if (Math.abs(plate.currentTime - video.currentTime) > 0.2) plate.currentTime = video.currentTime
    if (video.paused) plate.pause()
    else void plate.play()
  }
  const ratio = vertical ? 9 / 16 : sourceRatio
  const frameStyle: CSSProperties & Record<'--ratio', number> = { '--ratio': ratio }

  return (
    <div className={styles.stage}>
      <div className={styles.viewport}>
        <div className={styles.frame} style={frameStyle} data-vertical={vertical} data-fill={blurFill ? 'blur' : 'crop'}>
          {blurFill ? (
            <video
              ref={blurRef}
              className={styles.blurPlate}
              src={mediaSrc(inputPath)}
              preload="auto"
              muted
              playsInline
              aria-hidden="true"
            />
          ) : null}
          <video
            ref={videoRef}
            className={styles.player}
            style={{
              objectPosition: vertical ? `${(settings.cropX + 1) * 50}% 50%` : undefined,
              transform: zoom > 1.004 ? `scale(${zoom})` : undefined,
              transformOrigin: vertical ? `${(settings.cropX + 1) * 50}% 50%` : '50% 50%'
            }}
            src={mediaSrc(inputPath)}
            preload="auto"
            muted={muted}
            onClick={togglePlay}
            onError={() => setPreviewError(true)}
            onPlay={(event) => {
              setPlaying(true)
              onPlayingChange(true)
              syncBlur(event.currentTarget)
            }}
            onPause={(event) => {
              setPlaying(false)
              onPlayingChange(false)
              syncBlur(event.currentTarget)
            }}
            onSeeked={(event) => syncBlur(event.currentTarget)}
            onTimeUpdate={(event) => {
              onTimeChange(event.currentTarget.currentTime)
              syncBlur(event.currentTarget)
            }}
            onLoadedMetadata={(event) => {
              const video = event.currentTarget
              setPreviewError(false)
              setDuration(video.duration)
              if (video.videoWidth > 0 && video.videoHeight > 0) setSourceRatio(video.videoWidth / video.videoHeight)
              if (video.currentTime < 0.05) video.currentTime = Math.min(0.1, video.duration / 2)
            }}
          />
          <CaptionPreview
            width={frame.width}
            height={frame.height}
            captions={settings.captions}
            scale={settings.captionScale}
            style={settings.captionStyle}
            layout={settings.captionLayout}
            animation={settings.captionAnimation}
            position={settings.captionPosition}
            accentColor={settings.captionAccentColor}
            activeTextColor={settings.captionActiveTextColor}
            textColor={settings.captionTextColor}
            keywordColor={settings.captionKeywordColor}
            showKeyword={settings.enhancements.keywords}
            introTitle={settings.introTitle}
            introSubtitle={settings.introSubtitle}
            words={words}
            time={shownTime}
          />
          {previewError ? <p className={styles.error}>Не удалось открыть превью этого файла</p> : null}
        </div>
        {overlay ? <div className={styles.overlay}>{overlay}</div> : null}
      </div>

      <div className={styles.dock}>
        <div className={styles.transport}>
          <Button variant="ghost" size="sm" isIconOnly aria-label="В начало" onClick={() => seekKept(0)}>
            <SkipBack size={16} strokeWidth={2} />
          </Button>
          <Button
            className={styles.play}
            variant="primary"
            size="sm"
            isIconOnly
            aria-label={playing ? 'Пауза' : 'Воспроизвести'}
            title="Пробел"
            onClick={togglePlay}
          >
            {playing ? <Pause size={16} strokeWidth={2.25} /> : <Play size={16} strokeWidth={2.25} />}
          </Button>
          <span className={styles.timecode}>
            <span>{formatDuration(shownTime)}</span>
            <span className={styles.timecodeTotal}>/ {formatDuration(duration)}</span>
          </span>
          <span className={styles.spacer} />
          <span className={styles.formatBadge}>
            {vertical ? (blurFill ? '9:16 · размытые края' : '9:16 · 1080×1920') : 'Исходный формат'}
          </span>
          <Button
            variant="ghost"
            size="sm"
            isIconOnly
            aria-label={muted ? 'Включить звук' : 'Выключить звук'}
            onClick={() => setMuted((value) => !value)}
          >
            {muted ? <VolumeX size={16} strokeWidth={2} /> : <Volume2 size={16} strokeWidth={2} />}
          </Button>
        </div>

        <SilenceTimeline
          analysis={analysis}
          loading={analyzing}
          duration={duration}
          cutSilence={settings.cutSilence}
          minSilenceSeconds={settings.minSilenceSeconds}
          currentTime={shownTime}
          chapters={chapters}
          onSeek={seekKept}
        />
      </div>
    </div>
  )
}
