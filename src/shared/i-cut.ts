export type ICutLook = 'none' | 'clean' | 'film' | 'sunset' | 'warm' | 'cool' | 'fade' | 'vivid'

export interface ICutEnhancements {
  cleanAudio: boolean
  autoColor: boolean
  zoomCuts: boolean
  shotZoom: boolean
  shotZoomMinSeconds: number
  keywords: boolean
  look: ICutLook
  musicPath: string | null
}

export interface ICutRequest {
  inputPath: string
  outputPath: string
  cutSilence: boolean
  minSilenceSeconds: number
  captions: boolean
  captionScale: number
  language: 'ru' | 'en' | 'auto'
  enhancements: ICutEnhancements
  previewSeconds: number | null
}

export type ICutStage = 'prepare' | 'silence' | 'speech' | 'keywords' | 'color' | 'montage' | 'final'

export interface ICutProgress {
  message: string
  stage: ICutStage | null
  fraction: number | null
}
