import type { ICutProgress, ICutStage, IVideoInfo } from '../../../../../shared/i-cut'
import type { IEditorSettings } from '@/utils/editor-settings'
import { formatDuration } from '@/utils/format-time'

export const PREVIEW_SECONDS = 60

export type IPhase = 'idle' | 'running' | 'done' | 'error'

export const emptyProgress: ICutProgress = { message: '', stage: null, fraction: null }

export function runStages(settings: IEditorSettings, hasTranscript: boolean): ICutStage[] {
  const { enhancements } = settings
  const stages: ICutStage[] = ['prepare']
  if (settings.cutSilence) stages.push('silence')
  if ((settings.captions || enhancements.cutFillers || settings.hook) && !hasTranscript) stages.push('speech')
  if (settings.captions && enhancements.keywords) stages.push('keywords')
  if (enhancements.autoColor || enhancements.look !== 'none') stages.push('color')
  stages.push('montage', 'final')
  return stages
}

export function errorMessage(caught: unknown): string {
  if (!(caught instanceof Error)) return 'Не удалось собрать ролик'
  return caught.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
}

export function videoMeta(info: IVideoInfo | null): string {
  if (!info?.exists) return ''
  const parts: string[] = []
  if (info.duration) parts.push(formatDuration(info.duration))
  if (info.width && info.height) parts.push(`${info.width}×${info.height}`)
  return parts.join(' · ')
}
