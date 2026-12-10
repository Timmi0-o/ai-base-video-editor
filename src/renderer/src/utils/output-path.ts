export function withSuffix(filePath: string, suffix: string, extension: string): string {
  const slash = Math.max(filePath.lastIndexOf('/'), filePath.lastIndexOf('\\'))
  const directory = slash >= 0 ? filePath.slice(0, slash) : ''
  const fileName = slash >= 0 ? filePath.slice(slash + 1) : filePath
  const dot = fileName.lastIndexOf('.')
  const stem = dot > 0 ? fileName.slice(0, dot) : fileName
  return `${directory}/${stem}${suffix}${extension}`
}