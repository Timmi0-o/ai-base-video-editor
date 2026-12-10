import type { ICutEnhancements, ICutRequest } from '../../../shared/i-cut'
import type { ICutPreset, ICutPresetSettings } from '@/utils/presets'

export interface IEditorSettings extends Omit<ICutPresetSettings, 'enhancements'> {
  enhancements: ICutEnhancements
  introTitle: string
  introSubtitle: string
}

export type IEditorSettingsPatch = Partial<Omit<IEditorSettings, 'enhancements'>>

export const DEFAULT_EDITOR_SETTINGS: IEditorSettings = {
  cutSilence: false,
  minSilenceSeconds: 0.5,
  captions: true,
  captionScale: 1,
  captionStyle: 'pill',
  captionLayout: 'line',
  captionAnimation: 'rise',
  captionPosition: 0.08,
  captionPositionVertical: 0.24,
  captionOffsetX: 0,
  captionAccentColor: '#4F46E5',
  captionActiveTextColor: '#FFFFFF',
  captionTextColor: '#FFFFFF',
  captionKeywordColor: '#FCD34D',
  aspect: 'original',
  frameFill: 'crop',
  cropX: 0,
  hook: false,
  hookStart: null,
  hookEnd: null,
  language: 'ru',
  introTitle: '',
  introSubtitle: '',
  enhancements: {
    cleanAudio: true,
    audioFade: true,
    autoColor: true,
    zoomCuts: true,
    shotZoom: false,
    shotZoomMinSeconds: 2,
    keywords: false,
    cutFillers: false,
    look: 'none',
    musicPath: null,
    musicVolume: 0.16
  }
}

export function applyPresetSettings(current: IEditorSettings, preset: ICutPreset): IEditorSettings {
  return {
    ...current,
    ...preset.settings,
    enhancements: { ...preset.settings.enhancements, musicPath: current.enhancements.musicPath }
  }
}

export function toPresetSettings(settings: IEditorSettings): ICutPresetSettings {
  const { introTitle: _introTitle, introSubtitle: _introSubtitle, enhancements, ...rest } = settings
  const { musicPath: _musicPath, ...presetEnhancements } = enhancements
  return { ...rest, enhancements: presetEnhancements }
}

export type ICutRequestSettings = Omit<
  ICutRequest,
  'inputPath' | 'outputPath' | 'previewSeconds' | 'clipStart' | 'clipEnd' | 'transcriptWords'
>

export function toCutRequestSettings(settings: IEditorSettings): ICutRequestSettings {
  const { captionPositionVertical, captionPosition, ...rest } = settings
  return {
    ...rest,
    captionPosition: settings.aspect === '9:16' ? captionPositionVertical : captionPosition,
    enhancements: { ...settings.enhancements, keywords: settings.captions && settings.enhancements.keywords }
  }
}
