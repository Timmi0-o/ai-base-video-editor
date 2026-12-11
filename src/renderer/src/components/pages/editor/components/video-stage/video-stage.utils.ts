import type { ISilenceAnalysis } from '../../../../../../../shared/i-cut'

const MUSIC_FADE = 1.5
const VOICE_DUCK = 0.4

export function speechDuck(analysis: ISilenceAnalysis | null, time: number, minSilence: number): number {
  if (!analysis) return VOICE_DUCK
  const quiet = analysis.silences.some(([start, end]) => end - start >= minSilence && time >= start && time < end)
  return quiet ? 1 : VOICE_DUCK
}

export function musicFade(elapsed: number, total: number): number {
  const fadeIn = Math.min(1, elapsed / MUSIC_FADE)
  const fadeOut = total <= 0 ? 1 : Math.min(1, Math.max(0, total - elapsed) / MUSIC_FADE)
  return Math.min(fadeIn, fadeOut)
}

export function isTextEntry(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  if (target.isContentEditable) return true
  return target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement
}
