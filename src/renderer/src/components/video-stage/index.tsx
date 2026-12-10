import { Button } from '@timmi0-o/frontend-core/ui-kit'
import {
  Bookmark,
  Compass,
  Heart,
  Home,
  MessageCircle,
  Pause,
  Play,
  Plus,
  Repeat2,
  Search,
  Send,
  SkipBack,
  User,
  Volume2,
  VolumeX
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type RefObject } from 'react'
import type { ISilenceAnalysis, ITranscriptWord, IYouTubeChapter } from '../../../../shared/i-cut'
import { CaptionPreview } from '@/components/caption-preview'
import { SilenceTimeline } from '@/components/silence-timeline'
import type { IEditorSettings } from '@/utils/editor-settings'
import { formatDuration } from '@/utils/format-time'
import { mediaSrc } from '@/utils/media-src'
import { previewSegments, previewZoom, snapToKept, hookWindow, playbackElapsed, playbackOrder, type IPreviewSpan } from '@/utils/preview-edit'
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
  onTimeChange: (seconds: number) => void
  onPlayingChange: (playing: boolean) => void
  onSeek: (seconds: number) => void
}

const MUSIC_FADE = 1.5
const VOICE_DUCK = 0.4

function speechDuck(analysis: ISilenceAnalysis | null, time: number, minSilence: number): number {
  if (!analysis) return VOICE_DUCK
  const quiet = analysis.silences.some(([start, end]) => end - start >= minSilence && time >= start && time < end)
  return quiet ? 1 : VOICE_DUCK
}

function musicFade(elapsed: number, total: number): number {
  const fadeIn = Math.min(1, elapsed / MUSIC_FADE)
  const fadeOut = total <= 0 ? 1 : Math.min(1, Math.max(0, total - elapsed) / MUSIC_FADE)
  return Math.min(fadeIn, fadeOut)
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
  onTimeChange,
  onPlayingChange,
  onSeek
}: IVideoStageProps) {
  const [frame, setFrame] = useState({ width: 0, height: 0 })
  const [sourceRatio, setSourceRatio] = useState(16 / 9)
  const [duration, setDuration] = useState(0)
  const [playing, setPlaying] = useState(false)
  const playingRef = useRef(false)
  const parentTimeSentAt = useRef(0)
  const [muted, setMuted] = useState(false)
  const [previewError, setPreviewError] = useState(false)
  const [liveTime, setLiveTime] = useState<number | null>(null)
  const blurRef = useRef<HTMLVideoElement>(null)
  const musicRef = useRef<HTMLAudioElement>(null)
  const duckRef = useRef(1)
  const musicPath = settings.enhancements.musicPath
  const musicVolume = settings.enhancements.musicVolume
  const musicMix = useRef({ path: musicPath, volume: musicVolume, muted })
  musicMix.current = { path: musicPath, volume: musicVolume, muted }
  const silenceRef = useRef({ analysis, minSilence: settings.minSilenceSeconds })
  silenceRef.current = { analysis, minSilence: settings.minSilenceSeconds }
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
  const hookSpan = settings.hook ? hookWindow(words, duration, settings.hookStart, settings.hookEnd) : null
  const hookMin = settings.hookStart !== null && settings.hookEnd !== null ? 0.8 : 1.5
  const order = useMemo(() => playbackOrder(segments, hookSpan, hookMin), [segments, hookSpan, hookMin])
  const orderRef = useRef(order)
  orderRef.current = order
  const playIndexRef = useRef(0)
  const [hookCopy, setHookCopy] = useState(false)
  const zoomMode = settings.enhancements.shotZoom ? 'shot' : settings.enhancements.zoomCuts ? 'cuts' : 'none'
  const zoom = previewZoom(segments, shownTime, zoomMode, settings.enhancements.shotZoomMinSeconds)

  const seekKept = useCallback(
    (seconds: number) => {
      const kept = segmentsRef.current
      const sequence = orderRef.current
      const hookCount = Math.max(0, sequence.length - kept.length)
      const snapped = snapToKept(seconds, kept)
      const found = sequence.findIndex(
        (span, index) => index >= hookCount && snapped >= span[0] - 0.05 && snapped <= span[1] + 0.05
      )
      playIndexRef.current = found >= 0 ? found : hookCount
      setHookCopy(false)
      onSeek(snapped)
    },
    [onSeek]
  )

  const restart = useCallback(() => {
    const start = orderRef.current[0]?.[0] ?? 0
    playIndexRef.current = 0
    setHookCopy(orderRef.current.length > segmentsRef.current.length)
    onSeek(start)
  }, [onSeek])

  useEffect(() => {
    playingRef.current = playing
  }, [playing])

  useEffect(() => {
    const video = videoRef.current
    if (!playing || !video) {
      setLiveTime(null)
      musicRef.current?.pause()
      return
    }
    let frameId = 0
    const tick = () => {
      const sequence = orderRef.current
      const kept = segmentsRef.current
      const hookCount = Math.max(0, sequence.length - kept.length)
      const index = Math.min(playIndexRef.current, Math.max(0, sequence.length - 1))
      const span = sequence[index]
      if (span) {
        const overshoot = video.currentTime - span[1]
        if (overshoot > 0.02 && overshoot < 0.35) {
          const next = index + 1
          if (next >= sequence.length) video.pause()
          else {
            playIndexRef.current = next
            video.currentTime = sequence[next][0] + 0.01
          }
        } else if (overshoot >= 0.35 || video.currentTime < span[0] - 0.08) {
          const snapped = snapToKept(video.currentTime, kept)
          const found = sequence.findIndex(
            (item, itemIndex) => itemIndex >= hookCount && snapped >= item[0] - 0.05 && snapped <= item[1] + 0.05
          )
          playIndexRef.current = found >= 0 ? found : hookCount
          if (Math.abs(snapped - video.currentTime) > 0.03) video.currentTime = snapped
        }
        setHookCopy(playIndexRef.current < hookCount)
      }
      const playbackTime = video.currentTime
      setLiveTime(playbackTime)
      if (playbackTime - parentTimeSentAt.current >= 0.2) {
        parentTimeSentAt.current = playbackTime
        onTimeChange(playbackTime)
      }
      try {
        const music = musicRef.current
        const mix = musicMix.current
        if (music && mix.path) {
          const elapsed = playbackElapsed(sequence, playIndexRef.current, video.currentTime)
          const total = sequence.reduce((sum, item) => sum + (item[1] - item[0]), 0)
          const silence = silenceRef.current
          const target = speechDuck(silence.analysis, video.currentTime, silence.minSilence)
          duckRef.current += (target - duckRef.current) * (target < duckRef.current ? 0.4 : 0.08)
          const loud = mix.volume * duckRef.current * musicFade(elapsed, total)
          music.volume = mix.muted || video.muted ? 0 : Math.min(1, Math.max(0, loud))
          if (!music.paused && music.readyState >= 2 && Number.isFinite(music.duration) && music.duration > 0) {
            const at = elapsed % music.duration
            if (Math.abs(music.currentTime - at) > 0.45) music.currentTime = at
          }
        } else if (music && !music.paused) {
          music.pause()
        }
      } catch {
        // Сбой дорожки музыки не должен останавливать кадры превью.
      }
      frameId = window.requestAnimationFrame(tick)
    }
    frameId = window.requestAnimationFrame(tick)
    return () => window.cancelAnimationFrame(frameId)
  }, [playing, videoRef, onTimeChange])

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

  const startMusic = useCallback(() => {
    const music = musicRef.current
    if (!music || !musicMix.current.path) return
    void music.play().catch(() => undefined)
  }, [])

  useEffect(() => {
    if (!playing || !musicPath) return
    startMusic()
  }, [playing, musicPath, startMusic])

  const togglePlay = () => {
    const video = videoRef.current
    if (!video) return
    if (video.paused) {
      void video.play()
      startMusic()
    } else video.pause()
  }

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (isTextEntry(event.target) || event.metaKey || event.ctrlKey || event.altKey) return
      const video = videoRef.current
      if (!video) return
      if (event.code === 'Space') {
        event.preventDefault()
        if (video.paused) {
          void video.play()
          startMusic()
        } else video.pause()
      } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault()
        const delta = event.key === 'ArrowLeft' ? -5 : 5
        seekKept(Math.max(0, Math.min(video.duration || 0, video.currentTime + delta)))
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [videoRef, seekKept, startMusic])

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
      {musicPath ? (
        <audio ref={musicRef} className={styles.music} src={mediaSrc(musicPath)} loop preload="auto" />
      ) : null}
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
            key={inputPath}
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
              const video = event.currentTarget
              const sequence = orderRef.current
              if (sequence.length > segmentsRef.current.length && video.currentTime < 0.2) {
                playIndexRef.current = 0
                setHookCopy(true)
                video.currentTime = sequence[0][0]
              }
              setPlaying(true)
              onPlayingChange(true)
              syncBlur(video)
            }}
            onPause={(event) => {
              setPlaying(false)
              onPlayingChange(false)
              syncBlur(event.currentTarget)
            }}
            onSeeked={(event) => syncBlur(event.currentTarget)}
            onTimeUpdate={(event) => {
              syncBlur(event.currentTarget)
              if (!playingRef.current) onTimeChange(event.currentTarget.currentTime)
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
            position={vertical ? settings.captionPositionVertical : settings.captionPosition}
            offsetX={settings.captionOffsetX}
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
          {vertical ? (
            <div className={styles.safeZones} aria-hidden="true">
              <div className={styles.igTop}>
                <Plus size={16} strokeWidth={2.25} />
                <span className={styles.igHead}>
                  <span data-active="true">Reels</span>
                  <span>Друзья</span>
                  <span className={styles.igFaces}>
                    <i />
                    <i />
                  </span>
                </span>
              </div>
              <div className={styles.igRail}>
                <span className={styles.igAction}>
                  <Heart size={20} strokeWidth={2} />
                  286 тыс.
                </span>
                <span className={styles.igAction}>
                  <MessageCircle size={20} strokeWidth={2} />
                  1 401
                </span>
                <span className={styles.igAction}>
                  <Repeat2 size={20} strokeWidth={2} />
                  8 246
                </span>
                <span className={styles.igAction}>
                  <Send size={20} strokeWidth={2} />
                  105 тыс.
                </span>
                <span className={styles.igAction}>
                  <Bookmark size={20} strokeWidth={2} />
                  12,6 тыс.
                </span>
                <span className={styles.igThumb} />
              </div>
              <div className={styles.igBottom}>
                <span className={styles.igAuthor}>
                  <span className={styles.igAvatar} />
                  <span>имя</span>
                  <span className={styles.igFollow}>Подписаться</span>
                </span>
                <span className={styles.igHandle}>@имя</span>
                <span className={styles.igProgress} />
                <span className={styles.igNav}>
                  <Home size={16} strokeWidth={2} />
                  <span className={styles.igNavOn}>
                    <Play size={13} strokeWidth={2.25} />
                  </span>
                  <Compass size={16} strokeWidth={2} />
                  <Search size={16} strokeWidth={2} />
                  <User size={16} strokeWidth={2} />
                </span>
              </div>
            </div>
          ) : null}
          {previewError ? <p className={styles.error}>Не удалось открыть превью этого файла</p> : null}
        </div>
      </div>

      <div className={styles.dock}>
        <div className={styles.transport}>
          <Button variant="ghost" size="sm" isIconOnly aria-label="В начало" onClick={restart}>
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
            {hookCopy
              ? 'Фраза из середины'
              : vertical
                ? blurFill
                  ? '9:16 · размытые края'
                  : '9:16 · 1080×1920'
                : 'Исходный формат'}
            {order.length > segments.length && !hookCopy ? ' · фраза в начале' : ''}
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
