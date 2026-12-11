import { createHash } from 'crypto'
import { mkdirSync, readFileSync, realpathSync, renameSync, statSync, writeFileSync } from 'fs'
import os from 'os'
import path from 'path'

type IPythonJson = null | boolean | number | string | bigint | IPythonJson[] | { [key: string]: IPythonJson }

function cacheRoot(): string {
  if (process.platform === 'darwin') return path.join(os.homedir(), 'Library', 'Caches', 'cutter')
  const xdg = process.env.XDG_CACHE_HOME
  if (xdg) return path.join(xdg, 'cutter')
  return path.join(os.homedir(), '.cache', 'cutter')
}

function pythonDumps(value: IPythonJson): string {
  if (value === null) return 'null'
  if (typeof value === 'boolean') return value ? 'true' : 'false'
  if (typeof value === 'bigint') return value.toString()
  if (typeof value === 'number') return JSON.stringify(value)
  if (typeof value === 'string') return JSON.stringify(value)
  if (Array.isArray(value)) return `[${value.map((item) => pythonDumps(item)).join(',')}]`
  const keys = Object.keys(value).sort()
  return `{${keys.map((key) => `${JSON.stringify(key)}:${pythonDumps(value[key])}`).join(',')}}`
}

export function digest(...parts: IPythonJson[]): string {
  return createHash('sha256').update(pythonDumps(parts)).digest('hex').slice(0, 32)
}

export function sourceIdentity(filePath: string): [string, bigint, bigint] {
  const resolved = realpathSync(filePath)
  const stat = statSync(resolved, { bigint: true })
  return [resolved, stat.size, stat.mtimeNs]
}

export function readCache(kind: string, key: string): unknown {
  try {
    return JSON.parse(readFileSync(path.join(cacheRoot(), kind, `${key}.json`), 'utf8'))
  } catch {
    return null
  }
}

export function writeCache(kind: string, key: string, value: unknown): void {
  const folder = path.join(cacheRoot(), kind)
  mkdirSync(folder, { recursive: true })
  const partial = path.join(folder, `${key}.partial`)
  writeFileSync(partial, JSON.stringify(value))
  renameSync(partial, path.join(folder, `${key}.json`))
}

export function cacheFile(kind: string, name: string): string {
  return path.join(cacheRoot(), kind, name)
}
