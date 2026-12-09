import { spawn, type ChildProcess } from 'child_process'
import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron'
import { existsSync } from 'fs'
import path from 'path'
import type { ICutProgress, ICutRequest } from '../shared/i-cut'

const languages = new Set(['ru', 'en', 'auto'])

let mainWindow: BrowserWindow | null = null
let cutProcess: ChildProcess | null = null

function pipelinePath(): string {
  return path.join(path.resolve(import.meta.dirname, '../..'), 'pipeline', 'edit.py')
}

function sendProgress(message: string): void {
  const progress: ICutProgress = { message }
  mainWindow?.webContents.send('cut:progress', progress)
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
    width: 760,
    height: 680,
    minWidth: 640,
    minHeight: 560,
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

function isCutRequest(value: unknown): value is ICutRequest {
  if (!value || typeof value !== 'object') return false
  const request = value as Record<string, unknown>
  return (
    typeof request.inputPath === 'string' &&
    typeof request.outputPath === 'string' &&
    typeof request.minSilenceSeconds === 'number' &&
    typeof request.language === 'string' &&
    languages.has(request.language)
  )
}

function runCut(request: ICutRequest): Promise<void> {
  const script = pipelinePath()
  if (!existsSync(script)) {
    return Promise.reject(new Error('Не найден скрипт нарезки'))
  }
  if (!existsSync(request.inputPath)) {
    return Promise.reject(new Error('Видео не найдено'))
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
        '--min-silence',
        String(request.minSilenceSeconds),
        '--language',
        request.language
      ],
      { detached: true, stdio: ['ignore', 'pipe', 'pipe'] }
    )
    cutProcess = child

    let errorText = ''
    child.stdout?.setEncoding('utf8')
    child.stderr?.setEncoding('utf8')

    let stdoutBuffer = ''
    child.stdout?.on('data', (chunk: string) => {
      stdoutBuffer += chunk
      const lines = stdoutBuffer.split('\n')
      stdoutBuffer = lines.pop() ?? ''
      for (const line of lines) {
        if (line.startsWith('STATUS\t')) sendProgress(line.slice('STATUS\t'.length))
        if (line.startsWith('ERROR\t')) errorText = line.slice('ERROR\t'.length)
      }
    })
    child.stderr?.on('data', (chunk: string) => {
      errorText = chunk.trim() || errorText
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
      reject(new Error(errorText || 'Не удалось собрать ролик'))
    })
  })
}

app.whenReady().then(() => {
  ipcMain.handle('cut:select-video', async () => {
    const result = await dialog.showOpenDialog({
      title: 'Выбери видео',
      properties: ['openFile'],
      filters: [{ name: 'Видео', extensions: ['mp4', 'mov', 'mkv', 'webm', 'm4v'] }]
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
