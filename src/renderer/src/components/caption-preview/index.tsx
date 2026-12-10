import { Fragment, useEffect, useMemo, useState } from 'react'
import type { ICaptionStyle, ITranscriptWord } from '../../../../shared/i-cut'
import { activeWordIndex, buildLiveCaptionLines, captionLineAt } from './live-caption'
import styles from './caption-preview.module.css'

interface ICaptionPreviewProps {
  width: number
  height: number
  captions: boolean
  scale: number
  style: ICaptionStyle
  position: number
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
  position,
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
  const fontSize = Math.max(8, Math.round(base * 0.046 * scale))
  const maxWidth = Math.min(width * 0.82, fontSize * 26)
  const lines = useMemo(
    () => (words && fontSize > 0 ? buildLiveCaptionLines(words, fontSize, maxWidth) : []),
    [words, fontSize, maxWidth, fontReady]
  )
  const line = words ? captionLineAt(lines, time) : null
  const activeIndex = line ? activeWordIndex(line, time) : 0

  if (height <= 0 || width <= 0) return null
  const introTitleSize = Math.max(9, Math.round(base * 0.036))
  const introSubSize = Math.max(7, Math.round(base * 0.022))
  const isPill = style === 'pill'
  const isOutline = style === 'outline'
  const strokeWidth = Math.max(1.5, Math.round(fontSize * 0.14))

  const textShadow = isOutline
    ? '0 2px 8px rgba(0, 0, 0, 0.72)'
    : style === 'shadow'
      ? '0 2px 12px rgba(0, 0, 0, 0.92), 0 1px 3px rgba(0, 0, 0, 0.95)'
      : undefined

  const activeStyle = isPill
    ? { background: accentColor, color: activeTextColor, boxShadow: `0 4px 16px ${accentColor}88` }
    : {
        color: accentColor,
        textShadow:
          style === 'shadow'
            ? `0 0 16px ${accentColor}99, 0 2px 12px rgba(0, 0, 0, 0.92), 0 1px 3px rgba(0, 0, 0, 0.95)`
            : textShadow
      }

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
          className={styles.caption}
          data-style={style}
          style={{
            bottom: `${position * 100}%`,
            fontSize,
            color: textColor,
            WebkitTextStroke: isOutline ? `${strokeWidth}px rgba(0, 0, 0, 0.92)` : undefined,
            paintOrder: isOutline ? 'stroke fill' : undefined,
            textShadow
          }}
        >
          {line ? (
            line.words.map((word, index) => (
              <Fragment key={word.id}>
                {index > 0 ? <span className={styles.gap}>{'\u00a0'}</span> : null}
                <span
                  className={index === activeIndex ? styles.active : index > activeIndex ? styles.upcoming : undefined}
                  data-style={style}
                  style={index === activeIndex ? activeStyle : undefined}
                >
                  {word.text}
                </span>
              </Fragment>
            ))
          ) : (
            <>
              <span>знаю, что </span>
              <span className={styles.active} data-style={style} style={activeStyle}>
                приду
              </span>
              <span> </span>
              <span style={{ color: showKeyword ? keywordColor : textColor }}>главное</span>
            </>
          )}
        </div>
      ) : null}
    </>
  )
}
