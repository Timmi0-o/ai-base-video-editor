import { Composition } from 'remotion'
import { CaptionOverlay } from './caption-overlay'
import { IntroOverlay } from './intro-overlay'
import type { ICaptionsProps, IIntroProps } from './i-captions'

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
  fontScale: 1,
  style: 'pill',
  layout: 'line',
  animation: 'rise',
  accentColor: '#4F46E5',
  activeTextColor: '#FFFFFF',
  textColor: '#FFFFFF',
  keywordColor: '#FCD34D',
  alignX: 0
}

const defaultIntroProps: IIntroProps = {
  title: 'Заголовок ролика',
  subtitle: 'Подзаголовок',
  videoWidth: 1920,
  videoHeight: 1080,
  fps: 30,
  durationInSeconds: 3.5,
  accentColor: '#4F46E5'
}

function evenSize(value: number): number {
  return Math.max(2, Math.round(value / 2) * 2)
}

export function CaptionsRoot() {
  return (
    <>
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
      <Composition
        id="intro"
        component={IntroOverlay}
        defaultProps={defaultIntroProps}
        width={1920}
        height={324}
        fps={30}
        durationInFrames={105}
        calculateMetadata={({ props }) => ({
          width: evenSize(props.videoWidth),
          height: evenSize(props.videoHeight * 0.3),
          fps: props.fps,
          durationInFrames: Math.max(1, Math.ceil(props.durationInSeconds * props.fps))
        })}
      />
    </>
  )
}
