import type { ICaptionLayout, ICaptionStyle } from '../shared/i-cut'

const WORD_LAYOUT_SCALE = 1.4

export interface ICaptionColors {
  accent: string
  activeText: string
  text: string
  keyword: string
}

export interface ICaptionWordState {
  isCurrent: boolean
  spoken: boolean
  emphasis: boolean
}

export interface ICaptionWordPaint {
  color: string
  textShadow: string | undefined
}

export function captionFontSize(base: number, scale: number, layout: ICaptionLayout): number {
  return Math.round(base * 0.046 * scale * (layout === 'word' ? WORD_LAYOUT_SCALE : 1))
}

export function captionText(text: string, style: ICaptionStyle): string {
  return style === 'caps' ? text.toLocaleUpperCase('ru-RU') : text
}

export function captionStroke(style: ICaptionStyle, fontSize: number): number {
  if (style !== 'outline' && style !== 'caps') return 0
  return Math.max(1.5, Math.round(fontSize * 0.14))
}

export function captionUpcomingOpacity(style: ICaptionStyle): number {
  return style === 'neon' ? 0.6 : 0.86
}

export function captionActiveScale(style: ICaptionStyle): number {
  return style === 'caps' ? 1.08 : 1
}

export function captionWordPaint(
  style: ICaptionStyle,
  state: ICaptionWordState,
  colors: ICaptionColors,
  fontSize: number
): ICaptionWordPaint {
  const em = (value: number) => `${(value * fontSize).toFixed(1)}px`
  const dark = `0 ${em(0.08)} ${em(0.36)} rgba(0, 0, 0, 0.92), 0 ${em(0.02)} ${em(0.08)} rgba(0, 0, 0, 0.95)`
  const plain = state.emphasis ? colors.keyword : colors.text

  if (style === 'pill') {
    return { color: state.isCurrent ? colors.activeText : plain, textShadow: undefined }
  }
  if (style === 'karaoke') {
    return { color: state.spoken ? colors.accent : plain, textShadow: dark }
  }
  if (style === 'neon') {
    return state.isCurrent
      ? {
          color: colors.accent,
          textShadow: `0 0 ${em(0.15)} ${colors.accent}, 0 0 ${em(0.45)} ${colors.accent}, 0 0 ${em(0.9)} ${colors.accent}AA`
        }
      : { color: plain, textShadow: `0 0 ${em(0.3)} ${colors.accent}66, 0 ${em(0.04)} ${em(0.16)} rgba(0, 0, 0, 0.6)` }
  }
  if (style === 'shadow') {
    return {
      color: state.isCurrent ? colors.accent : plain,
      textShadow: state.isCurrent ? `0 0 ${em(0.48)} ${colors.accent}99, ${dark}` : dark
    }
  }
  return {
    color: state.isCurrent ? colors.accent : plain,
    textShadow: `0 ${em(0.08)} ${em(0.28)} rgba(0, 0, 0, 0.72)`
  }
}
