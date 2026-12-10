import { spawn, type ChildProcess } from 'child_process'
import { createHash } from 'crypto'
import { app, BrowserWindow, dialog, ipcMain, nativeTheme, protocol, shell } from 'electron'
import { createReadStream, existsSync, mkdirSync, readFileSync, statSync, unlinkSync, writeFileSync } from 'fs'
import os from 'os'
import path from 'path'
import { Readable } from 'stream'
import type {
  IClipSuggestion,
  ICutEnhancements,
  ICutProgress,
  ICutRequest,
  ICutStage,
  ISilenceAnalysis,
  ITranscriptWord,
  IVideoInfo,
  IVideoInsights,
  IYouTubeChapter
} from '../shared/i-cut'

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'media',
    privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true }
  }
])

function parsePoster(raw: unknown): { path: string } | null {
  if (!raw || typeof raw !== 'object' || !('path' in raw)) return null
  const filePath = raw.path
  if (typeof filePath !== 'string' || !filePath) return null
  return { path: filePath }
}

const posterPresets = new Set(['headline', 'quote', 'thesis', 'clean', 'cinema', 'punch'])
const languages = new Set(['ru', 'en', 'auto'])
const looks = new Set(['none', 'clean', 'film', 'sunset', 'warm', 'cool', 'fade', 'vivid'])
const captionStyles = new Set(['pill', 'outline', 'shadow', 'caps', 'karaoke', 'neon'])
const captionLayouts = new Set(['line', 'reveal', 'word'])
const captionAnimations = new Set(['rise', 'fade', 'zoom', 'bounce', 'slide', 'none'])
const aspects = new Set(['original', '9:16'])
const frameFills = new Set(['crop', 'blur'])
const hexColorPattern = /^#[0-9a-fA-F]{6}$/
const stages: ICutStage[] = ['prepare', 'silence', 'speech', 'keywords', 'color', 'montage', 'final']

let mainWindow: BrowserWindow | null = null
let cutProcess: ChildProcess | null = null

function projectRoot(): string {
  return path.resolve(import.meta.dirname, '../..')
}

function pipelineScript(name: string): string {
  return path.join(projectRoot(), 'pipeline', name)
}

function pipelineVenvPython(): string | null {
  const root = projectRoot()
  const posix = path.join(root, '.venv-pipeline', 'bin', 'python3')
  if (existsSync(posix)) return posix
  const win = path.join(root, '.venv-pipeline', 'Scripts', 'python.exe')
  if (existsSync(win)) return win
  return null
}

function pythonBinary(): string {
  const fromEnv = process.env.CUTTER_PYTHON
  if (fromEnv && existsSync(fromEnv)) return fromEnv

  // На Mac по умолчанию системный python3 + mlx-whisper; venv — только Linux/Windows.
  if (process.platform !== 'darwin') {
    const venvPython = pipelineVenvPython()
    if (venvPython) return venvPython
  }

  if (!app.isPackaged) return 'python3'
  const candidates = [
    '/Library/Frameworks/Python.framework/Versions/Current/bin/python3',
    '/opt/homebrew/bin/python3',
    '/usr/local/bin/python3'
  ]
  return candidates.find((candidate) => existsSync(candidate)) ?? 'python3'
}

function commandEnv(): NodeJS.ProcessEnv {
  if (!app.isPackaged) return process.env
  const prefix = [
    '/Library/Frameworks/Python.framework/Versions/Current/bin',
    '/opt/homebrew/bin',
    '/usr/local/bin'
  ]
  return { ...process.env, PATH: [...prefix, process.env.PATH ?? ''].join(':') }
}

function pipelinePath(): string {
  return pipelineScript('edit.py')
}

function runPythonJson<T>(scriptName: string, args: string[], parse: (raw: unknown) => T | null): Promise<T> {
  const script = pipelineScript(scriptName)
  if (!existsSync(script)) return Promise.reject(new Error(`Не найден скрипт ${scriptName}`))
  return new Promise((resolve, reject) => {
    const child = spawn(pythonBinary(), [script, ...args], { env: commandEnv(), stdio: ['ignore', 'pipe', 'pipe'] })
    let stdout = ''
    let stderr = ''
    child.stdout?.setEncoding('utf8')
    child.stderr?.setEncoding('utf8')
    child.stdout?.on('data', (chunk: string) => {
      stdout += chunk
    })
    child.stderr?.on('data', (chunk: string) => {
      stderr += chunk
    })
    child.on('error', (error) => reject(error))
    child.on('close', (code) => {
      if (code !== 0) {
        const lines = stderr
          .trim()
          .split('\n')
          .map((line) => line.trim())
          .filter(Boolean)
        reject(new Error(lines.at(-1) || lines[0] || `Ошибка пайплайна (код ${code})`))
        return
      }
      try {
        const parsed = parse(JSON.parse(stdout))
        if (!parsed) {
          reject(new Error('Неверный ответ анализа'))
          return
        }
        resolve(parsed)
      } catch {
        reject(new Error('Не удалось прочитать ответ анализа'))
      }
    })
  })
}

function parseVideoInsights(raw: unknown): IVideoInsights | null {
  if (!raw || typeof raw !== 'object') return null
  const description = field(raw, 'description')
  const rawChapters = field(raw, 'chapters')
  const rawClips = field(raw, 'clips')
  if (typeof description !== 'string' || !Array.isArray(rawChapters) || !Array.isArray(rawClips)) return null
  const chapters: IYouTubeChapter[] = []
  for (const item of rawChapters) {
    if (!item || typeof item !== 'object') continue
    const time = field(item, 'time')
    const title = field(item, 'title')
    if (typeof time === 'number' && typeof title === 'string') chapters.push({ time, title })
  }
  const clips: IClipSuggestion[] = []
  for (const item of rawClips) {
    if (!item || typeof item !== 'object') continue
    const title = field(item, 'title')
    const reason = field(item, 'reason')
    const start = field(item, 'start')
    const end = field(item, 'end')
    if (typeof title === 'string' && typeof reason === 'string' && typeof start === 'number' && typeof end === 'number') {
      clips.push({ title, reason, start, end })
    }
  }
  return { description, chapters, clips }
}

function parseTranscriptWords(raw: unknown): ITranscriptWord[] | null {
  if (!raw || typeof raw !== 'object') return null
  const words = field(raw, 'words')
  if (!Array.isArray(words)) return null
  const parsed: ITranscriptWord[] = []
  for (const item of words) {
    if (!item || typeof item !== 'object') continue
    const id = field(item, 'id')
    const text = field(item, 'text')
    const start = field(item, 'start')
    const end = field(item, 'end')
    const filler = field(item, 'filler')
    if (typeof id === 'number' && typeof text === 'string' && typeof start === 'number' && typeof end === 'number') {
      parsed.push({ id, text, start, end, filler: Boolean(filler), deleted: false })
    }
  }
  return parsed
}

function isTranscriptWordList(value: unknown): value is ITranscriptWord[] {
  if (!Array.isArray(value)) return false
  return value.every(
    (item) =>
      Boolean(item) &&
      typeof item === 'object' &&
      typeof field(item, 'id') === 'number' &&
      typeof field(item, 'text') === 'string' &&
      typeof field(item, 'start') === 'number' &&
      typeof field(item, 'end') === 'number'
  )
}

function parseVideoInfo(raw: unknown): IVideoInfo | null {
  if (!raw || typeof raw !== 'object') return null
  const duration = field(raw, 'duration')
  const width = field(raw, 'width')
  const height = field(raw, 'height')
  const thumbnail = field(raw, 'thumbnail')
  if (typeof duration !== 'number') return null
  return {
    exists: true,
    duration,
    width: typeof width === 'number' && width > 0 ? width : null,
    height: typeof height === 'number' && height > 0 ? height : null,
    thumbnailPath: typeof thumbnail === 'string' ? thumbnail : null
  }
}

function parseSilenceAnalysis(raw: unknown): ISilenceAnalysis | null {
  if (!raw || typeof raw !== 'object') return null
  const duration = field(raw, 'duration')
  const silences = field(raw, 'silences')
  if (typeof duration !== 'number' || !Array.isArray(silences)) return null
  const parsed: [number, number][] = []
  for (const item of silences) {
    if (Array.isArray(item) && typeof item[0] === 'number' && typeof item[1] === 'number') {
      parsed.push([item[0], item[1]])
    }
  }
  return { duration, silences: parsed }
}

function sendProgress(progress: ICutProgress): void {
  mainWindow?.webContents.send('cut:progress', progress)
}

function parseStage(value: string): ICutStage | null {
  return stages.find((stage) => stage === value) ?? null
}

function stopCut(): void {
  const pid = cutProcess?.pid
  if (!pid) return
  try {
    process.kill(-pid, 'SIGTERM')
  } catch {
    cutProcess?.kill('SIGTERM')
  }
}

function projectFile(inputPath: string): string {
  const name = createHash('sha256').update(inputPath).digest('hex').slice(0, 32)
  return path.join(app.getPath('userData'), 'projects', `${name}.json`)
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1100,
    minHeight: 680,
    title: 'Нарезка',
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: { x: 18, y: 18 },
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#09090b' : '#f2f2f3',
    webPreferences: {
      preload: path.join(import.meta.dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  })

  mainWindow.on('closed', () => {
    stopCut()
    mainWindow = null
  })

  if (process.env.ELECTRON_RENDERER_URL) {
    void mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    void mainWindow.loadFile(path.join(import.meta.dirname, '../renderer/index.html'))
  }
}

function field(value: object, key: string): unknown {
  return Reflect.get(value, key)
}

function isEnhancements(value: unknown): value is ICutEnhancements {
  if (!value || typeof value !== 'object') return false
  const look = field(value, 'look')
  const musicPath = field(value, 'musicPath')
  const musicVolume = field(value, 'musicVolume')
  const shotZoomMinSeconds = field(value, 'shotZoomMinSeconds')
  return (
    typeof field(value, 'cleanAudio') === 'boolean' &&
    typeof field(value, 'autoColor') === 'boolean' &&
    typeof field(value, 'zoomCuts') === 'boolean' &&
    typeof field(value, 'shotZoom') === 'boolean' &&
    typeof shotZoomMinSeconds === 'number' &&
    shotZoomMinSeconds >= 1 &&
    shotZoomMinSeconds <= 8 &&
    typeof field(value, 'keywords') === 'boolean' &&
    typeof field(value, 'cutFillers') === 'boolean' &&
    typeof look === 'string' &&
    looks.has(look) &&
    (musicPath === null || typeof musicPath === 'string') &&
    typeof musicVolume === 'number' &&
    musicVolume >= 0.02 &&
    musicVolume <= 0.6 &&
    typeof field(value, 'audioFade') === 'boolean'
  )
}

function isCutRequest(value: unknown): value is ICutRequest {
  if (!value || typeof value !== 'object') return false
  const language = field(value, 'language')
  const previewSeconds = field(value, 'previewSeconds')
  const clipStart = field(value, 'clipStart')
  const clipEnd = field(value, 'clipEnd')
  const captionScale = field(value, 'captionScale')
  const captionStyle = field(value, 'captionStyle')
  const captionLayout = field(value, 'captionLayout')
  const captionAnimation = field(value, 'captionAnimation')
  const captionPosition = field(value, 'captionPosition')
  const captionOffsetX = field(value, 'captionOffsetX')
  const captionAccentColor = field(value, 'captionAccentColor')
  const captionActiveTextColor = field(value, 'captionActiveTextColor')
  const captionTextColor = field(value, 'captionTextColor')
  const captionKeywordColor = field(value, 'captionKeywordColor')
  const aspect = field(value, 'aspect')
  const frameFill = field(value, 'frameFill')
  const cropX = field(value, 'cropX')
  const hook = field(value, 'hook')
  const hookStart = field(value, 'hookStart')
  const hookEnd = field(value, 'hookEnd')
  const introTitle = field(value, 'introTitle')
  const introSubtitle = field(value, 'introSubtitle')
  return (
    typeof field(value, 'inputPath') === 'string' &&
    typeof field(value, 'outputPath') === 'string' &&
    typeof field(value, 'cutSilence') === 'boolean' &&
    typeof field(value, 'minSilenceSeconds') === 'number' &&
    typeof field(value, 'captions') === 'boolean' &&
    typeof captionScale === 'number' &&
    captionScale >= 0.6 &&
    captionScale <= 1.8 &&
    typeof captionStyle === 'string' &&
    captionStyles.has(captionStyle) &&
    typeof captionLayout === 'string' &&
    captionLayouts.has(captionLayout) &&
    typeof captionAnimation === 'string' &&
    captionAnimations.has(captionAnimation) &&
    typeof captionPosition === 'number' &&
    captionPosition >= 0.04 &&
    captionPosition <= 0.55 &&
    typeof captionOffsetX === 'number' &&
    captionOffsetX >= -0.4 &&
    captionOffsetX <= 0.4 &&
    typeof captionAccentColor === 'string' &&
    hexColorPattern.test(captionAccentColor) &&
    typeof captionActiveTextColor === 'string' &&
    hexColorPattern.test(captionActiveTextColor) &&
    typeof captionTextColor === 'string' &&
    hexColorPattern.test(captionTextColor) &&
    typeof captionKeywordColor === 'string' &&
    hexColorPattern.test(captionKeywordColor) &&
    typeof aspect === 'string' &&
    aspects.has(aspect) &&
    typeof frameFill === 'string' &&
    frameFills.has(frameFill) &&
    typeof cropX === 'number' &&
    typeof hook === 'boolean' &&
    ((hookStart === null && hookEnd === null) ||
      (typeof hookStart === 'number' &&
        typeof hookEnd === 'number' &&
        hookStart >= 0 &&
        hookEnd > hookStart &&
        hookEnd - hookStart <= 12)) &&
    cropX >= -1 &&
    cropX <= 1 &&
    typeof introTitle === 'string' &&
    introTitle.length <= 80 &&
    typeof introSubtitle === 'string' &&
    introSubtitle.length <= 120 &&
    typeof language === 'string' &&
    languages.has(language) &&
    (previewSeconds === null || (typeof previewSeconds === 'number' && previewSeconds > 0)) &&
    (clipStart === undefined || clipStart === null || (typeof clipStart === 'number' && clipStart >= 0)) &&
    (clipEnd === undefined || clipEnd === null || (typeof clipEnd === 'number' && clipEnd > 0)) &&
    (field(value, 'transcriptWords') === undefined ||
      field(value, 'transcriptWords') === null ||
      isTranscriptWordList(field(value, 'transcriptWords'))) &&
    isEnhancements(field(value, 'enhancements'))
  )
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

function runCut(request: ICutRequest): Promise<void> {
  const script = pipelinePath()
  if (!existsSync(script)) {
    return Promise.reject(new Error('Не найден скрипт нарезки'))
  }
  if (!existsSync(request.inputPath)) {
    return Promise.reject(new Error('Видео не найдено'))
  }
  const { musicPath } = request.enhancements
  if (musicPath && !existsSync(musicPath)) {
    return Promise.reject(new Error('Файл музыки не найден'))
  }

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
        // ignore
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
    child.stdout?.setEncoding('utf8')
    child.stderr?.setEncoding('utf8')

    let stdoutBuffer = ''
    const progress: ICutProgress = { message: '', stage: null, fraction: null }
    child.stdout?.on('data', (chunk: string) => {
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
        sendProgress({ ...progress })
      }
    })
    let stderrTail = ''
    child.stderr?.on('data', (chunk: string) => {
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

function mediaType(filePath: string): string {
  const types: Record<string, string> = {
    '.mp4': 'video/mp4',
    '.m4v': 'video/mp4',
    '.mov': 'video/quicktime',
    '.mkv': 'video/x-matroska',
    '.webm': 'video/webm',
    '.jpg': 'image/jpeg'
  }
  return types[path.extname(filePath).toLowerCase()] ?? 'application/octet-stream'
}

function mediaResponse(filePath: string, request: Request): Response {
  if (!existsSync(filePath)) return new Response(null, { status: 404 })
  const size = statSync(filePath).size
  const range = request.headers.get('range')
  const match = range ? /bytes=(\d*)-(\d*)/.exec(range) : null
  let start = 0
  let end = Math.max(0, size - 1)
  if (match) {
    start = match[1] ? Number(match[1]) : 0
    end = match[2] ? Number(match[2]) : end
    if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= size) {
      return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } })
    }
    end = Math.min(end, size - 1)
  }
  const stream = createReadStream(filePath, { start, end })
  const headers = new Headers({
    'Accept-Ranges': 'bytes',
    'Content-Length': String(end - start + 1),
    'Content-Type': mediaType(filePath)
  })
  if (match) headers.set('Content-Range', `bytes ${start}-${end}/${size}`)
  // Node's ReadableStream and the DOM one are the same object at runtime, but the types do not overlap.
  const body: BodyInit = Readable.toWeb(stream) as BodyInit
  return new Response(body, { status: match ? 206 : 200, headers })
}

app.whenReady().then(() => {
  protocol.handle('media', (request) => {
    const filePath = decodeURIComponent(new URL(request.url).pathname)
    return mediaResponse(filePath, request)
  })

  ipcMain.handle('cut:select-video', async () => {
    const result = await dialog.showOpenDialog({
      title: 'Выбери видео',
      properties: ['openFile'],
      filters: [{ name: 'Видео', extensions: ['mp4', 'mov', 'mkv', 'webm', 'm4v'] }]
    })
    return result.canceled ? null : (result.filePaths[0] ?? null)
  })

  ipcMain.handle('cut:select-videos', async () => {
    const result = await dialog.showOpenDialog({
      title: 'Выбери видео в очередь',
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'Видео', extensions: ['mp4', 'mov', 'mkv', 'webm', 'm4v'] }]
    })
    return result.canceled ? [] : result.filePaths
  })

  ipcMain.handle('cut:select-music', async () => {
    const result = await dialog.showOpenDialog({
      title: 'Выбери музыку',
      properties: ['openFile'],
      filters: [{ name: 'Аудио', extensions: ['mp3', 'm4a', 'aac', 'wav', 'flac', 'ogg'] }]
    })
    return result.canceled ? null : (result.filePaths[0] ?? null)
  })

  ipcMain.handle('cut:select-output', async (_event, suggestedPath: unknown) => {
    const defaultPath = typeof suggestedPath === 'string' ? suggestedPath : undefined
    const result = await dialog.showSaveDialog({
      title: 'Куда сохранить',
      defaultPath,
      filters: [{ name: 'MP4', extensions: ['mp4'] }]
    })
    return result.canceled ? null : (result.filePath ?? null)
  })

  ipcMain.handle('cut:load-project', (_event, inputPath: unknown) => {
    if (typeof inputPath !== 'string') return null
    const file = projectFile(inputPath)
    if (!existsSync(file)) return null
    try {
      const raw: unknown = JSON.parse(readFileSync(file, 'utf8'))
      if (!raw || typeof raw !== 'object' || field(raw, 'version') !== 1) return null
      return raw
    } catch {
      return null
    }
  })

  ipcMain.handle('cut:save-project', (_event, inputPath: unknown, payload: unknown) => {
    if (typeof inputPath !== 'string' || !payload || typeof payload !== 'object') return
    if (field(payload, 'version') !== 1) return
    const file = projectFile(inputPath)
    mkdirSync(path.dirname(file), { recursive: true })
    writeFileSync(file, JSON.stringify(payload), 'utf8')
  })

  ipcMain.handle('cut:video-info', async (_event, inputPath: unknown): Promise<IVideoInfo> => {
    const missing: IVideoInfo = { exists: false, duration: null, width: null, height: null, thumbnailPath: null }
    if (typeof inputPath !== 'string' || !existsSync(inputPath)) return missing
    try {
      return await runPythonJson('thumbnail.py', ['--input', inputPath], parseVideoInfo)
    } catch {
      return { ...missing, exists: true }
    }
  })

  ipcMain.handle('cut:analyze-silence', (_event, inputPath: unknown) => {
    if (typeof inputPath !== 'string' || !existsSync(inputPath)) {
      return Promise.reject(new Error('Видео не найдено'))
    }
    return runPythonJson('analyze.py', ['--input', inputPath], parseSilenceAnalysis)
  })

  ipcMain.handle('cut:transcribe', (_event, inputPath: unknown, language: unknown) => {
    if (typeof inputPath !== 'string' || !existsSync(inputPath)) {
      return Promise.reject(new Error('Видео не найдено'))
    }
    const lang = typeof language === 'string' && languages.has(language) ? language : 'ru'
    return runPythonJson('transcribe.py', ['--input', inputPath, '--language', lang], parseTranscriptWords)
  })

  ipcMain.handle('cut:insights', (_event, inputPath: unknown, language: unknown) => {
    if (typeof inputPath !== 'string' || !existsSync(inputPath)) {
      return Promise.reject(new Error('Видео не найдено'))
    }
    const lang = typeof language === 'string' && languages.has(language) ? language : 'ru'
    return runPythonJson('insights.py', ['--input', inputPath, '--language', lang], parseVideoInsights)
  })

  ipcMain.handle('cut:poster', (_event, inputPath: unknown, preset: unknown, title: unknown, time: unknown) => {
    if (typeof inputPath !== 'string' || !existsSync(inputPath)) {
      return Promise.reject(new Error('Видео не найдено'))
    }
    if (typeof preset !== 'string' || !posterPresets.has(preset)) {
      return Promise.reject(new Error('Неизвестный стиль обложки'))
    }
    const caption = typeof title === 'string' ? title.slice(0, 80) : ''
    const at = typeof time === 'number' && Number.isFinite(time) ? Math.max(0, time) : 0
    return runPythonJson(
      'poster.py',
      ['--input', inputPath, '--preset', preset, '--title', caption, '--time', String(at)],
      parsePoster
    )
  })

  ipcMain.handle('cut:start', async (_event, request: unknown) => {
    if (cutProcess) throw new Error('Нарезка уже идёт')
    if (!isCutRequest(request)) throw new Error('Неверные параметры')
    await runCut(request)
  })

  ipcMain.handle('cut:cancel', () => {
    stopCut()
  })

  ipcMain.handle('cut:reveal', (_event, filePath: unknown) => {
    if (typeof filePath === 'string') shell.showItemInFolder(filePath)
  })

  createWindow()
})

app.on('window-all-closed', () => {
  stopCut()
  app.quit()
})
