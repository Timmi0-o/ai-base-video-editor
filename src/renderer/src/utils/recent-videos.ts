export interface IRecentVideo {
  path: string
  openedAt: number
}

const STORAGE_KEY = 'cutter:recent:v1'
const MAX_RECENT = 12

function isRecentVideo(value: unknown): value is IRecentVideo {
  if (!value || typeof value !== 'object') return false
  return typeof Reflect.get(value, 'path') === 'string' && typeof Reflect.get(value, 'openedAt') === 'number'
}

export function loadRecentVideos(): IRecentVideo[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter(isRecentVideo).slice(0, MAX_RECENT)
  } catch {
    return []
  }
}

export function saveRecentVideos(items: IRecentVideo[]): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items.slice(0, MAX_RECENT)))
  } catch {
    // ignore storage quota errors
  }
}

export function withRecentVideo(items: IRecentVideo[], path: string): IRecentVideo[] {
  return [{ path, openedAt: Date.now() }, ...items.filter((item) => item.path !== path)].slice(0, MAX_RECENT)
}
