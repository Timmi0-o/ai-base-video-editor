import { contextBridge, ipcRenderer, webUtils } from 'electron'
import type {
  ICutProgress,
  ICutRequest,
  ISilenceAnalysis,
  ITranscriptWord,
  IVideoInfo,
  IVideoInsights
} from '../shared/i-cut'

contextBridge.exposeInMainWorld('cut', {
  selectVideo: (): Promise<string | null> => ipcRenderer.invoke('cut:select-video'),
  selectVideos: (): Promise<string[]> => ipcRenderer.invoke('cut:select-videos'),
  selectMusic: (): Promise<string | null> => ipcRenderer.invoke('cut:select-music'),
  selectOutput: (suggestedPath: string): Promise<string | null> =>
    ipcRenderer.invoke('cut:select-output', suggestedPath),
  videoInfo: (inputPath: string): Promise<IVideoInfo> => ipcRenderer.invoke('cut:video-info', inputPath),
  analyzeSilence: (inputPath: string): Promise<ISilenceAnalysis> =>
    ipcRenderer.invoke('cut:analyze-silence', inputPath),
  transcribe: (inputPath: string, language: 'ru' | 'en' | 'auto'): Promise<ITranscriptWord[]> =>
    ipcRenderer.invoke('cut:transcribe', inputPath, language),
  insights: (inputPath: string, language: 'ru' | 'en' | 'auto'): Promise<IVideoInsights> =>
    ipcRenderer.invoke('cut:insights', inputPath, language),
  start: (request: ICutRequest): Promise<void> => ipcRenderer.invoke('cut:start', request),
  cancel: (): Promise<void> => ipcRenderer.invoke('cut:cancel'),
  reveal: (filePath: string): Promise<void> => ipcRenderer.invoke('cut:reveal', filePath),
  loadProject: (inputPath: string): Promise<unknown> => ipcRenderer.invoke('cut:load-project', inputPath),
  saveProject: (inputPath: string, payload: unknown): Promise<void> =>
    ipcRenderer.invoke('cut:save-project', inputPath, payload),
  pathForFile: (file: File): string => webUtils.getPathForFile(file),
  poster: (inputPath: string, preset: string, title: string, time: number): Promise<{ path: string }> =>
    ipcRenderer.invoke('cut:poster', inputPath, preset, title, time),
  onProgress: (handler: (progress: ICutProgress) => void): void => {
    ipcRenderer.removeAllListeners('cut:progress')
    ipcRenderer.on('cut:progress', (_event, progress: ICutProgress) => {
      handler(progress)
    })
  }
})
