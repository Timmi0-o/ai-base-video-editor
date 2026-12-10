import type { ISilenceAnalysis, ITranscriptWord } from '../../../shared/i-cut'

// Те же пороги, что в pipeline/edit.py и pipeline/montage.py.
const PAD_PRE = 0.04
const PAD_POST = 0.06
const MIN_RAW = 0.28
const MIN_SEG = 0.34
const MERGE_GAP = 0.08
const CUT_PAD = 0.02
const CUT_MERGE = 0.06
const MIN_KEEP = 0.25
const ZOOM_SCALE = 1.1
const PUSH = 0.07
const FULL_PUSH_SECONDS = 1.6

export type IPreviewSpan = [number, number]

export function speechSegments(
  silences: [number, number][],
  duration: number,
  minSilenceSeconds: number
): IPreviewSpan[] {
  const active = silences.filter(([start, end]) => end - start >= minSilenceSeconds)
  let cursor = 0
  const raw: IPreviewSpan[] = []
  for (const [start, end] of active) {
    if (start - cursor >= MIN_RAW) raw.push([cursor, start])
    cursor = end
  }
  if (duration - cursor >= MIN_RAW) raw.push([cursor, duration])

  const padded: IPreviewSpan[] = []
  for (const [start, end] of raw) {
    let nextStart = Math.max(0, start - PAD_PRE)
    const nextEnd = Math.min(duration, end + PAD_POST)
    if (padded.length > 0 && nextStart < padded[padded.length - 1][1]) nextStart = padded[padded.length - 1][1]
    if (nextEnd - nextStart >= MIN_SEG) padded.push([nextStart, nextEnd])
  }

  const merged: IPreviewSpan[] = []
  for (const [start, end] of padded) {
    const previous = merged[merged.length - 1]
    if (previous && start <= previous[1] + MERGE_GAP) previous[1] = Math.max(previous[1], end)
    else merged.push([start, end])
  }
  return merged
}

function subtractRanges(segments: IPreviewSpan[], cuts: [number, number][]): IPreviewSpan[] {
  if (cuts.length === 0) return segments
  const merged: IPreviewSpan[] = []
  const sorted = cuts
    .filter(([start, end]) => end > start)
    .map(([start, end]): IPreviewSpan => [Math.max(0, start - CUT_PAD), end + CUT_PAD])
    .sort((left, right) => left[0] - right[0])
  for (const [start, end] of sorted) {
    const previous = merged[merged.length - 1]
    if (previous && start <= previous[1] + CUT_MERGE) previous[1] = Math.max(previous[1], end)
    else merged.push([start, end])
  }

  const kept: IPreviewSpan[] = []
  for (const [segStart, segEnd] of segments) {
    let cursor = segStart
    for (const [cutStart, cutEnd] of merged) {
      if (cutEnd <= cursor) continue
      if (cutStart >= segEnd) break
      if (cutStart - cursor >= MIN_KEEP) kept.push([cursor, cutStart])
      cursor = Math.max(cursor, cutEnd)
    }
    if (segEnd - cursor >= MIN_KEEP) kept.push([cursor, segEnd])
  }
  return kept
}

export function previewSegments(options: {
  duration: number
  analysis: ISilenceAnalysis | null
  cutSilence: boolean
  minSilenceSeconds: number
  words: ITranscriptWord[] | null
}): IPreviewSpan[] {
  const { duration, analysis, cutSilence, minSilenceSeconds, words } = options
  if (duration <= 0) return []
  const base =
    cutSilence && analysis && analysis.duration > 0
      ? speechSegments(analysis.silences, analysis.duration, minSilenceSeconds)
      : [[0, duration] as IPreviewSpan]
  const cuts = (words ?? [])
    .filter((word) => word.deleted && word.end > word.start)
    .map((word): [number, number] => [word.start, word.end])
  return subtractRanges(base, cuts)
}

export function snapToKept(time: number, segments: IPreviewSpan[]): number {
  if (segments.length === 0) return time
  for (const [start, end] of segments) {
    if (time < start) return start
    if (time <= end) return time
  }
  return segments[segments.length - 1][1]
}

export function hookWindow(
  words: ITranscriptWord[] | null,
  duration: number,
  explicitStart: number | null,
  explicitEnd: number | null
): IPreviewSpan | null {
  if (explicitStart !== null && explicitEnd !== null && explicitEnd - explicitStart >= 0.8) {
    const end = duration > 0 ? Math.min(duration, explicitEnd) : explicitEnd
    return [explicitStart, end]
  }
  if (!words || duration <= 0) return null
  const spoken = words.filter((word) => !word.deleted && word.text.trim() && word.end > word.start)
  if (spoken.length < 4) return null
  const later = spoken.filter((word) => word.start >= 8 && word.end <= duration - 3)
  const pool = later.length > 0 ? later : spoken
  let best: IPreviewSpan | null = null
  let bestScore = 0
  for (let index = 0; index < pool.length; index += 1) {
    const start = pool[index].start
    const chosen: ITranscriptWord[] = []
    for (let cursor = index; cursor < pool.length; cursor += 1) {
      const next = pool[cursor]
      if (next.start - start > 5.5) break
      const previous = chosen[chosen.length - 1]
      if (previous && next.start - previous.end > 0.8) break
      chosen.push(next)
      const span = next.end - start
      if (span < 2.2) continue
      const score = chosen.reduce((sum, word) => sum + word.text.trim().length, 0)
      if (score > bestScore) {
        bestScore = score
        best = [start, next.end]
      }
    }
  }
  return best
}

export function phraseAround(words: ITranscriptWord[], index: number): IPreviewSpan | null {
  const origin = words[index]
  if (!origin || origin.deleted || !origin.text.trim()) return null
  const spoken = words.filter((word) => !word.deleted && word.text.trim())
  const at = spoken.findIndex((word) => word.id === origin.id)
  if (at < 0) return null
  const chosen = [spoken[at]]
  for (const next of spoken.slice(at + 1)) {
    if (next.start - chosen[0].start > 5.5) break
    if (next.start - chosen[chosen.length - 1].end > 0.8) break
    chosen.push(next)
    if (chosen[chosen.length - 1].end - chosen[0].start >= 3.2) break
  }
  let cursor = at - 1
  while (cursor >= 0 && chosen[chosen.length - 1].end - chosen[0].start < 2.2) {
    const previous = spoken[cursor]
    if (chosen[0].start - previous.end > 0.8) break
    if (chosen[chosen.length - 1].end - previous.start > 5.5) break
    chosen.unshift(previous)
    cursor -= 1
  }
  const start = chosen[0].start
  const end = chosen[chosen.length - 1].end
  if (end - start < 0.8) return null
  return [start, end]
}

export function playbackElapsed(order: IPreviewSpan[], index: number, sourceTime: number): number {
  if (order.length === 0) return 0
  const at = Math.min(Math.max(0, index), order.length - 1)
  let elapsed = 0
  for (let cursor = 0; cursor < at; cursor += 1) {
    const span = order[cursor]
    elapsed += span[1] - span[0]
  }
  const span = order[at]
  if (!span) return elapsed
  const into = Math.min(Math.max(0, sourceTime - span[0]), span[1] - span[0])
  return elapsed + into
}

export function playbackOrder(segments: IPreviewSpan[], window: IPreviewSpan | null, minTotal: number): IPreviewSpan[] {
  if (!window || segments.length === 0) return segments
  const [start, end] = window
  const parts: IPreviewSpan[] = []
  for (const [segStart, segEnd] of segments) {
    const left = Math.max(segStart, start)
    const right = Math.min(segEnd, end)
    if (right - left >= 0.25) parts.push([left, right])
  }
  const total = parts.reduce((sum, [left, right]) => sum + (right - left), 0)
  if (total < minTotal) return segments
  return [...parts, ...segments]
}

export function previewZoom(
  segments: IPreviewSpan[],
  time: number,
  mode: 'none' | 'cuts' | 'shot',
  minSpan: number
): number {
  if (mode === 'none' || segments.length === 0) return 1
  let index = -1
  for (let cursor = 0; cursor < segments.length; cursor += 1) {
    const [start, end] = segments[cursor]
    const last = cursor === segments.length - 1
    if (time >= start && (time < end || (last && time <= end))) {
      index = cursor
      break
    }
  }
  if (index < 0) return 1
  if (mode === 'cuts') return index % 2 === 1 ? ZOOM_SCALE : 1
  const [start, end] = segments[index]
  const span = end - start
  if (span < minSpan) return 1
  const endZoom = 1 + PUSH * Math.min(1, span / FULL_PUSH_SECONDS)
  const progress = Math.max(0, Math.min(1, (time - start) / span))
  return 1 + (endZoom - 1) * progress
}
