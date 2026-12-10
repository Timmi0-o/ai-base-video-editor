import { useEffect, useState } from 'react'
import { loadFont } from '@remotion/fonts'
import {
  AbsoluteFill,
  continueRender,
  delayRender,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig
} from 'remotion'
import { CAPTION_FONT, CAPTION_WEIGHT } from '../caption-lines'
import type { IIntroProps } from '../i-captions'

const ENTER_SPRING = { damping: 16, stiffness: 150, mass: 0.9 }
const EXIT_SECONDS = 0.45

function useIntroFont(): boolean {
  const [ready, setReady] = useState(false)
  const [handle] = useState(() => delayRender('Шрифт титра'))
  useEffect(() => {
    loadFont({
      family: CAPTION_FONT,
      url: staticFile('Montserrat-ExtraBold.ttf'),
      weight: String(CAPTION_WEIGHT)
    }).then(() => {
      setReady(true)
      continueRender(handle)
    })
  }, [handle])
  return ready
}

export function IntroOverlay({
  title,
  subtitle,
  videoWidth,
  videoHeight,
  durationInSeconds,
  accentColor = '#4F46E5'
}: IIntroProps) {
  const ready = useIntroFont()
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  if (!ready || !title.trim()) return null

  const base = Math.min(videoWidth, videoHeight)
  const titleSize = Math.round(base * 0.036)
  const subSize = Math.round(base * 0.022)
  const pad = Math.round(base * 0.045)
  const time = frame / fps

  const enter = spring({ frame, fps, config: ENTER_SPRING })
  const exit = interpolate(time, [Math.max(0.2, durationInSeconds - EXIT_SECONDS), durationInSeconds], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp'
  })
  const opacity = Math.min(interpolate(enter, [0, 0.5], [0, 1], { extrapolateRight: 'clamp' }), 1 - exit)
  const shiftX = interpolate(enter, [0, 1], [-titleSize * 1.4, 0]) - exit * titleSize * 0.6

  return (
    <AbsoluteFill style={{ justifyContent: 'flex-start', alignItems: 'flex-start', padding: pad }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'stretch',
          gap: Math.round(titleSize * 0.45),
          maxWidth: Math.round(videoWidth * 0.8),
          padding: `${Math.round(titleSize * 0.45)}px ${Math.round(titleSize * 0.65)}px`,
          borderRadius: Math.round(titleSize * 0.45),
          background: 'rgba(12, 13, 15, 0.78)',
          boxShadow: '0 12px 32px rgba(0, 0, 0, 0.38)',
          opacity,
          transform: `translateX(${shiftX}px)`
        }}
      >
        <div
          style={{
            width: Math.max(4, Math.round(titleSize * 0.14)),
            borderRadius: 999,
            background: accentColor,
            flexShrink: 0
          }}
        />
        <div style={{ display: 'flex', flexDirection: 'column', gap: Math.round(titleSize * 0.16) }}>
          <span
            style={{
              fontFamily: CAPTION_FONT,
              fontWeight: CAPTION_WEIGHT,
              fontSize: titleSize,
              lineHeight: 1.15,
              color: '#ffffff'
            }}
          >
            {title}
          </span>
          {subtitle.trim() ? (
            <span
              style={{
                fontFamily: CAPTION_FONT,
                fontWeight: CAPTION_WEIGHT,
                fontSize: subSize,
                lineHeight: 1.25,
                color: 'rgba(255, 255, 255, 0.78)'
              }}
            >
              {subtitle}
            </span>
          ) : null}
        </div>
      </div>
    </AbsoluteFill>
  )
}
