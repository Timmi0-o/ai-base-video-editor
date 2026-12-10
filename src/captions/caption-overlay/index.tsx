import { useEffect, useMemo, useState } from 'react'
import { loadFont } from '@remotion/fonts'
import {
  AbsoluteFill,
  continueRender,
  delayRender,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig
} from 'remotion'
import { buildCaptionLines, CAPTION_FONT, CAPTION_WEIGHT, type ICaptionLine } from '../caption-lines'
import type { ICaptionsProps } from '../i-captions'

const INDICATOR_SPRING = { damping: 13, stiffness: 210, mass: 0.7 }
const POP_SPRING = { damping: 9, stiffness: 260, mass: 0.6 }
const ENTER_SPRING = { damping: 15, stiffness: 170, mass: 0.8 }
const EXIT_SECONDS = 0.14
const DEFAULT_ACCENT = '#4F46E5'
const DEFAULT_TEXT = '#FFFFFF'
const DEFAULT_KEYWORD = '#FCD34D'

function useCaptionFont(): boolean {
  const [ready, setReady] = useState(false)
  const [handle] = useState(() => delayRender('Шрифт субтитров'))
  useEffect(() => {
    loadFont({
      family: CAPTION_FONT,
      url: staticFile('Montserrat-ExtraBold.ttf'),
      weight: String(CAPTION_WEIGHT)
    }).then(() => {
      setReady(true)
      continueRender(handle)
    })
  }, [handle])
  return ready
}

function activeIndex(line: ICaptionLine, time: number): number {
  let index = 0
  line.boxes.forEach((box, boxIndex) => {
    if (box.word.start <= time) index = boxIndex
  })
  return index
}

export function CaptionOverlay({
  words,
  videoWidth,
  videoHeight,
  fontScale,
  style = 'pill',
  accentColor = DEFAULT_ACCENT,
  activeTextColor = DEFAULT_TEXT,
  textColor = DEFAULT_TEXT,
  keywordColor = DEFAULT_KEYWORD
}: ICaptionsProps) {
  const ready = useCaptionFont()
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const base = Math.min(videoWidth, videoHeight)
  const fontSize = Math.round(base * 0.046 * fontScale)
  const padX = fontSize * 0.42
  const padY = fontSize * 0.24
  const inset = Math.max(4, fontSize * 0.1)
  const safeBottom = Math.round(videoHeight * 0.03)

  const lines = useMemo(
    () => (ready ? buildCaptionLines(words, fontSize, Math.min(videoWidth * 0.82, fontSize * 26)) : []),
    [ready, words, fontSize, videoWidth]
  )

  const time = frame / fps
  const line = lines.find((item) => item.start <= time && time < item.end)
  if (!line) return null

  const current = activeIndex(line, time)
  const box = line.boxes[current]
  const previous = current > 0 ? line.boxes[current - 1] : null
  const lineHeight = fontSize * 1.2
  const thumbHeight = lineHeight + padY * 2 - inset * 2
  const trackWidth = line.width + padX * 2 + inset * 2
  const trackHeight = lineHeight + padY * 2

  const enter = spring({ frame: frame - line.start * fps, fps, config: ENTER_SPRING })
  const exit = interpolate(time, [line.end - EXIT_SECONDS, line.end], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp'
  })
  const lineOpacity = Math.min(interpolate(enter, [0, 0.6], [0, 1], { extrapolateRight: 'clamp' }), 1 - exit)
  const lineShift = interpolate(enter, [0, 1], [fontSize * 0.55, 0]) - exit * fontSize * 0.3
  const lineScale = interpolate(enter, [0, 1], [0.9, 1]) - exit * 0.04
  const lineBlur = Math.max(0, interpolate(enter, [0, 1], [10, 0])) + exit * 6

  const move = spring({ frame: frame - box.word.start * fps, fps, config: INDICATOR_SPRING })
  const fromLeft = previous ? previous.left : box.left
  const fromWidth = previous ? previous.width : box.width * 0.6
  const thumbLeft = interpolate(move, [0, 1], [fromLeft, box.left])
  const thumbWidth = interpolate(move, [0, 1], [fromWidth, box.width])
  const stretch = 1 + Math.sin(Math.min(1, move) * Math.PI) * 0.08
  const thumbOpacity = previous ? 1 : interpolate(move, [0, 0.5], [0, 1], { extrapolateRight: 'clamp' })
  const pop = spring({ frame: frame - box.word.start * fps, fps, config: POP_SPRING })
  const popScale = interpolate(pop, [0, 1], [style === 'pill' ? 0.92 : 1.12, 1])

  const isPill = style === 'pill'
  const isOutline = style === 'outline'
  const strokeWidth = Math.max(3, Math.round(fontSize * 0.14))

  return (
    <AbsoluteFill style={{ justifyContent: 'flex-end', alignItems: 'center' }}>
      <div
        style={{
          position: 'relative',
          marginBottom: safeBottom,
          width: trackWidth,
          height: trackHeight,
          borderRadius: isPill ? trackHeight / 2 : 0,
          background: isPill ? 'rgba(12, 13, 15, 0.74)' : 'transparent',
          boxShadow: isPill ? '0 10px 30px rgba(0, 0, 0, 0.35)' : undefined,
          opacity: lineOpacity,
          transform: `translateY(${lineShift}px) scale(${lineScale})`,
          filter: lineBlur > 0.05 ? `blur(${lineBlur}px)` : undefined
        }}
      >
        {isPill ? (
          <div
            style={{
              position: 'absolute',
              left: inset + thumbLeft,
              top: inset,
              width: thumbWidth + padX * 2,
              height: thumbHeight,
              borderRadius: thumbHeight / 2,
              background: accentColor,
              boxShadow: `0 6px 22px ${accentColor}88`,
              opacity: thumbOpacity,
              transform: `scaleY(${1 / stretch}) scaleX(${stretch})`
            }}
          />
        ) : null}
        {line.boxes.map((item, index) => {
          const isCurrent = index === current
          const wordColor = isCurrent
            ? isPill
              ? activeTextColor
              : accentColor
            : item.word.emphasis
              ? keywordColor
              : textColor

          const textShadow = isOutline
            ? '0 4px 14px rgba(0, 0, 0, 0.72)'
            : style === 'shadow'
              ? isCurrent
                ? `0 0 24px ${accentColor}99, 0 4px 18px rgba(0, 0, 0, 0.92), 0 1px 4px rgba(0, 0, 0, 0.95)`
                : '0 4px 18px rgba(0, 0, 0, 0.92), 0 1px 4px rgba(0, 0, 0, 0.95)'
              : undefined

          return (
            <span
              key={`${item.word.start}-${index}`}
              style={{
                position: 'absolute',
                left: inset + padX + item.left,
                top: inset,
                lineHeight: `${thumbHeight}px`,
                height: thumbHeight,
                fontFamily: CAPTION_FONT,
                fontWeight: CAPTION_WEIGHT,
                fontSize,
                whiteSpace: 'pre',
                color: wordColor,
                WebkitTextStroke: isOutline ? `${strokeWidth}px rgba(0, 0, 0, 0.92)` : undefined,
                paintOrder: isOutline ? 'stroke fill' : undefined,
                textShadow,
                opacity: index > current ? 0.86 : 1,
                transform: isCurrent ? `scale(${popScale})` : undefined,
                transformOrigin: '50% 60%'
              }}
            >
              {item.word.text}
            </span>
          )
        })}
      </div>
    </AbsoluteFill>
  )
}
