import type { ICaptionAnimation, ICaptionLayout, ICaptionStyle } from '../shared/i-cut'

export interface ICaptionWord {
  text: string
  start: number
  end: number
  emphasis?: boolean
}

export interface ICaptionsProps extends Record<string, unknown> {
  words: ICaptionWord[]
  videoWidth: number
  videoHeight: number
  fps: number
  durationInSeconds: number
  fontScale: number
  style: ICaptionStyle
  layout: ICaptionLayout
  animation: ICaptionAnimation
  accentColor: string
  activeTextColor: string
  textColor: string
  keywordColor: string
  alignX?: number
}

export interface IIntroProps extends Record<string, unknown> {
  title: string
  subtitle: string
  videoWidth: number
  videoHeight: number
  fps: number
  durationInSeconds: number
  accentColor: string
}
