import { useQuery } from '@tanstack/react-query'
import { videoKeys } from '@/hooks/video/video-keys'

export const useSilenceAnalysis = (inputPath: string | null) =>
  useQuery({
    queryKey: videoKeys.silence(inputPath ?? ''),
    queryFn: () => window.cut.analyzeSilence(inputPath!),
    enabled: Boolean(inputPath && window.cut?.analyzeSilence)
  })