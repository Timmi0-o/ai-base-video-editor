import { ffprobeBin } from './binaries'
import { runChecked } from './run'

export interface IProbeInfo {
  duration: number
  width: number
  height: number
  hasAudio: boolean
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object'
}

export async function probe(filePath: string): Promise<IProbeInfo> {
  const result = await runChecked(ffprobeBin, [
    '-v',
    'error',
    '-show_entries',
    'format=duration:stream=codec_type,width,height',
    '-of',
    'json',
    filePath
  ])
  const payload: unknown = JSON.parse(result.stdout)
  if (!isRecord(payload) || !isRecord(payload.format) || !Array.isArray(payload.streams)) {
    throw new Error('ffprobe вернул пустой ответ')
  }
  const duration = Number(payload.format.duration)
  if (!Number.isFinite(duration)) throw new Error('У видео нет длительности')
  const video = payload.streams.find((stream) => isRecord(stream) && stream.codec_type === 'video')
  const width = isRecord(video) ? Number(video.width) : 0
  const height = isRecord(video) ? Number(video.height) : 0
  const hasAudio = payload.streams.some((stream) => isRecord(stream) && stream.codec_type === 'audio')
  return {
    duration,
    width: Number.isFinite(width) ? width : 0,
    height: Number.isFinite(height) ? height : 0,
    hasAudio
  }
}
