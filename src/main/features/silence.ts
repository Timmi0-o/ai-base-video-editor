import type { ISilenceAnalysis } from '../../shared/i-cut'
import { ffmpegBin } from '../ffmpeg/binaries'
import { digest, readCache, sourceIdentity, writeCache } from '../ffmpeg/cache'
import { probe } from '../ffmpeg/probe'
import { runChecked } from '../ffmpeg/run'

const MIN_ANALYZE_SILENCE = 0.2
const SILENCE_PATTERN = /silence_end: ([0-9.]+) \| silence_duration: ([0-9.]+)/

function round3(value: number): number {
  return Math.round(value * 1000) / 1000
}

function isSilenceMap(value: unknown): value is ISilenceAnalysis {
  if (!value || typeof value !== 'object') return false
  const duration = Reflect.get(value, 'duration')
  const silences = Reflect.get(value, 'silences')
  if (typeof duration !== 'number' || !Array.isArray(silences)) return false
  return silences.every(
    (item) => Array.isArray(item) && typeof item[0] === 'number' && typeof item[1] === 'number'
  )
}

export async function analyzeSilence(inputPath: string): Promise<ISilenceAnalysis> {
  const info = await probe(inputPath)
  if (!info.hasAudio) return { duration: info.duration, silences: [] }

  const key = digest('silence-map', sourceIdentity(inputPath), MIN_ANALYZE_SILENCE)
  const cached = readCache('silence-map', key)
  if (isSilenceMap(cached)) return cached

  const result = await runChecked(ffmpegBin, [
    '-hide_banner',
    '-i',
    inputPath,
    '-vn',
    '-af',
    `silencedetect=noise=-35dB:d=${MIN_ANALYZE_SILENCE}`,
    '-f',
    'null',
    '-'
  ])
  const silences: [number, number][] = []
  for (const line of result.stderr.split('\n')) {
    const match = SILENCE_PATTERN.exec(line)
    if (!match) continue
    const end = Number(match[1])
    const length = Number(match[2])
    if (length < MIN_ANALYZE_SILENCE) continue
    silences.push([round3(Math.max(0, end - length)), round3(Math.min(info.duration, end))])
  }
  const analysis = { duration: round3(info.duration), silences }
  writeCache('silence-map', key, analysis)
  return analysis
}
