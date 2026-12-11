export const videoKeys = {
  all: ['video'] as const,
  info: (inputPath: string) => [...videoKeys.all, 'info', inputPath] as const,
  silence: (inputPath: string) => [...videoKeys.all, 'silence', inputPath] as const
}