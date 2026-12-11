import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react'
import type { ICutEnhancements, ITranscriptWord, IVideoInsights } from '../../../../../../shared/i-cut'
import { useSilenceAnalysis } from '@/hooks/video/use-silence-analysis'
import { useVideoInfo } from '@/hooks/video/use-video-info'
import {
  DEFAULT_EDITOR_SETTINGS,
  toPresetSettings,
  type IEditorSettings,
  type IEditorSettingsPatch
} from '@/utils/editor-settings'
import { hookWindow } from '@/utils/preview-edit'
import { readSavedProject, type ISavedProject } from '@/utils/project-store'
import { loadCustomPresets, saveCustomPresets, type ICutPreset } from '@/utils/presets'
import { errorMessage } from '../editor.utils'
import { useTranscriptHistory } from './use-transcript-history'

interface IUseEditorSessionParams {
  inputPath: string
  outputPathProp: string
  resetRunRef: MutableRefObject<() => void>
}

export function useEditorSession({ inputPath, outputPathProp, resetRunRef }: IUseEditorSessionParams) {
  const [outputOverride, setOutputOverride] = useState<string | null>(null)
  const outputPath = outputOverride ?? outputPathProp
  const [settings, setSettings] = useState<IEditorSettings>(DEFAULT_EDITOR_SETTINGS)
  const [projectPath, setProjectPath] = useState<string | null>(null)
  const [customPresets, setCustomPresets] = useState<ICutPreset[]>(() => loadCustomPresets())
  const [insights, setInsights] = useState<IVideoInsights | null>(null)
  const [loadingInsights, setLoadingInsights] = useState(false)
  const [insightsError, setInsightsError] = useState('')
  const [coverPreset, setCoverPreset] = useState('clean')
  const [coverTitle, setCoverTitle] = useState('')
  const [coverPath, setCoverPath] = useState<string | null>(null)
  const [coverLoading, setCoverLoading] = useState(false)
  const [coverError, setCoverError] = useState('')
  const [transcribing, setTranscribing] = useState(false)
  const [transcriptError, setTranscriptError] = useState('')

  const videoRef = useRef<HTMLVideoElement>(null)
  const currentTimeRef = useRef(0)
  const [currentTime, setCurrentTime] = useState(0)
  const playingRef = useRef(false)
  const [playing, setPlaying] = useState(false)

  const { data: videoInfo = null } = useVideoInfo(inputPath)
  const { data: silenceAnalysis = null, isLoading: analyzingSilence } = useSilenceAnalysis(inputPath)
  const transcript = useTranscriptHistory()

  useEffect(() => {
    playingRef.current = playing
  }, [playing])

  const handleTimeChange = useCallback((seconds: number) => {
    currentTimeRef.current = seconds
    const minDelta = playingRef.current ? 0.15 : 0.03
    setCurrentTime((prev) => (Math.abs(prev - seconds) < minDelta ? prev : seconds))
  }, [])

  const seekVideo = useCallback((seconds: number) => {
    const video = videoRef.current
    if (!video) return
    video.currentTime = seconds
    currentTimeRef.current = seconds
    setCurrentTime(seconds)
  }, [])

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      setProjectPath(null)
      setOutputOverride(null)
      setCurrentTime(0)
      setTranscriptError('')
      setInsightsError('')
      setCoverPath(null)
      setCoverError('')
      setCoverLoading(false)
      resetRunRef.current()
      const saved = window.cut?.loadProject ? await window.cut.loadProject(inputPath) : null
      if (cancelled) return
      const restored = readSavedProject(saved)
      if (restored) {
        setSettings(restored.settings)
        transcript.resetHistory(restored.transcriptWords)
        setInsights(restored.insights)
      } else {
        transcript.resetHistory(null)
        setInsights(null)
      }
      setProjectPath(inputPath)
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [inputPath, outputPathProp, resetRunRef, transcript.resetHistory])

  useEffect(() => {
    if (!projectPath || projectPath !== inputPath || !outputPath || !window.cut?.saveProject) return
    const payload: ISavedProject = {
      version: 1,
      settings,
      transcriptWords: transcript.transcriptWords,
      insights,
      outputPath
    }
    const handle = window.setTimeout(() => {
      void window.cut.saveProject(projectPath, payload)
    }, 400)
    return () => window.clearTimeout(handle)
  }, [projectPath, inputPath, outputPath, settings, transcript.transcriptWords, insights])

  const hookRange = useMemo(() => {
    if (!settings.hook) return null
    return hookWindow(transcript.transcriptWords, videoInfo?.duration ?? 0, settings.hookStart, settings.hookEnd)
  }, [settings.hook, settings.hookStart, settings.hookEnd, transcript.transcriptWords, videoInfo])

  const updateSettings = useCallback((patch: IEditorSettingsPatch) => {
    setSettings((current) => ({ ...current, ...patch }))
  }, [])

  const updateEnhancements = useCallback(
    (patch: Partial<ICutEnhancements>) => {
      setSettings((current) => {
        const { cutFillers } = patch
        if (cutFillers !== undefined && cutFillers !== current.enhancements.cutFillers && transcript.transcriptRef.current) {
          transcript.rememberWords(
            transcript.transcriptRef.current.map((word) => (word.filler ? { ...word, deleted: cutFillers } : word))
          )
        }
        return { ...current, enhancements: { ...current.enhancements, ...patch } }
      })
    },
    [transcript.rememberWords, transcript.transcriptRef]
  )

  const savePreset = (name: string) => {
    const updated = [...customPresets, { id: `custom-${Date.now()}`, name, settings: toPresetSettings(settings) }]
    setCustomPresets(updated)
    saveCustomPresets(updated)
  }

  const deletePreset = (id: string) => {
    const updated = customPresets.filter((item) => item.id !== id)
    setCustomPresets(updated)
    saveCustomPresets(updated)
  }

  const chooseOutput = async () => {
    if (!window.cut || !outputPath) return
    const nextPath = await window.cut.selectOutput(outputPath)
    if (nextPath) setOutputOverride(nextPath)
  }

  const runTranscribe = async () => {
    if (!window.cut?.transcribe || !inputPath) return
    setTranscribing(true)
    setTranscriptError('')
    try {
      const words = await window.cut.transcribe(inputPath, settings.language)
      transcript.rememberWords(
        settings.enhancements.cutFillers ? words.map((word) => (word.filler ? { ...word, deleted: true } : word)) : words
      )
    } catch (caught) {
      setTranscriptError(errorMessage(caught))
    } finally {
      setTranscribing(false)
    }
  }

  const runInsights = async () => {
    if (!window.cut?.insights || !inputPath) return
    setLoadingInsights(true)
    setInsightsError('')
    try {
      setInsights(await window.cut.insights(inputPath, settings.language))
    } catch (caught) {
      setInsightsError(errorMessage(caught))
    } finally {
      setLoadingInsights(false)
    }
  }

  const runCover = async () => {
    if (!inputPath) return
    if (!window.cut?.poster) {
      setCoverError('Генерация обложки доступна в приложении')
      return
    }
    setCoverLoading(true)
    setCoverError('')
    try {
      const result = await window.cut.poster(inputPath, coverPreset, coverTitle.trim(), currentTimeRef.current)
      setCoverPath(result.path)
    } catch (caught) {
      setCoverError(errorMessage(caught))
    } finally {
      setCoverLoading(false)
    }
  }

  const chooseMusic = useCallback(() => {
    void (async () => {
      if (!window.cut) return
      const musicPath = await window.cut.selectMusic()
      if (musicPath) updateEnhancements({ musicPath })
    })()
  }, [updateEnhancements])

  return {
    outputPath,
    settings,
    setSettings,
    projectPath,
    setProjectPath,
    customPresets,
    insights,
    setInsights,
    loadingInsights,
    insightsError,
    coverPreset,
    setCoverPreset,
    coverTitle,
    setCoverTitle,
    coverPath,
    coverLoading,
    coverError,
    transcribing,
    transcriptError,
    videoRef,
    currentTime,
    playing,
    setPlaying,
    videoInfo,
    silenceAnalysis,
    analyzingSilence,
    transcriptWords: transcript.transcriptWords,
    canUndo: transcript.canUndo,
    rememberWords: transcript.rememberWords,
    undoWords: transcript.undoWords,
    hookRange,
    updateSettings,
    updateEnhancements,
    savePreset,
    deletePreset,
    chooseOutput,
    runTranscribe,
    runInsights,
    runCover,
    chooseMusic,
    handleTimeChange,
    seekVideo
  }
}
