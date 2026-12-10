import type { ICaptionStyle } from '../../../../shared/i-cut'
import styles from './caption-preview.module.css'

interface ICaptionPreviewProps {
  width: number
  height: number
  captions: boolean
  scale: number
  style: ICaptionStyle
  position: number
  accentColor: string
  keywordColor: string
  showKeyword: boolean
  introTitle: string
  introSubtitle: string
}

export function CaptionPreview({
  width,
  height,
  captions,
  scale,
  style,
  position,
  accentColor,
  keywordColor,
  showKeyword,
  introTitle,
  introSubtitle
}: ICaptionPreviewProps) {
  if (height <= 0 || width <= 0) return null
  const base = Math.min(width, height)
  const fontSize = Math.max(8, Math.round(base * 0.046 * scale))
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
    ? { background: accentColor, boxShadow: `0 4px 16px ${accentColor}88` }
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

      {captions ? (
        <div
          className={styles.caption}
          data-style={style}
          style={{
            bottom: `${position * 100}%`,
            fontSize,
            WebkitTextStroke: isOutline ? `${strokeWidth}px rgba(0, 0, 0, 0.92)` : undefined,
            paintOrder: isOutline ? 'stroke fill' : undefined,
            textShadow
          }}
        >
          <span>знаю, что </span>
          <span className={styles.active} data-style={style} style={activeStyle}>
            приду
          </span>
          <span> </span>
          <span style={{ color: showKeyword ? keywordColor : '#ffffff' }}>главное</span>
        </div>
      ) : null}
    </>
  )
}
