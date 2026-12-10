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
import { buildCaptionLines, CAPTION_FONT, CAPTION_WEIGHT, splitCaptionWords, type ICaptionLine } from '../caption-lines'
import {
  captionActiveScale,
  captionFontSize,
  captionStroke,
  captionText,
  captionUpcomingOpacity,
  captionWordPaint
} from '../caption-paint'
import type { ICaptionsProps } from '../i-captions'
import { enterMotion, motionTransform, withExit } from './caption-motion'

const INDICATOR_SPRING = { damping: 13, stiffness: 210, mass: 0.7 }
const POP_SPRING = { damping: 9, stiffness: 260, mass: 0.6 }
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
  layout = 'line',
  animation = 'rise',
  accentColor = DEFAULT_ACCENT,
  activeTextColor = DEFAULT_TEXT,
  textColor = DEFAULT_TEXT,
  keywordColor = DEFAULT_KEYWORD,
  alignX = 0
}: ICaptionsProps) {
  const ready = useCaptionFont()
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const base = Math.min(videoWidth, videoHeight)
  const fontSize = captionFontSize(base, fontScale, layout)
  const padX = fontSize * 0.42
  const padY = fontSize * 0.24
  const inset = Math.max(4, fontSize * 0.1)
  const safeBottom = Math.round(videoHeight * 0.03)
  const colors = { accent: accentColor, activeText: activeTextColor, text: textColor, keyword: keywordColor }

  const lines = useMemo(() => {
    if (!ready) return []
    const grouped = buildCaptionLines(words, fontSize, Math.min(videoWidth * 0.82, fontSize * 26))
    return layout === 'word' ? splitCaptionWords(grouped) : grouped
  }, [ready, words, fontSize, videoWidth, layout])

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
  const isPill = style === 'pill'
  const strokeWidth = captionStroke(style, fontSize)
  const isOutlineStroke = strokeWidth > 0
  const upcomingOpacity = captionUpcomingOpacity(style)

  const lineEnter = enterMotion(animation, frame, line.start, fps)
  const motion = layout === 'reveal' ? withExit(STILL_WORD, time, line.end) : withExit(lineEnter, time, line.end)

  const move = spring({ frame: frame - box.word.start * fps, fps, config: INDICATOR_SPRING })
  const fromLeft = previous ? previous.left : box.left
  const fromWidth = previous ? previous.width : box.width * 0.6
  const thumbLeft = interpolate(move, [0, 1], [fromLeft, box.left])
  const thumbWidth = interpolate(move, [0, 1], [fromWidth, box.width])
  const stretch = 1 + Math.sin(Math.min(1, move) * Math.PI) * 0.08
  const thumbOpacity = previous ? 1 : interpolate(move, [0, 0.5], [0, 1], { extrapolateRight: 'clamp' })
  const pop = spring({ frame: frame - box.word.start * fps, fps, config: POP_SPRING })
  const popScale = interpolate(pop, [0, 1], [isPill ? 0.92 : 1.12, 1])

  return (
    <AbsoluteFill style={{ justifyContent: 'flex-end', alignItems: 'center' }}>
      <div style={{ transform: `translateX(${alignX * videoWidth}px)` }}>
      <div
        style={{
          position: 'relative',
          marginBottom: safeBottom,
          width: trackWidth,
          height: trackHeight,
          borderRadius: isPill ? trackHeight / 2 : 0,
          background: isPill ? 'rgba(12, 13, 15, 0.74)' : 'transparent',
          boxShadow: isPill ? '0 10px 30px rgba(0, 0, 0, 0.35)' : undefined,
          opacity: motion.opacity,
          transform: motionTransform(motion, fontSize),
          filter: motion.blur > 0.05 ? `blur(${motion.blur}px)` : undefined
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
          const spoken = item.word.start <= time
          const upcoming = layout === 'reveal' ? !spoken : index > current
          const paint = captionWordPaint(
            style,
            { isCurrent, spoken, emphasis: Boolean(item.word.emphasis) },
            colors,
            fontSize
          )
          const wordMotion =
            layout === 'reveal' ? withExit(enterMotion(animation, frame, item.word.start, fps), time, line.end) : STILL_WORD
          const currentScale = isCurrent ? popScale * captionActiveScale(style) : 1
          const opacity =
            layout === 'reveal' ? wordMotion.opacity : upcoming ? upcomingOpacity : 1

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
                color: paint.color,
                WebkitTextStroke: isOutlineStroke ? `${strokeWidth}px rgba(0, 0, 0, 0.92)` : undefined,
                paintOrder: isOutlineStroke ? 'stroke fill' : undefined,
                textShadow: paint.textShadow,
                opacity,
                transform:
                  layout === 'reveal'
                    ? motionTransform(wordMotion, fontSize, currentScale)
                    : isCurrent
                      ? `scale(${currentScale})`
                      : undefined,
                transformOrigin: '50% 60%'
              }}
            >
              {captionText(item.word.text, style)}
            </span>
          )
        })}
      </div>
      </div>
    </AbsoluteFill>
  )
}

const STILL_WORD = { opacity: 1, x: 0, y: 0, scale: 1, blur: 0 }
