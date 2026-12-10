import type {
  ICaptionAnimation,
  ICaptionLayout,
  ICaptionStyle,
  ICutAspect,
  IFrameFill,
  ICutEnhancements
} from '../../../shared/i-cut'

export interface ICutPresetSettings {
  cutSilence: boolean
  minSilenceSeconds: number
  captions: boolean
  captionScale: number
  captionStyle: ICaptionStyle
  captionLayout: ICaptionLayout
  captionAnimation: ICaptionAnimation
  captionPosition: number
  captionPositionVertical: number
  captionOffsetX: number
  aspect: ICutAspect
  frameFill: IFrameFill
  cropX: number
  hook: boolean
  hookStart: number | null
  hookEnd: number | null
  captionAccentColor: string
  captionActiveTextColor: string
  captionTextColor: string
  captionKeywordColor: string
  language: 'ru' | 'en' | 'auto'
  enhancements: Omit<ICutEnhancements, 'musicPath'>
}

export interface ICutPreset {
  id: string
  name: string
  builtin?: boolean
  settings: ICutPresetSettings
}

const STORAGE_KEY = 'cutter:presets:v1'

export const BUILTIN_PRESETS: ICutPreset[] = [
  {
    id: 'builtin-youtube',
    name: 'YouTube 16:9',
    builtin: true,
    settings: {
      cutSilence: true,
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
      enhancements: {
        cleanAudio: true,
        audioFade: true,
        autoColor: true,
        zoomCuts: false,
        shotZoom: true,
        shotZoomMinSeconds: 2,
        cutFillers: false,
        keywords: false,
        look: 'clean',
        musicVolume: 0.16
      }
    }
  },
  {
    id: 'builtin-shorts',
    name: 'Shorts / Reels 9:16',
    builtin: true,
    settings: {
      cutSilence: true,
      minSilenceSeconds: 0.4,
      captions: true,
      captionScale: 1.1,
      captionStyle: 'caps',
      captionLayout: 'word',
      captionAnimation: 'bounce',
      captionPosition: 0.24,
      captionPositionVertical: 0.24,
      captionOffsetX: 0,
      captionAccentColor: '#FACC15',
      captionActiveTextColor: '#FFFFFF',
      captionTextColor: '#FFFFFF',
      captionKeywordColor: '#38BDF8',
      aspect: '9:16',
      frameFill: 'blur',
      cropX: 0,
      hook: true,
      hookStart: null,
      hookEnd: null,
      language: 'ru',
      enhancements: {
        cleanAudio: true,
        audioFade: true,
        autoColor: true,
        zoomCuts: true,
        shotZoom: false,
        shotZoomMinSeconds: 2,
        cutFillers: true,
        keywords: false,
        look: 'vivid',
        musicVolume: 0.18
      }
    }
  },
  {
    id: 'builtin-fast',
    name: 'Быстро без субтитров',
    builtin: true,
    settings: {
      cutSilence: true,
      minSilenceSeconds: 0.5,
      captions: false,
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
      enhancements: {
        cleanAudio: true,
        audioFade: true,
        autoColor: true,
        zoomCuts: true,
        shotZoom: false,
        shotZoomMinSeconds: 2,
        cutFillers: false,
        keywords: false,
        look: 'none',
        musicVolume: 0.16
      }
    }
  }
]

function isPresetItem(value: unknown): value is ICutPreset {
  if (!value || typeof value !== 'object') return false
  return (
    typeof Reflect.get(value, 'id') === 'string' &&
    typeof Reflect.get(value, 'name') === 'string' &&
    Boolean(Reflect.get(value, 'settings')) &&
    typeof Reflect.get(value, 'settings') === 'object'
  )
}

export function loadCustomPresets(): ICutPreset[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter(isPresetItem)
  } catch {
    return []
  }
}

export function saveCustomPresets(presets: ICutPreset[]): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(presets))
  } catch {
    // ignore storage quota errors
  }
}
