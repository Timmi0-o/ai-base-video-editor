import { Button } from '@timmi0-o/frontend-core/ui-kit'
import { Pause, Play, SkipBack, Volume2, VolumeX } from 'lucide-react'
import type { RefObject } from 'react'
import type { ISilenceAnalysis, ITranscriptWord, IYouTubeChapter } from '../../../../../../../shared/i-cut'
import type { IEditorSettings } from '@/utils/editor-settings'
import { formatDuration } from '@/utils/format-time'
import { mediaSrc } from '@/utils/media-src'
import { CaptionPreview } from './components/caption-preview'
import { ReelsChrome } from './components/reels-chrome'
import { SilenceTimeline } from './components/silence-timeline'
import { useVideoPlayback } from './hooks/use-video-playback'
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
  const playback = useVideoPlayback({
    inputPath,
    settings,
    videoRef,
    currentTime,
    analysis,
    words,
    onTimeChange,
    onPlayingChange,
    onSeek
  })

  return (
    <div className={styles.stage}>
      {playback.musicPath ? (
        <audio ref={playback.musicRef} className={styles.music} src={mediaSrc(playback.musicPath)} loop preload="auto" />
      ) : null}
      <div className={styles.viewport}>
        <div
          className={styles.frame}
          style={playback.frameStyle}
          data-vertical={playback.vertical}
          data-fill={playback.blurFill ? 'blur' : 'crop'}
        >
          {playback.blurFill ? (
            <video
              ref={playback.blurRef}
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
              objectPosition: playback.vertical ? `${(settings.cropX + 1) * 50}% 50%` : undefined,
              transform: playback.zoom > 1.004 ? `scale(${playback.zoom})` : undefined,
              transformOrigin: playback.vertical ? `${(settings.cropX + 1) * 50}% 50%` : '50% 50%'
            }}
            src={mediaSrc(inputPath)}
            preload="auto"
            muted={playback.muted}
            onClick={playback.togglePlay}
            onError={() => playback.setPreviewError(true)}
            onPlay={(event) => playback.onPlay(event.currentTarget)}
            onPause={(event) => playback.onPause(event.currentTarget)}
            onSeeked={(event) => playback.syncBlur(event.currentTarget)}
            onTimeUpdate={(event) => playback.onTimeUpdate(event.currentTarget)}
            onLoadedMetadata={(event) => playback.onLoadedMetadata(event.currentTarget)}
          />
          <CaptionPreview
            width={playback.frame.width}
            height={playback.frame.height}
            captions={settings.captions}
            scale={settings.captionScale}
            style={settings.captionStyle}
            layout={settings.captionLayout}
            animation={settings.captionAnimation}
            position={playback.vertical ? settings.captionPositionVertical : settings.captionPosition}
            offsetX={settings.captionOffsetX}
            accentColor={settings.captionAccentColor}
            activeTextColor={settings.captionActiveTextColor}
            textColor={settings.captionTextColor}
            keywordColor={settings.captionKeywordColor}
            showKeyword={settings.enhancements.keywords}
            introTitle={settings.introTitle}
            introSubtitle={settings.introSubtitle}
            words={words}
            time={playback.shownTime}
          />
          {playback.vertical ? <ReelsChrome /> : null}
          {playback.previewError ? <p className={styles.error}>Не удалось открыть превью этого файла</p> : null}
        </div>
      </div>

      <div className={styles.dock}>
        <div className={styles.transport}>
          <Button variant="ghost" size="sm" isIconOnly aria-label="В начало" onClick={playback.restart}>
            <SkipBack size={16} strokeWidth={2} />
          </Button>
          <Button
            className={styles.play}
            variant="primary"
            size="sm"
            isIconOnly
            aria-label={playback.playing ? 'Пауза' : 'Воспроизвести'}
            title="Пробел"
            onClick={playback.togglePlay}
          >
            {playback.playing ? <Pause size={16} strokeWidth={2.25} /> : <Play size={16} strokeWidth={2.25} />}
          </Button>
          <span className={styles.timecode}>
            <span>{formatDuration(playback.shownTime)}</span>
            <span className={styles.timecodeTotal}>/ {formatDuration(playback.duration)}</span>
          </span>
          <span className={styles.spacer} />
          <span className={styles.formatBadge}>
            {playback.hookCopy
              ? 'Фраза из середины'
              : playback.vertical
                ? playback.blurFill
                  ? '9:16 · размытые края'
                  : '9:16 · 1080×1920'
                : 'Исходный формат'}
            {playback.hookInTimeline && !playback.hookCopy ? ' · фраза в начале' : ''}
          </span>
          <Button
            variant="ghost"
            size="sm"
            isIconOnly
            aria-label={playback.muted ? 'Включить звук' : 'Выключить звук'}
            onClick={() => playback.setMuted((value) => !value)}
          >
            {playback.muted ? <VolumeX size={16} strokeWidth={2} /> : <Volume2 size={16} strokeWidth={2} />}
          </Button>
        </div>

        <SilenceTimeline
          analysis={analysis}
          loading={analyzing}
          duration={playback.duration}
          cutSilence={settings.cutSilence}
          minSilenceSeconds={settings.minSilenceSeconds}
          currentTime={playback.shownTime}
          chapters={chapters}
          onSeek={playback.seekKept}
        />
      </div>
    </div>
  )
}
