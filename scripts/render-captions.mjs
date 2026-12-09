import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { parseArgs } from 'node:util'
import { bundle } from '@remotion/bundler'
import { ensureBrowser, renderMedia, selectComposition } from '@remotion/renderer'

const root = path.resolve(import.meta.dirname, '..')
const { values } = parseArgs({
  options: {
    props: { type: 'string' },
    out: { type: 'string' },
    frames: { type: 'string' }
  }
})

if (!values.props || !values.out) {
  console.log('ERROR\tНе переданы пути для субтитров')
  process.exit(1)
}

function status(message) {
  console.log(`STATUS\t${message}`)
}

const inputProps = JSON.parse(await readFile(values.props, 'utf8'))

status('Готовлю движок субтитров')
let downloading = false
await ensureBrowser({
  onBrowserDownload: () => ({
    version: null,
    onProgress: ({ percent }) => {
      if (!downloading) {
        downloading = true
        status('Скачиваю браузер для субтитров (один раз)')
      }
      if (percent >= 1) downloading = false
    }
  })
})

const serveUrl = await bundle({
  entryPoint: path.join(root, 'src/captions/index.ts'),
  publicDir: path.join(root, 'pipeline/fonts')
})

const composition = await selectComposition({ serveUrl, id: 'captions', inputProps })

let shown = -1
status('Рисую субтитры')
await renderMedia({
  serveUrl,
  composition,
  inputProps,
  codec: 'prores',
  proResProfile: '4444',
  imageFormat: 'png',
  pixelFormat: 'yuva444p10le',
  outputLocation: values.out,
  muted: true,
  frameRange: values.frames ? values.frames.split('-').map(Number) : null,
  onProgress: ({ progress }) => {
    const percent = Math.floor(progress * 100)
    if (percent !== shown) {
      shown = percent
      console.log(`PROGRESS\t${progress.toFixed(3)}`)
    }
  }
})
