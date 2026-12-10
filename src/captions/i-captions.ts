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
}
