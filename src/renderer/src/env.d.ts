import type { ICutProgress, ICutRequest } from '../../shared/i-cut'

export interface ICutApi {
  selectVideo: () => Promise<string | null>
  selectMusic: () => Promise<string | null>
  selectOutput: (suggestedPath: string) => Promise<string | null>
  start: (request: ICutRequest) => Promise<void>
  cancel: () => Promise<void>
  reveal: (filePath: string) => Promise<void>
  onProgress: (handler: (progress: ICutProgress) => void) => void
}

declare global {
  interface Window {
    cut: ICutApi
  }
}

export {}
