export interface ICutRequest {
  inputPath: string
  outputPath: string
  minSilenceSeconds: number
  language: 'ru' | 'en' | 'auto'
}

export interface ICutProgress {
  message: string
}
