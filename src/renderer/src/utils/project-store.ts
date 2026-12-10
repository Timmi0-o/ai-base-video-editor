import type {
  ICaptionAnimation,
  ICaptionLayout,
  ICaptionStyle,
  IClipSuggestion,
  ICutAspect,
  ICutLook,
  IFrameFill,
  ITranscriptWord,
  IVideoInsights,
  IYouTubeChapter
} from '../../../shared/i-cut'
import { DEFAULT_EDITOR_SETTINGS, type IEditorSettings } from '@/utils/editor-settings'

export interface ISavedProject {
  version: 1
  settings: IEditorSettings
  transcriptWords: ITranscriptWord[] | null
  insights: IVideoInsights | null
  outputPath: string | null
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object'
}

function captionStyle(value: unknown): ICaptionStyle {
  if (
    value === 'pill' ||
    value === 'outline' ||
    value === 'shadow' ||
    value === 'caps' ||
    value === 'karaoke' ||
    value === 'neon'
  ) {
    return value
  }
  return DEFAULT_EDITOR_SETTINGS.captionStyle
}

function captionLayout(value: unknown): ICaptionLayout {
  if (value === 'line' || value === 'reveal' || value === 'word') return value
  return DEFAULT_EDITOR_SETTINGS.captionLayout
}

function captionAnimation(value: unknown): ICaptionAnimation {
  if (value === 'rise' || value === 'fade' || value === 'zoom' || value === 'bounce' || value === 'slide' || value === 'none') {
    return value
  }
  return DEFAULT_EDITOR_SETTINGS.captionAnimation
}

function aspect(value: unknown): ICutAspect {
  if (value === 'original' || value === '9:16') return value
  return DEFAULT_EDITOR_SETTINGS.aspect
}

function frameFill(value: unknown): IFrameFill {
  if (value === 'crop' || value === 'blur') return value
  return DEFAULT_EDITOR_SETTINGS.frameFill
}

function look(value: unknown): ICutLook {
  if (
    value === 'none' ||
    value === 'clean' ||
    value === 'film' ||
    value === 'sunset' ||
    value === 'warm' ||
    value === 'cool' ||
    value === 'fade' ||
    value === 'vivid'
  ) {
    return value
  }
  return DEFAULT_EDITOR_SETTINGS.enhancements.look
}

function language(value: unknown): IEditorSettings['language'] {
  if (value === 'ru' || value === 'en' || value === 'auto') return value
  return DEFAULT_EDITOR_SETTINGS.language
}

function numberIn(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== 'number' || value < min || value > max) return fallback
  return value
}

function readSettings(raw: Record<string, unknown>): IEditorSettings {
  const base = DEFAULT_EDITOR_SETTINGS
  const extras = isRecord(raw.enhancements) ? raw.enhancements : {}
  const musicPath = extras.musicPath
  return {
    cutSilence: typeof raw.cutSilence === 'boolean' ? raw.cutSilence : base.cutSilence,
    minSilenceSeconds: numberIn(raw.minSilenceSeconds, base.minSilenceSeconds, 0.2, 3),
    captions: typeof raw.captions === 'boolean' ? raw.captions : base.captions,
    captionScale: numberIn(raw.captionScale, base.captionScale, 0.6, 1.8),
    captionStyle: captionStyle(raw.captionStyle),
    captionLayout: captionLayout(raw.captionLayout),
    captionAnimation: captionAnimation(raw.captionAnimation),
    captionPosition: numberIn(raw.captionPosition, base.captionPosition, 0.04, 0.55),
    captionPositionVertical: numberIn(raw.captionPositionVertical, base.captionPositionVertical, 0.04, 0.55),
    captionOffsetX: numberIn(raw.captionOffsetX, base.captionOffsetX, -0.4, 0.4),
    captionAccentColor: typeof raw.captionAccentColor === 'string' ? raw.captionAccentColor : base.captionAccentColor,
    captionActiveTextColor:
      typeof raw.captionActiveTextColor === 'string' ? raw.captionActiveTextColor : base.captionActiveTextColor,
    captionTextColor: typeof raw.captionTextColor === 'string' ? raw.captionTextColor : base.captionTextColor,
    captionKeywordColor: typeof raw.captionKeywordColor === 'string' ? raw.captionKeywordColor : base.captionKeywordColor,
    aspect: aspect(raw.aspect),
    frameFill: frameFill(raw.frameFill),
    cropX: numberIn(raw.cropX, base.cropX, -1, 1),
    hook: typeof raw.hook === 'boolean' ? raw.hook : base.hook,
    hookStart: typeof raw.hookStart === 'number' ? raw.hookStart : null,
    hookEnd: typeof raw.hookEnd === 'number' && typeof raw.hookStart === 'number' ? raw.hookEnd : null,
    language: language(raw.language),
    introTitle: typeof raw.introTitle === 'string' ? raw.introTitle.slice(0, 80) : '',
    introSubtitle: typeof raw.introSubtitle === 'string' ? raw.introSubtitle.slice(0, 120) : '',
    enhancements: {
      cleanAudio: typeof extras.cleanAudio === 'boolean' ? extras.cleanAudio : base.enhancements.cleanAudio,
      autoColor: typeof extras.autoColor === 'boolean' ? extras.autoColor : base.enhancements.autoColor,
      zoomCuts: typeof extras.zoomCuts === 'boolean' ? extras.zoomCuts : base.enhancements.zoomCuts,
      shotZoom: typeof extras.shotZoom === 'boolean' ? extras.shotZoom : base.enhancements.shotZoom,
      shotZoomMinSeconds: numberIn(extras.shotZoomMinSeconds, base.enhancements.shotZoomMinSeconds, 1, 8),
      keywords: typeof extras.keywords === 'boolean' ? extras.keywords : base.enhancements.keywords,
      cutFillers: typeof extras.cutFillers === 'boolean' ? extras.cutFillers : base.enhancements.cutFillers,
      look: look(extras.look),
      musicPath: typeof musicPath === 'string' ? musicPath : null,
      musicVolume: numberIn(extras.musicVolume, base.enhancements.musicVolume, 0.02, 0.6),
      audioFade: typeof extras.audioFade === 'boolean' ? extras.audioFade : base.enhancements.audioFade
    }
  }
}

function readWords(value: unknown): ITranscriptWord[] | null {
  if (!Array.isArray(value)) return null
  const words: ITranscriptWord[] = []
  for (const item of value) {
    if (!isRecord(item)) continue
    const { id, text, start, end, filler, deleted } = item
    if (typeof id === 'number' && typeof text === 'string' && typeof start === 'number' && typeof end === 'number') {
      words.push({ id, text, start, end, filler: Boolean(filler), deleted: Boolean(deleted) })
    }
  }
  return words
}

function readInsights(value: unknown): IVideoInsights | null {
  if (!isRecord(value) || typeof value.description !== 'string' || !Array.isArray(value.chapters) || !Array.isArray(value.clips)) {
    return null
  }
  const chapters: IYouTubeChapter[] = []
  for (const item of value.chapters) {
    if (!isRecord(item) || typeof item.time !== 'number' || typeof item.title !== 'string') continue
    chapters.push({ time: item.time, title: item.title })
  }
  const clips: IClipSuggestion[] = []
  for (const item of value.clips) {
    if (!isRecord(item)) continue
    const { title, reason, start, end } = item
    if (typeof title === 'string' && typeof reason === 'string' && typeof start === 'number' && typeof end === 'number') {
      clips.push({ title, reason, start, end })
    }
  }
  return { description: value.description, chapters, clips }
}

export function readSavedProject(raw: unknown): ISavedProject | null {
  if (!isRecord(raw) || raw.version !== 1 || !isRecord(raw.settings)) return null
  const outputPath = raw.outputPath
  return {
    version: 1,
    settings: readSettings(raw.settings),
    transcriptWords: readWords(raw.transcriptWords),
    insights: readInsights(raw.insights),
    outputPath: typeof outputPath === 'string' ? outputPath : null
  }
}
