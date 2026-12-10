import { Composition } from 'remotion'
import { CaptionOverlay } from './caption-overlay'
import type { ICaptionsProps } from './i-captions'

const defaultProps: ICaptionsProps = {
  words: [
    { text: 'Субтитры', start: 0, end: 0.6 },
    { text: 'появятся', start: 0.6, end: 1.2 },
    { text: 'здесь', start: 1.2, end: 1.8 }
  ],
  videoWidth: 1920,
  videoHeight: 1080,
  fps: 30,
  durationInSeconds: 3,
  fontScale: 1
}

function evenSize(value: number): number {
  return Math.max(2, Math.round(value / 2) * 2)
}

export function CaptionsRoot() {
  return (
    <Composition
      id="captions"
      component={CaptionOverlay}
      defaultProps={defaultProps}
      width={1920}
      height={324}
      fps={30}
      durationInFrames={90}
      calculateMetadata={({ props }) => ({
        width: evenSize(props.videoWidth),
        height: evenSize(props.videoHeight * 0.3),
        fps: props.fps,
        durationInFrames: Math.max(1, Math.ceil(props.durationInSeconds * props.fps))
      })}
    />
  )
}
