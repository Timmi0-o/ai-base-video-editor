import { existsSync } from 'fs'

function tool(name: string): string {
  const bundled = `/opt/homebrew/opt/ffmpeg-full/bin/${name}`
  if (existsSync(bundled)) return bundled
  return name
}

export const ffmpegBin = tool('ffmpeg')
export const ffprobeBin = tool('ffprobe')
