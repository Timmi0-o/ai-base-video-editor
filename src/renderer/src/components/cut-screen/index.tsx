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

type IPhase = 'idle' | 'running' | 'done' | 'error'
type ILanguage = 'ru' | 'en' | 'auto'

const emptyProgress: ICutProgress = { message: '', stage: null, fraction: null }

function runStages(enhancements: ICutEnhancements): ICutStage[] {
  const stages: ICutStage[] = ['prepare', 'silence', 'speech']
  if (enhancements.keywords) stages.push('keywords')
  stages.push('captions')
  if (enhancements.autoColor || enhancements.look !== 'none') stages.push('color')
  stages.push('montage', 'final')
  return stages
}

function suggestedOutput(inputPath: string): string {
  const slash = Math.max(inputPath.lastIndexOf('/'), inputPath.lastIndexOf('\\'))
  const directory = slash >= 0 ? inputPath.slice(0, slash) : ''
  const fileName = slash >= 0 ? inputPath.slice(slash + 1) : inputPath
  const dot = fileName.lastIndexOf('.')
  const stem = dot > 0 ? fileName.slice(0, dot) : fileName
  return `${directory}/${stem}-нарезка.mp4`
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
    setOutputPath(suggestedOutput(nextPath))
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

  const start = async () => {
    if (!window.cut || !inputPath || !outputPath) return
    setPhase('running')
    setError('')
    setProgress({ ...emptyProgress, message: 'Запускаю' })
    setStages(runStages(enhancements))
    setStartedAt(Date.now())
    try {
      await window.cut.start({
        inputPath,
        outputPath,
        minSilenceSeconds,
        language,
        enhancements
      })
      setPhase('done')
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'Не удалось собрать ролик'
      setPhase('error')
      setError(message)
    }
  }

  return (
    <main className={styles.screen}>
      <div className={styles.column}>
        <header>
          <h1 className={styles.title}>Нарезка</h1>
          <p className={styles.lead}>
            Вырезает паузы, стыкует куски резким кадром и вшивает субтитры с подсветкой
            текущего слова. Видео остаётся на этом компьютере.
          </p>
        </header>

        <section className={styles.card}>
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
                disabled={phase === 'running'}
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
              disabled={phase === 'running'}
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
            disabled={phase === 'running'}
            onChange={setEnhancements}
            onChooseMusic={() => void chooseMusic()}
          />

          <div className={styles.actions}>
            <button
              className={styles.secondary}
              type="button"
              disabled={phase === 'running'}
              onClick={() => void chooseVideo()}
            >
              {inputPath ? 'Другое видео' : 'Выбрать видео'}
            </button>
            <button
              className={styles.primary}
              type="button"
              disabled={!inputPath || phase === 'running'}
              onClick={() => void start()}
            >
              {phase === 'running' ? 'Собираю' : 'Собрать'}
            </button>
            {phase === 'running' ? (
              <button className={styles.secondary} type="button" onClick={() => void window.cut.cancel()}>
                Остановить
              </button>
            ) : null}
          </div>

          {inputPath && phase !== 'running' ? (
            <button className={styles.link} type="button" onClick={() => void chooseOutput()}>
              Изменить папку сохранения
            </button>
          ) : null}

          {phase !== 'idle' && stages.length ? (
            <CutProgress phase={phase} stages={stages} progress={progress} startedAt={startedAt} />
          ) : null}
          {phase === 'error' ? <p className={styles.error}>{error}</p> : null}
          {phase === 'done' && outputPath ? (
            <button className={styles.link} type="button" onClick={() => void window.cut.reveal(outputPath)}>
              Показать в Finder
            </button>
          ) : null}
        </section>
      </div>
    </main>
  )
}
