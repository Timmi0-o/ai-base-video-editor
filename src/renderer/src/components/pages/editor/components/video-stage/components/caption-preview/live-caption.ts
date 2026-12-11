import type { ITranscriptWord } from '../../../../../../../../../shared/i-cut'

// Те же пороги, что в src/captions/caption-lines.ts, чтобы фраза на превью
// совпадала с тем, что сгорит в ролик.
const MAX_GAP = 0.55
const MAX_SPAN = 4.4
const HOLD_AFTER = 0.5

export interface ILiveCaptionLine {
  start: number
  end: number
  words: ITranscriptWord[]
}

let measure: CanvasRenderingContext2D | null | undefined

function textWidth(text: string, fontSize: number): number {
  if (measure === undefined) measure = document.createElement('canvas').getContext('2d')
  if (!measure) return text.length * fontSize * 0.62
  measure.font = `800 ${fontSize}px Montserrat, sans-serif`
  return measure.measureText(text).width
}

export function buildLiveCaptionLines(
  words: ITranscriptWord[],
  fontSize: number,
  maxWidth: number
): ILiveCaptionLine[] {
  const visible = words.filter((word) => !word.deleted && word.text.trim())
  const groups: ITranscriptWord[][] = []
  let current: ITranscriptWord[] = []
  for (const word of visible) {
    const previous = current.at(-1)
    if (previous) {
      const gap = word.start - previous.end
      const span = word.end - current[0].start
      const candidate = [...current, word].map((item) => item.text).join(' ')
      if (gap > MAX_GAP || span > MAX_SPAN || textWidth(candidate, fontSize) > maxWidth) {
        groups.push(current)
        current = []
      }
    }
    current.push(word)
  }
  if (current.length) groups.push(current)

  return groups.map((group, index) => {
    const last = group[group.length - 1]
    const next = groups[index + 1]
    const end = next ? Math.min(next[0].start, last.end + HOLD_AFTER) : last.end + HOLD_AFTER
    return { start: group[0].start, end: Math.max(end, last.end), words: group }
  })
}

export function captionLineAt(lines: ILiveCaptionLine[], time: number): ILiveCaptionLine | null {
  let low = 0
  let high = lines.length - 1
  while (low <= high) {
    const mid = Math.floor((low + high) / 2)
    const line = lines[mid]
    if (time < line.start) high = mid - 1
    else if (time >= line.end) low = mid + 1
    else return line
  }
  return null
}

export function activeWordIndex(line: ILiveCaptionLine, time: number): number {
  let index = 0
  line.words.forEach((word, wordIndex) => {
    if (word.start <= time) index = wordIndex
  })
  return index
}

export function splitLiveCaptionWords(lines: ILiveCaptionLine[]): ILiveCaptionLine[] {
  return lines.flatMap((line) =>
    line.words.map((word, index) => {
      const next = line.words[index + 1]
      return {
        start: word.start,
        end: next ? next.start : line.end,
        words: [word]
      }
    })
  )
}
