import { useQuery } from '@tanstack/react-query'
import { videoKeys } from '@/services/video/video-keys'

export const useVideoInfo = (inputPath: string | null) =>
  useQuery({
    queryKey: videoKeys.info(inputPath ?? ''),
    queryFn: () => window.cut.videoInfo(inputPath!),
    enabled: Boolean(inputPath && window.cut?.videoInfo)
  })