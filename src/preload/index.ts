import { contextBridge, ipcRenderer } from 'electron'
import type { ICutProgress, ICutRequest } from '../shared/i-cut'

contextBridge.exposeInMainWorld('cut', {
  selectVideo: (): Promise<string | null> => ipcRenderer.invoke('cut:select-video'),
  selectMusic: (): Promise<string | null> => ipcRenderer.invoke('cut:select-music'),
  selectOutput: (suggestedPath: string): Promise<string | null> =>
    ipcRenderer.invoke('cut:select-output', suggestedPath),
  start: (request: ICutRequest): Promise<void> => ipcRenderer.invoke('cut:start', request),
  cancel: (): Promise<void> => ipcRenderer.invoke('cut:cancel'),
  reveal: (filePath: string): Promise<void> => ipcRenderer.invoke('cut:reveal', filePath),
  onProgress: (handler: (progress: ICutProgress) => void): void => {
    ipcRenderer.removeAllListeners('cut:progress')
    ipcRenderer.on('cut:progress', (_event, progress: ICutProgress) => {
      handler(progress)
    })
  }
})
