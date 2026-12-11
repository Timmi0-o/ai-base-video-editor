import type { ICutAspect } from '../../../shared/i-cut'

export type IQueueStatus = 'pending' | 'running' | 'done' | 'error'

export interface IQueueItem {
  id: string
  inputPath: string
  outputPath: string
  status: IQueueStatus
  aspect?: ICutAspect
  captionPosition?: number
  error?: string
}
