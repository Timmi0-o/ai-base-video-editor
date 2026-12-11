import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type RefObject } from 'react'
import type { ISilenceAnalysis, ITranscriptWord } from '../../../../../../../../shared/i-cut'
import type { IEditorSettings } from '@/utils/editor-settings'
import { hookWindow, playbackElapsed, playbackOrder, previewSegments, previewZoom, snapToKept, type IPreviewSpan } from '@/utils/preview-edit'
import { isTextEntry, musicFade, speechDuck } from '../video-stage.utils'

interface IUseVideoPlaybackParams {
  inputPath: string
  settings: IEditorSettings
  videoRef: RefObject<HTMLVideoElement | null>
  currentTime: number
  analysis: ISilenceAnalysis | null
  words: ITranscriptWord[] | null
  onTimeChange: (seconds: number) => void
  onPlayingChange: (playing: boolean) => void
  onSeek: (seconds: number) => void
}

export function useVideoPlayback({
  inputPath,
  settings,
  videoRef,
  currentTime,
  analysis,
  words,
  onTimeChange,
  onPlayingChange,
  onSeek
}: IUseVideoPlaybackParams) {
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

  const onPlay = (video: HTMLVideoElement) => {
    const sequence = orderRef.current
    if (sequence.length > segmentsRef.current.length && video.currentTime < 0.2) {
      playIndexRef.current = 0
      setHookCopy(true)
      video.currentTime = sequence[0][0]
    }
    setPlaying(true)
    onPlayingChange(true)
    syncBlur(video)
  }

  const onPause = (video: HTMLVideoElement) => {
    setPlaying(false)
    onPlayingChange(false)
    syncBlur(video)
  }

  const onTimeUpdate = (video: HTMLVideoElement) => {
    syncBlur(video)
    if (!playingRef.current) onTimeChange(video.currentTime)
  }

  const onLoadedMetadata = (video: HTMLVideoElement) => {
    setPreviewError(false)
    setDuration(video.duration)
    if (video.videoWidth > 0 && video.videoHeight > 0) setSourceRatio(video.videoWidth / video.videoHeight)
    if (video.currentTime < 0.05) video.currentTime = Math.min(0.1, video.duration / 2)
  }

  return {
    musicRef,
    blurRef,
    frame,
    frameStyle,
    vertical,
    blurFill,
    zoom,
    shownTime,
    duration,
    playing,
    muted,
    setMuted,
    previewError,
    setPreviewError,
    hookCopy,
    hookInTimeline: order.length > segments.length,
    musicPath,
    seekKept,
    restart,
    togglePlay,
    syncBlur,
    onPlay,
    onPause,
    onTimeUpdate,
    onLoadedMetadata
  }
}
