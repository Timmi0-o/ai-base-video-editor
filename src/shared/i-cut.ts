export type ICutLook = 'none' | 'film' | 'warm' | 'cool'

export interface ICutEnhancements {
  cleanAudio: boolean
  autoColor: boolean
  zoomCuts: boolean
  keywords: boolean
  look: ICutLook
  musicPath: string | null
}

export interface ICutRequest {
  inputPath: string
  outputPath: string
  minSilenceSeconds: number
  language: 'ru' | 'en' | 'auto'
  enhancements: ICutEnhancements
}

export type ICutStage =
  | 'prepare'
  | 'silence'
  | 'speech'
  | 'keywords'
  | 'captions'
  | 'color'
  | 'montage'
  | 'final'

export interface ICutProgress {
  message: string
  stage: ICutStage | null
  fraction: number | null
}
