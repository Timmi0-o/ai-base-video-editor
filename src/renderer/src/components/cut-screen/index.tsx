import { useEffect, useRef, useState } from 'react'
import captionFont from '../../../../../pipeline/fonts/Montserrat-ExtraBold.ttf'
import type { ICutEnhancements, ICutProgress, ICutStage } from '../../../../shared/i-cut'
import { CutEnhancements } from '@/components/cut-enhancements'
import { CutProgress } from '@/components/cut-progress'
import { fileLabel } from '@/utils/file-label'
import styles from './cut-screen.module.css'

const defaultEnhancements: ICutEnhancements = {
  cleanAudio: true,
  autoColor: true,
  zoomCuts: true,
  keywords: false,
  look: 'none',
  musicPath: null
}

const PREVIEW_SECONDS = 60

type IPhase = 'idle' | 'running' | 'done' | 'error'
type ILanguage = 'ru' | 'en' | 'auto'

const emptyProgress: ICutProgress = { message: '', stage: null, fraction: null }

function runStages(cutSilence: boolean, captions: boolean, enhancements: ICutEnhancements): ICutStage[] {
  const stages: ICutStage[] = ['prepare']
  if (cutSilence) stages.push('silence')
  if (captions) stages.push('speech')
  if (captions && enhancements.keywords) stages.push('keywords')
  if (enhancements.autoColor || enhancements.look !== 'none') stages.push('color')
  stages.push('montage', 'final')
  return stages
}

function mediaSrc(filePath: string): string {
  return `media://local${encodeURI(filePath).replace(/#/g, '%23')}`
}

function withSuffix(filePath: string, suffix: string, extension: string): string {
  const slash = Math.max(filePath.lastIndexOf('/'), filePath.lastIndexOf('\\'))
  const directory = slash >= 0 ? filePath.slice(0, slash) : ''
  const fileName = slash >= 0 ? filePath.slice(slash + 1) : filePath
  const dot = fileName.lastIndexOf('.')
  const stem = dot > 0 ? fileName.slice(0, dot) : fileName
  return `${directory}/${stem}${suffix}${extension}`
}

function errorMessage(caught: unknown): string {
  if (!(caught instanceof Error)) return 'Не удалось собрать ролик'
  return caught.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
}

export function CutScreen() {
  const [inputPath, setInputPath] = useState<string | null>(null)
  const [outputPath, setOutputPath] = useState<string | null>(null)
  const [cutSilence, setCutSilence] = useState(false)
  const [minSilenceSeconds, setMinSilenceSeconds] = useState(0.5)
  const [captions, setCaptions] = useState(true)
  const [captionScale, setCaptionScale] = useState(1)
  const [language, setLanguage] = useState<ILanguage>('ru')
  const [enhancements, setEnhancements] = useState(defaultEnhancements)
  const [phase, setPhase] = useState<IPhase>('idle')
  const [progress, setProgress] = useState(emptyProgress)
  const [stages, setStages] = useState<ICutStage[]>([])
  const [startedAt, setStartedAt] = useState(0)
  const [resultPath, setResultPath] = useState<string | null>(null)
  const [error, setError] = useState('')

  const videoRef = useRef<HTMLVideoElement>(null)
  const [frame, setFrame] = useState({ width: 0, height: 0 })
  const [previewError, setPreviewError] = useState(false)

  useEffect(() => {
    if (!window.cut) return
    window.cut.onProgress(setProgress)
  }, [])

  useEffect(() => {
    const face = new FontFace('Montserrat', `url(${captionFont})`, { weight: '800' })
    void face.load().then((loaded) => document.fonts.add(loaded))
  }, [])

  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    const measure = () => setFrame({ width: video.clientWidth, height: video.clientHeight })
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(video)
    return () => observer.disconnect()
  }, [inputPath])

  const chooseVideo = async () => {
    if (!window.cut) return
    const nextPath = await window.cut.selectVideo()
    if (!nextPath) return
    setInputPath(nextPath)
    setPreviewError(false)
    setOutputPath(withSuffix(nextPath, '-нарезка', '.mp4'))
    setPhase('idle')
    setProgress(emptyProgress)
    setError('')
  }

  const chooseOutput = async () => {
    if (!window.cut || !outputPath) return
    const nextPath = await window.cut.selectOutput(outputPath)
    if (nextPath) setOutputPath(nextPath)
  }

  const chooseMusic = async () => {
    if (!window.cut) return
    const musicPath = await window.cut.selectMusic()
    if (musicPath) setEnhancements((current) => ({ ...current, musicPath }))
  }

  const start = async (previewSeconds: number | null) => {
    if (!window.cut || !inputPath || !outputPath) return
    const target = previewSeconds ? withSuffix(outputPath, '-проба', '.mp4') : outputPath
    setPhase('running')
    setError('')
    setResultPath(target)
    setProgress({ ...emptyProgress, message: 'Запускаю' })
    setStages(runStages(cutSilence, captions, enhancements))
    setStartedAt(Date.now())
    try {
      await window.cut.start({
        inputPath,
        outputPath: target,
        cutSilence,
        minSilenceSeconds,
        captions,
        captionScale,
        language,
        enhancements: { ...enhancements, keywords: captions && enhancements.keywords },
        previewSeconds
      })
      setPhase('done')
    } catch (caught) {
      setPhase('error')
      setError(errorMessage(caught))
    }
  }

  const running = phase === 'running'
  const showProgress = phase !== 'idle' && stages.length > 0

  return (
    <main className={styles.screen}>
      <div className={styles.layout}>
        <header>
          <h1 className={styles.title}>Нарезка</h1>
          <p className={styles.lead}>
            Видео остаётся на этом компьютере. Паузы и субтитры включаются отдельно, в настройках.
          </p>
        </header>

        {!inputPath ? (
          <button className={styles.drop} type="button" onClick={() => void chooseVideo()}>
            <span className={styles.dropTitle}>Выбрать видео</span>
            <span className={styles.meta}>mp4, mov и другие записи с этого компьютера</span>
          </button>
        ) : (
        <div className={styles.workspace}>
          <div className={styles.preview}>
            <div className={styles.stage}>
              <video
                ref={videoRef}
                className={styles.player}
                src={mediaSrc(inputPath)}
                controls
                preload="auto"
                onError={() => setPreviewError(true)}
                onLoadedMetadata={(event) => {
                  setPreviewError(false)
                  const video = event.currentTarget
                  if (video.currentTime < 0.05) video.currentTime = Math.min(0.1, video.duration / 2)
                }}
              />
              {captions && frame.height > 0 ? (
                <div
                  className={styles.caption}
                  style={{ fontSize: Math.round(Math.min(frame.width, frame.height) * 0.046 * captionScale) }}
                >
                  знаю, что я <span className={styles.captionWord}>приду</span>
                </div>
              ) : null}
            </div>
            {previewError ? <p className={styles.error}>Не удалось открыть превью этого файла</p> : null}
            {showProgress ? (
              <CutProgress phase={phase} stages={stages} progress={progress} startedAt={startedAt} />
            ) : null}
          </div>

          <div className={styles.column}>
        <section className={styles.card}>
          <div className={styles.settings} data-locked={running} inert={running ? true : undefined}>
          <div>
            <p className={styles.fileName}>{fileLabel(inputPath)}</p>
            <p className={styles.meta}>{outputPath}</p>
          </div>

          <div className={styles.group}>
            <span className={styles.groupTitle}>Тишина</span>
            <label className={styles.toggle}>
              <span className={styles.toggleText}>
                <span className={styles.toggleTitle}>Вырезать паузы</span>
                <span className={styles.meta}>
                  {cutSilence ? 'Склейка резким кадром' : 'Пока выключено, ролик остаётся целиком'}
                </span>
              </span>
              <input
                className={styles.switch}
                type="checkbox"
                role="switch"
                checked={cutSilence}
                onChange={(event) => setCutSilence(event.target.checked)}
              />
            </label>
            {cutSilence ? (
              <label className={styles.field}>
                <span className={styles.fieldLabel}>Резать паузы длиннее</span>
                <span className={styles.row}>
                  <input
                    className={styles.range}
                    type="range"
                    min={0.3}
                    max={1.2}
                    step={0.1}
                    value={minSilenceSeconds}
                    onChange={(event) => setMinSilenceSeconds(Number(event.target.value))}
                  />
                  <span className={styles.value}>{minSilenceSeconds.toFixed(1)} с</span>
                </span>
              </label>
            ) : null}
          </div>

          <div className={styles.group}>
            <span className={styles.groupTitle}>Субтитры</span>
            <label className={styles.toggle}>
              <span className={styles.toggleText}>
                <span className={styles.toggleTitle}>Вшить субтитры</span>
                <span className={styles.meta}>Слово подсвечивается по ходу речи</span>
              </span>
              <input
                className={styles.switch}
                type="checkbox"
                role="switch"
                checked={captions}
                onChange={(event) => setCaptions(event.target.checked)}
              />
            </label>
            {captions ? (
              <>
                <label className={styles.field}>
                  <span className={styles.fieldLabel}>Размер</span>
                  <span className={styles.row}>
                    <input
                      className={styles.range}
                      type="range"
                      min={0.7}
                      max={1.5}
                      step={0.1}
                      value={captionScale}
                      onChange={(event) => setCaptionScale(Number(event.target.value))}
                    />
                    <span className={styles.value}>{Math.round(captionScale * 100)}%</span>
                  </span>
                </label>
                <label className={styles.field}>
                  <span className={styles.fieldLabel}>Язык речи</span>
                  <select
                    className={styles.select}
                    value={language}
                    onChange={(event) => {
                      const next = event.target.value
                      if (next === 'ru' || next === 'en' || next === 'auto') setLanguage(next)
                    }}
                  >
                    <option value="ru">Русский</option>
                    <option value="en">English</option>
                    <option value="auto">Определить</option>
                  </select>
                </label>
              </>
            ) : null}
          </div>

          <CutEnhancements
            value={enhancements}
            disabled={false}
            captionsOn={captions}
            onChange={setEnhancements}
            onChooseMusic={() => void chooseMusic()}
          />

          <div className={styles.actions}>
            <button className={styles.secondary} type="button" onClick={() => void chooseVideo()}>
              {inputPath ? 'Другое видео' : 'Выбрать видео'}
            </button>
            <button
              className={styles.secondary}
              type="button"
              disabled={!inputPath}
              title="Собрать только первую минуту, чтобы проверить настройки"
              onClick={() => void start(PREVIEW_SECONDS)}
            >
              Проба 1 мин
            </button>
            <button
              className={styles.primary}
              type="button"
              disabled={!inputPath}
              onClick={() => void start(null)}
            >
              Собрать
            </button>
          </div>

          <button className={styles.link} type="button" onClick={() => void chooseOutput()}>
            Изменить папку сохранения
          </button>
          {phase === 'error' ? <p className={styles.error}>{error}</p> : null}
          {phase === 'done' && resultPath ? (
            <button className={styles.link} type="button" onClick={() => void window.cut.reveal(resultPath)}>
              Показать в Finder
            </button>
          ) : null}
          </div>

          {running ? (
            <button className={styles.cancel} type="button" onClick={() => void window.cut.cancel()}>
              Остановить
            </button>
          ) : null}
        </section>
          </div>
        </div>
        )}
      </div>
    </main>
  )
}
