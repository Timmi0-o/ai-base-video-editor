export function mediaSrc(filePath: string): string {
  return `media://local${encodeURI(filePath).replace(/#/g, '%23')}`
}
