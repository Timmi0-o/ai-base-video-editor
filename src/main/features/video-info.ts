import { existsSync, mkdirSync } from 'fs'
import path from 'path'
import type { IVideoInfo } from '../../shared/i-cut'
import { ffmpegBin } from '../ffmpeg/binaries'
import { cacheFile, digest, readCache, sourceIdentity, writeCache } from '../ffmpeg/cache'
import { probe } from '../ffmpeg/probe'
import { runCommand } from '../ffmpeg/run'

const THUMB_WIDTH = 480

function isInfo(value: unknown): value is { duration: number; width: number; height: number } {
  if (!value || typeof value !== 'object') return false
  const duration = Reflect.get(value, 'duration')
  const width = Reflect.get(value, 'width')
  const height = Reflect.get(value, 'height')
  return typeof duration === 'number' && typeof width === 'number' && typeof height === 'number'
}

export async function videoInfo(inputPath: string): Promise<IVideoInfo> {
  const key = digest('thumb', sourceIdentity(inputPath), THUMB_WIDTH)
  const thumbnailPath = cacheFile('thumbs', `${key}.jpg`)
  const cached = readCache('thumbs', key)
  if (isInfo(cached) && existsSync(thumbnailPath)) {
    return {
      exists: true,
      duration: cached.duration,
      width: cached.width > 0 ? cached.width : null,
      height: cached.height > 0 ? cached.height : null,
      thumbnailPath
    }
  }

  const info = await probe(inputPath)
  const at = Math.min(Math.max(info.duration * 0.1, 0.5), 5, Math.max(info.duration - 0.1, 0))
  mkdirSync(path.dirname(thumbnailPath), { recursive: true })
  const grabbed = await runCommand(ffmpegBin, [
    '-hide_banner',
    '-loglevel',
    'error',
    '-y',
    '-ss',
    at.toFixed(2),
    '-i',
    inputPath,
    '-frames:v',
    '1',
    '-vf',
    `scale=${THUMB_WIDTH}:-2`,
    '-q:v',
    '4',
    thumbnailPath
  ])
  const stored = { duration: info.duration, width: info.width, height: info.height }
  writeCache('thumbs', key, stored)
  const thumbReady = grabbed.code === 0 && existsSync(thumbnailPath)
  return {
    exists: true,
    duration: info.duration,
    width: info.width > 0 ? info.width : null,
    height: info.height > 0 ? info.height : null,
    thumbnailPath: thumbReady ? thumbnailPath : null
  }
}
