import { interpolate, spring } from 'remotion'
import type { ICaptionAnimation } from '../../shared/i-cut'

export interface ICaptionMotion {
  opacity: number
  x: number
  y: number
  scale: number
  blur: number
}

export const STILL: ICaptionMotion = { opacity: 1, x: 0, y: 0, scale: 1, blur: 0 }

const ENTER_SPRING = { damping: 15, stiffness: 170, mass: 0.8 }
const BOUNCE_SPRING = { damping: 7, stiffness: 230, mass: 0.6 }
const FADE_SECONDS = 0.28
const EXIT_SECONDS = 0.14

export function enterMotion(animation: ICaptionAnimation, frame: number, start: number, fps: number): ICaptionMotion {
  const local = frame - start * fps
  if (animation === 'none') return STILL
  if (animation === 'fade') {
    const t = interpolate(local / fps, [0, FADE_SECONDS], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
    return { ...STILL, opacity: t * (2 - t) }
  }
  if (animation === 'bounce') {
    const bounce = spring({ frame: local, fps, config: BOUNCE_SPRING })
    return {
      ...STILL,
      opacity: interpolate(bounce, [0, 0.35], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }),
      scale: interpolate(bounce, [0, 1], [0.3, 1])
    }
  }
  const enter = spring({ frame: local, fps, config: ENTER_SPRING })
  const opacity = interpolate(enter, [0, 0.6], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
  if (animation === 'zoom') {
    return { opacity, x: 0, y: 0, scale: interpolate(enter, [0, 1], [1.35, 1]), blur: Math.max(0, interpolate(enter, [0, 1], [6, 0])) }
  }
  if (animation === 'slide') {
    return { opacity, x: interpolate(enter, [0, 1], [-0.9, 0]), y: 0, scale: 1, blur: 0 }
  }
  return {
    opacity,
    x: 0,
    y: interpolate(enter, [0, 1], [0.55, 0]),
    scale: interpolate(enter, [0, 1], [0.9, 1]),
    blur: Math.max(0, interpolate(enter, [0, 1], [10, 0]))
  }
}

export function withExit(motion: ICaptionMotion, time: number, end: number): ICaptionMotion {
  const exit = interpolate(time, [end - EXIT_SECONDS, end], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
  return {
    opacity: Math.min(motion.opacity, 1 - exit),
    x: motion.x,
    y: motion.y - exit * 0.3,
    scale: motion.scale - exit * 0.04,
    blur: motion.blur + exit * 6
  }
}

export function motionTransform(motion: ICaptionMotion, fontSize: number, extraScale = 1): string {
  return `translate(${motion.x * fontSize}px, ${motion.y * fontSize}px) scale(${motion.scale * extraScale})`
}
