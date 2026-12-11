import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { ICaptionAnimation, ICaptionLayout, ICaptionStyle, ITranscriptWord } from '../../../../../../../../../shared/i-cut'
import {
  captionActiveScale,
  captionFontSize,
  captionStroke,
  captionText,
  captionUpcomingOpacity,
  captionWordPaint
} from '../../../../../../../../../captions/caption-paint'
import { activeWordIndex, buildLiveCaptionLines, captionLineAt, splitLiveCaptionWords } from './live-caption'
import styles from './caption-preview.module.css'

const INDICATOR_EASE = 'left 0.22s cubic-bezier(0.22, 1, 0.36, 1), width 0.22s cubic-bezier(0.22, 1, 0.36, 1)'

interface ICaptionPreviewProps {
  width: number
  height: number
  captions: boolean
  scale: number
  style: ICaptionStyle
  layout: ICaptionLayout
  animation: ICaptionAnimation
  position: number
  offsetX: number
  accentColor: string
  activeTextColor: string
  textColor: string
  keywordColor: string
  showKeyword: boolean
  introTitle: string
  introSubtitle: string
  words: ITranscriptWord[] | null
  time: number
}

export function CaptionPreview({
  width,
  height,
  captions,
  scale,
  style,
  layout,
  animation,
  position,
  offsetX,
  accentColor,
  activeTextColor,
  textColor,
  keywordColor,
  showKeyword,
  introTitle,
  introSubtitle,
  words,
  time
}: ICaptionPreviewProps) {
  const [fontReady, setFontReady] = useState(false)
  useEffect(() => {
    let cancelled = false
    void document.fonts.load('800 16px Montserrat').then(() => {
      if (!cancelled) setFontReady(true)
    })
    return () => {
      cancelled = true
    }
  }, [])

  const base = height > 0 && width > 0 ? Math.min(width, height) : 0
  const fontSize = Math.max(8, captionFontSize(base, scale, layout))
  const maxWidth = Math.min(width * 0.82, fontSize * 26)
  const lines = useMemo(() => {
    if (!words || fontSize <= 0) return []
    const grouped = buildLiveCaptionLines(words, fontSize, maxWidth)
    return layout === 'word' ? splitLiveCaptionWords(grouped) : grouped
  }, [words, fontSize, maxWidth, fontReady, layout])
  const line = words ? captionLineAt(lines, time) : null
  const activeIndex = line ? activeWordIndex(line, time) : 0
  const captionRef = useRef<HTMLDivElement>(null)
  const thumbRef = useRef<HTMLSpanElement>(null)
  const thumbLine = useRef<number | null>(null)
  const isPill = style === 'pill'
  const colors = { accent: accentColor, activeText: activeTextColor, text: textColor, keyword: keywordColor }

  useLayoutEffect(() => {
    const caption = captionRef.current
    const thumb = thumbRef.current
    if (!caption || !thumb || !isPill || !line) return
    const word = caption.querySelector<HTMLElement>(`[data-caption-index="${activeIndex}"]`)
    if (!word) return
    const lineChanged = thumbLine.current !== line.start
    thumbLine.current = line.start
    const padX = Math.max(4, fontSize * 0.2)
    thumb.style.transition = lineChanged ? 'none' : INDICATOR_EASE
    thumb.style.left = `${word.offsetLeft - padX}px`
    thumb.style.width = `${word.offsetWidth + padX * 2}px`
    thumb.style.opacity = '1'
    if (lineChanged) void thumb.offsetWidth
  }, [activeIndex, fontSize, isPill, line])

  if (height <= 0 || width <= 0) return null
  const introTitleSize = Math.max(9, Math.round(base * 0.036))
  const introSubSize = Math.max(7, Math.round(base * 0.022))
  const strokeWidth = captionStroke(style, fontSize)
  const isOutlineStroke = strokeWidth > 0
  const sampleActive = captionWordPaint(style, { isCurrent: true, spoken: true, emphasis: false }, colors, fontSize)
  const sampleKeyword = captionWordPaint(
    style,
    { isCurrent: false, spoken: true, emphasis: showKeyword },
    colors,
    fontSize
  )
  const samplePill = isPill
    ? { background: accentColor, color: activeTextColor, boxShadow: `0 4px 16px ${accentColor}88` }
    : { color: sampleActive.color, textShadow: sampleActive.textShadow }

  return (
    <>
      {introTitle.trim() ? (
        <div
          className={styles.intro}
          style={{
            top: Math.round(base * 0.045),
            left: Math.round(base * 0.045),
            padding: `${Math.round(introTitleSize * 0.45)}px ${Math.round(introTitleSize * 0.65)}px`,
            borderRadius: Math.round(introTitleSize * 0.45),
            gap: Math.round(introTitleSize * 0.45)
          }}
        >
          <span
            className={styles.introBar}
            style={{ width: Math.max(3, Math.round(introTitleSize * 0.14)), background: accentColor }}
          />
          <span className={styles.introText}>
            <span className={styles.introTitle} style={{ fontSize: introTitleSize }}>
              {introTitle}
            </span>
            {introSubtitle.trim() ? (
              <span className={styles.introSubtitle} style={{ fontSize: introSubSize }}>
                {introSubtitle}
              </span>
            ) : null}
          </span>
        </div>
      ) : null}

      {captions && (!words || line) ? (
        <div
          ref={captionRef}
          className={styles.caption}
          data-style={style}
          data-layout={layout}
          data-animation={animation}
          key={line ? `${line.start}-${layout}-${animation}-${style}` : `sample-${layout}-${animation}-${style}`}
          style={{
            bottom: `${position * 100}%`,
            left: `calc(50% + ${offsetX * 100}%)`,
            fontSize,
            color: textColor,
            WebkitTextStroke: isOutlineStroke ? `${strokeWidth}px rgba(0, 0, 0, 0.92)` : undefined,
            paintOrder: isOutlineStroke ? 'stroke fill' : undefined
          }}
        >
          {line && isPill ? (
            <span
              ref={thumbRef}
              className={styles.thumb}
              style={{ background: accentColor, boxShadow: `0 4px 16px ${accentColor}88` }}
            />
          ) : null}
          {line ? (
            line.words.map((word, index) => {
              const isCurrent = index === activeIndex
              const spoken = word.start <= time
              if (layout === 'reveal' && !spoken) return null
              const upcoming = index > activeIndex
              const paint = captionWordPaint(style, { isCurrent, spoken, emphasis: false }, colors, fontSize)
              const activeScale = captionActiveScale(style)
              return (
                <Fragment key={word.id}>
                  {index > 0 && layout !== 'word' ? <span className={styles.gap}>{'\u00a0'}</span> : null}
                  <span
                    className={styles.captionWord}
                    data-caption-index={index}
                    data-style={style}
                    data-upcoming={upcoming}
                    data-current={isCurrent}
                    data-animation={layout === 'reveal' && animation !== 'none' ? animation : undefined}
                    style={{
                      color: paint.color,
                      textShadow: paint.textShadow,
                      opacity: upcoming ? captionUpcomingOpacity(style) : 1,
                      transform: isCurrent && activeScale !== 1 ? `scale(${activeScale})` : undefined
                    }}
                  >
                    {captionText(word.text, style)}
                  </span>
                </Fragment>
              )
            })
          ) : layout === 'word' ? (
            <span className={styles.active} data-style={style} style={samplePill}>
              {captionText('приду', style)}
            </span>
          ) : (
            <>
              <span className={styles.captionWord} data-upcoming={layout === 'reveal' || undefined}>
                {captionText('знаю, что', style)}
              </span>
              <span className={styles.gap}>{'\u00a0'}</span>
              <span className={styles.active} data-style={style} style={samplePill}>
                {captionText('приду', style)}
              </span>
              <span className={styles.gap}>{'\u00a0'}</span>
              <span className={styles.captionWord} style={{ color: sampleKeyword.color, textShadow: sampleKeyword.textShadow }}>
                {captionText('главное', style)}
              </span>
            </>
          )}
        </div>
      ) : null}
    </>
  )
}
