import { spawn, type ChildProcess } from 'child_process'
import { app, BrowserWindow, dialog, ipcMain, protocol, shell } from 'electron'
import { createReadStream, existsSync, statSync } from 'fs'
import path from 'path'
import { Readable } from 'stream'
import type { ICutEnhancements, ICutProgress, ICutRequest, ICutStage } from '../shared/i-cut'

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'media',
    privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true }
  }
])

const languages = new Set(['ru', 'en', 'auto'])
const looks = new Set(['none', 'clean', 'film', 'sunset', 'warm', 'cool', 'fade', 'vivid'])
const stages: ICutStage[] = ['prepare', 'silence', 'speech', 'keywords', 'color', 'montage', 'final']

let mainWindow: BrowserWindow | null = null
let cutProcess: ChildProcess | null = null

function pipelinePath(): string {
  return path.join(path.resolve(import.meta.dirname, '../..'), 'pipeline', 'edit.py')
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

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1120,
    height: 860,
    minWidth: 960,
    minHeight: 640,
    title: 'Нарезка',
    backgroundColor: '#edeef0',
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
    typeof look === 'string' &&
    looks.has(look) &&
    (musicPath === null || typeof musicPath === 'string')
  )
}

function isCutRequest(value: unknown): value is ICutRequest {
  if (!value || typeof value !== 'object') return false
  const language = field(value, 'language')
  const previewSeconds = field(value, 'previewSeconds')
  const captionScale = field(value, 'captionScale')
  return (
    typeof field(value, 'inputPath') === 'string' &&
    typeof field(value, 'outputPath') === 'string' &&
    typeof field(value, 'cutSilence') === 'boolean' &&
    typeof field(value, 'minSilenceSeconds') === 'number' &&
    typeof field(value, 'captions') === 'boolean' &&
    typeof captionScale === 'number' &&
    captionScale >= 0.6 &&
    captionScale <= 1.8 &&
    typeof language === 'string' &&
    languages.has(language) &&
    (previewSeconds === null || (typeof previewSeconds === 'number' && previewSeconds > 0)) &&
    isEnhancements(field(value, 'enhancements'))
  )
}

function enhancementArgs(enhancements: ICutEnhancements): string[] {
  const args = ['--look', enhancements.look]
  if (enhancements.cleanAudio) args.push('--clean-audio')
  if (enhancements.autoColor) args.push('--auto-color')
  if (enhancements.zoomCuts && !enhancements.shotZoom) args.push('--zoom-cuts')
  if (enhancements.shotZoom) args.push('--shot-zoom', '--shot-zoom-min', String(enhancements.shotZoomMinSeconds))
  if (enhancements.keywords) args.push('--keywords')
  if (enhancements.musicPath) args.push('--music', enhancements.musicPath)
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
    const child = spawn(
      'python3',
      [
        script,
        '--input',
        request.inputPath,
        '--output',
        request.outputPath,
        '--language',
        request.language,
        ...(request.cutSilence ? ['--min-silence', String(request.minSilenceSeconds)] : []),
        ...(request.captions ? ['--caption-scale', String(request.captionScale)] : ['--no-captions']),
        ...enhancementArgs(request.enhancements),
        ...(request.previewSeconds ? ['--preview-seconds', String(request.previewSeconds)] : [])
      ],
      { detached: true, stdio: ['ignore', 'pipe', 'pipe'] }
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
      reject(error)
    })
    child.on('close', (code) => {
      cutProcess = null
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
    '.webm': 'video/webm'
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
