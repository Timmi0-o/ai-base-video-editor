export type ICutLook = 'none' | 'clean' | 'film' | 'sunset' | 'warm' | 'cool' | 'fade' | 'vivid'
export type ICaptionStyle = 'pill' | 'outline' | 'shadow' | 'caps' | 'karaoke' | 'neon'
export type ICaptionLayout = 'line' | 'reveal' | 'word'
export type ICaptionAnimation = 'rise' | 'fade' | 'zoom' | 'bounce' | 'slide' | 'none'
export type ICutAspect = 'original' | '9:16'
export type IFrameFill = 'crop' | 'blur'

export interface ICutEnhancements {
  cleanAudio: boolean
  autoColor: boolean
  zoomCuts: boolean
  shotZoom: boolean
  shotZoomMinSeconds: number
  keywords: boolean
  cutFillers: boolean
  look: ICutLook
  musicPath: string | null
  musicVolume: number
  audioFade: boolean
}

export interface ITranscriptWord {
  id: number
  text: string
  start: number
  end: number
  filler?: boolean
  deleted?: boolean
}

export interface ICutRequest {
  inputPath: string
  outputPath: string
  cutSilence: boolean
  minSilenceSeconds: number
  captions: boolean
  captionScale: number
  captionStyle: ICaptionStyle
  captionLayout: ICaptionLayout
  captionAnimation: ICaptionAnimation
  captionPosition: number
  captionOffsetX: number
  captionAccentColor: string
  captionActiveTextColor: string
  captionTextColor: string
  captionKeywordColor: string
  aspect: ICutAspect
  frameFill: IFrameFill
  cropX: number
  hook: boolean
  hookStart: number | null
  hookEnd: number | null
  introTitle: string
  introSubtitle: string
  language: 'ru' | 'en' | 'auto'
  enhancements: ICutEnhancements
  previewSeconds: number | null
  clipStart?: number | null
  clipEnd?: number | null
  transcriptWords?: ITranscriptWord[] | null
}

export interface IYouTubeChapter {
  time: number
  title: string
}

export interface IClipSuggestion {
  title: string
  reason: string
  start: number
  end: number
}

export interface IVideoInsights {
  description: string
  chapters: IYouTubeChapter[]
  clips: IClipSuggestion[]
}

export type ICutStage = 'prepare' | 'silence' | 'speech' | 'keywords' | 'color' | 'montage' | 'final'

export interface ICutProgress {
  message: string
  stage: ICutStage | null
  fraction: number | null
}

export interface IVideoInfo {
  exists: boolean
  duration: number | null
  width: number | null
  height: number | null
  thumbnailPath: string | null
}

export interface ISilenceAnalysis {
  duration: number
  silences: [number, number][]
}
