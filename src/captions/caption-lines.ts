import { measureText } from '@remotion/layout-utils'
import type { ICaptionWord } from './i-captions'

export const CAPTION_FONT = 'Montserrat'
export const CAPTION_WEIGHT = 800

const MAX_GAP = 0.55
const MAX_SPAN = 4.4
const HOLD_AFTER = 0.5

export interface ICaptionBox {
  word: ICaptionWord
  left: number
  width: number
}

export interface ICaptionLine {
  start: number
  end: number
  width: number
  boxes: ICaptionBox[]
}

function textWidth(text: string, fontSize: number): number {
  return measureText({ text, fontFamily: CAPTION_FONT, fontSize, fontWeight: CAPTION_WEIGHT }).width
}

function layoutLine(words: ICaptionWord[], fontSize: number): Omit<ICaptionLine, 'start' | 'end'> {
  const space = textWidth('\u00a0', fontSize)
  const boxes: ICaptionBox[] = []
  let cursor = 0
  for (const word of words) {
    const width = textWidth(word.text, fontSize)
    boxes.push({ word, left: cursor, width })
    cursor += width + space
  }
  return { width: Math.max(0, cursor - space), boxes }
}

export function buildCaptionLines(
  words: ICaptionWord[],
  fontSize: number,
  maxWidth: number
): ICaptionLine[] {
  const groups: ICaptionWord[][] = []
  let current: ICaptionWord[] = []
  for (const word of words) {
    if (!word.text.trim()) continue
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
    return { start: group[0].start, end: Math.max(end, last.end), ...layoutLine(group, fontSize) }
  })
}

export function splitCaptionWords(lines: ICaptionLine[]): ICaptionLine[] {
  return lines.flatMap((line) =>
    line.boxes.map((box, index) => {
      const next = line.boxes[index + 1]
      return {
        start: box.word.start,
        end: next ? next.word.start : line.end,
        width: box.width,
        boxes: [{ ...box, left: 0 }]
      }
    })
  )
}
