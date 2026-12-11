import { spawn } from 'child_process'
import { existsSync } from 'fs'
import path from 'path'
import { app } from 'electron'

export function projectRoot(): string {
  return path.resolve(import.meta.dirname, '../..')
}

export function pipelineScript(name: string): string {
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

export function pythonBinary(): string {
  const fromEnv = process.env.CUTTER_PYTHON
  if (fromEnv && existsSync(fromEnv)) return fromEnv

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

export function commandEnv(): NodeJS.ProcessEnv {
  if (!app.isPackaged) return process.env
  const prefix = [
    '/Library/Frameworks/Python.framework/Versions/Current/bin',
    '/opt/homebrew/bin',
    '/usr/local/bin'
  ]
  return { ...process.env, PATH: [...prefix, process.env.PATH ?? ''].join(':') }
}

export function runPythonJson<T>(scriptName: string, args: string[], parse: (raw: unknown) => T | null): Promise<T> {
  const script = pipelineScript(scriptName)
  if (!existsSync(script)) return Promise.reject(new Error(`Не найден скрипт ${scriptName}`))
  return new Promise((resolve, reject) => {
    const child = spawn(pythonBinary(), [script, ...args], { env: commandEnv(), stdio: ['ignore', 'pipe', 'pipe'] })
    let stdout = ''
    let stderr = ''
    child.stdout.setEncoding('utf8')
    child.stderr.setEncoding('utf8')
    child.stdout.on('data', (chunk: string) => {
      stdout += chunk
    })
    child.stderr.on('data', (chunk: string) => {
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
