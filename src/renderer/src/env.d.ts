import type {
  ICutProgress,
  ICutRequest,
  ISilenceAnalysis,
  ITranscriptWord,
  IVideoInfo,
  IVideoInsights
} from '../../shared/i-cut'

export interface ICutApi {
  selectVideo: () => Promise<string | null>
  selectVideos: () => Promise<string[]>
  selectMusic: () => Promise<string | null>
  selectOutput: (suggestedPath: string) => Promise<string | null>
  videoInfo: (inputPath: string) => Promise<IVideoInfo>
  analyzeSilence: (inputPath: string) => Promise<ISilenceAnalysis>
  transcribe: (inputPath: string, language: 'ru' | 'en' | 'auto') => Promise<ITranscriptWord[]>
  insights: (inputPath: string, language: 'ru' | 'en' | 'auto') => Promise<IVideoInsights>
  start: (request: ICutRequest) => Promise<void>
  cancel: () => Promise<void>
  reveal: (filePath: string) => Promise<void>
  loadProject: (inputPath: string) => Promise<unknown>
  saveProject: (inputPath: string, payload: unknown) => Promise<void>
  pathForFile: (file: File) => string
  poster: (inputPath: string, preset: string, title: string, time: number) => Promise<{ path: string }>
  onProgress: (handler: (progress: ICutProgress) => void) => void
}

declare global {
  interface Window {
    cut: ICutApi
  }
}

export {}
