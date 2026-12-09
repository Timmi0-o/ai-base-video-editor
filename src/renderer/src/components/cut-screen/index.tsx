import { useEffect, useState } from 'react'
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

function runStages(enhancements: ICutEnhancements): ICutStage[] {
  const stages: ICutStage[] = ['prepare', 'silence', 'speech']
  if (enhancements.keywords) stages.push('keywords')
  if (enhancements.autoColor || enhancements.look !== 'none') stages.push('color')
  stages.push('montage', 'final')
  return stages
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
  const [minSilenceSeconds, setMinSilenceSeconds] = useState(0.5)
  const [language, setLanguage] = useState<ILanguage>('ru')
  const [enhancements, setEnhancements] = useState(defaultEnhancements)
  const [phase, setPhase] = useState<IPhase>('idle')
  const [progress, setProgress] = useState(emptyProgress)
  const [stages, setStages] = useState<ICutStage[]>([])
  const [startedAt, setStartedAt] = useState(0)
  const [resultPath, setResultPath] = useState<string | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!window.cut) return
    window.cut.onProgress(setProgress)
  }, [])

  const chooseVideo = async () => {
    if (!window.cut) return
    const nextPath = await window.cut.selectVideo()
    if (!nextPath) return
    setInputPath(nextPath)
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
    setStages(runStages(enhancements))
    setStartedAt(Date.now())
    try {
      await window.cut.start({
        inputPath,
        outputPath: target,
        minSilenceSeconds,
        language,
        enhancements,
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
            Вырезает паузы, стыкует куски резким кадром и вшивает субтитры с подсветкой
            текущего слова. Видео остаётся на этом компьютере.
          </p>
        </header>

        <div className={styles.workspace}>
          {showProgress ? (
            <CutProgress phase={phase} stages={stages} progress={progress} startedAt={startedAt} />
          ) : null}

          <div className={styles.column}>
        <section className={styles.card}>
          <div className={styles.settings} data-locked={running} inert={running ? true : undefined}>
          {inputPath ? (
            <div>
              <p className={styles.fileName}>{fileLabel(inputPath)}</p>
              <p className={styles.meta}>{outputPath}</p>
            </div>
          ) : (
            <div>
              <p className={styles.fileName}>Нет видео</p>
              <p className={styles.meta}>Выбери запись, которую нужно ужать.</p>
            </div>
          )}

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

          <CutEnhancements
            value={enhancements}
            disabled={false}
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

          {inputPath ? (
            <button className={styles.link} type="button" onClick={() => void chooseOutput()}>
              Изменить папку сохранения
            </button>
          ) : null}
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
      </div>
    </main>
  )
}
