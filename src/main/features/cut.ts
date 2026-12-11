import { spawn, type ChildProcess } from 'child_process'
import { existsSync, unlinkSync, writeFileSync } from 'fs'
import os from 'os'
import path from 'path'
import type { ICutEnhancements, ICutProgress, ICutRequest, ICutStage } from '../../shared/i-cut'
import { commandEnv, pipelineScript, pythonBinary } from './python-runner'

const stages: ICutStage[] = ['prepare', 'silence', 'speech', 'keywords', 'color', 'montage', 'final']

let cutProcess: ChildProcess | null = null

export function isCutRunning(): boolean {
  return cutProcess !== null
}

export function stopCut(): void {
  const pid = cutProcess?.pid
  if (!pid) return
  try {
    process.kill(-pid, 'SIGTERM')
  } catch {
    cutProcess?.kill('SIGTERM')
  }
}

function parseStage(value: string): ICutStage | null {
  return stages.find((stage) => stage === value) ?? null
}

function enhancementArgs(enhancements: ICutEnhancements): string[] {
  const args = ['--look', enhancements.look]
  if (enhancements.cleanAudio) args.push('--clean-audio')
  if (enhancements.audioFade) args.push('--audio-fade')
  if (enhancements.autoColor) args.push('--auto-color')
  if (enhancements.zoomCuts && !enhancements.shotZoom) args.push('--zoom-cuts')
  if (enhancements.shotZoom) args.push('--shot-zoom', '--shot-zoom-min', String(enhancements.shotZoomMinSeconds))
  if (enhancements.keywords) args.push('--keywords')
  if (enhancements.cutFillers) args.push('--cut-fillers')
  if (enhancements.musicPath) {
    args.push('--music', enhancements.musicPath, '--music-volume', String(enhancements.musicVolume))
  }
  return args
}

export function runCut(request: ICutRequest, onProgress: (progress: ICutProgress) => void): Promise<void> {
  const script = pipelineScript('edit.py')
  if (!existsSync(script)) return Promise.reject(new Error('Не найден скрипт нарезки'))
  if (!existsSync(request.inputPath)) return Promise.reject(new Error('Видео не найдено'))
  const { musicPath } = request.enhancements
  if (musicPath && !existsSync(musicPath)) return Promise.reject(new Error('Файл музыки не найден'))

  return new Promise((resolve, reject) => {
    let transcriptFile: string | null = null
    if (request.transcriptWords && request.transcriptWords.length > 0) {
      transcriptFile = path.join(os.tmpdir(), `cutter-transcript-${Date.now()}-${Math.random().toString(16).slice(2)}.json`)
      writeFileSync(transcriptFile, JSON.stringify({ words: request.transcriptWords }), 'utf8')
    }
    const cleanupTranscript = () => {
      if (!transcriptFile) return
      try {
        unlinkSync(transcriptFile)
      } catch {
        // Временный файл правок уже удалён.
      }
      transcriptFile = null
    }
    const child = spawn(
      pythonBinary(),
      [
        script,
        '--input',
        request.inputPath,
        '--output',
        request.outputPath,
        '--language',
        request.language,
        '--aspect',
        request.aspect,
        '--frame-fill',
        request.frameFill,
        '--crop-x',
        String(request.cropX),
        ...(request.hook ? ['--hook'] : []),
        ...(request.hook && request.hookStart !== null && request.hookEnd !== null
          ? ['--hook-start', String(request.hookStart), '--hook-end', String(request.hookEnd)]
          : []),
        ...(request.introTitle.trim()
          ? ['--intro-title', request.introTitle.trim(), '--intro-subtitle', request.introSubtitle.trim()]
          : []),
        ...(request.cutSilence ? ['--min-silence', String(request.minSilenceSeconds)] : []),
        ...(request.captions
          ? [
              '--caption-scale',
              String(request.captionScale),
              '--caption-style',
              request.captionStyle,
              '--caption-layout',
              request.captionLayout,
              '--caption-animation',
              request.captionAnimation,
              '--caption-position',
              String(request.captionPosition),
              '--caption-offset-x',
              String(request.captionOffsetX),
              '--caption-accent',
              request.captionAccentColor,
              '--caption-active-text',
              request.captionActiveTextColor,
              '--caption-text',
              request.captionTextColor,
              '--caption-keyword',
              request.captionKeywordColor
            ]
          : ['--no-captions']),
        ...(transcriptFile ? ['--transcript-file', transcriptFile] : []),
        ...enhancementArgs(request.enhancements),
        ...(request.previewSeconds ? ['--preview-seconds', String(request.previewSeconds)] : []),
        ...(typeof request.clipStart === 'number' ? ['--clip-start', String(request.clipStart)] : []),
        ...(typeof request.clipEnd === 'number' ? ['--clip-end', String(request.clipEnd)] : [])
      ],
      { detached: true, env: commandEnv(), stdio: ['ignore', 'pipe', 'pipe'] }
    )
    cutProcess = child

    let errorText = ''
    child.stdout.setEncoding('utf8')
    child.stderr.setEncoding('utf8')

    let stdoutBuffer = ''
    const progress: ICutProgress = { message: '', stage: null, fraction: null }
    child.stdout.on('data', (chunk: string) => {
      stdoutBuffer += chunk
      const lines = stdoutBuffer.split('\n')
      stdoutBuffer = lines.pop() ?? ''
      for (const line of lines) {
        const [kind, value = ''] = line.split('\t', 2)
        if (kind === 'ERROR') {
          errorText = value
          continue
        }
        if (kind === 'STAGE') {
          progress.stage = parseStage(value)
          progress.fraction = null
        } else if (kind === 'PROGRESS') {
          const fraction = Number(value)
          progress.fraction = Number.isFinite(fraction) ? fraction : null
        } else if (kind === 'STATUS') {
          progress.message = value
        } else {
          continue
        }
        onProgress({ ...progress })
      }
    })
    let stderrTail = ''
    child.stderr.on('data', (chunk: string) => {
      stderrTail = (stderrTail + chunk).slice(-2000)
    })

    child.on('error', (error) => {
      cutProcess = null
      cleanupTranscript()
      reject(error)
    })
    child.on('close', (code) => {
      cutProcess = null
      cleanupTranscript()
      if (code === 0) {
        resolve()
        return
      }
      if (code === null || code === 143 || code === 15) {
        reject(new Error('Остановлено'))
        return
      }
      const lastStderrLine = stderrTail.trim().split('\n').pop()
      reject(new Error(errorText || lastStderrLine || 'Не удалось собрать ролик'))
    })
  })
}
