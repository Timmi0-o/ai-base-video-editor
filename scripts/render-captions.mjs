import { readFile, rename, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { parseArgs } from 'node:util'
import { bundle } from '@remotion/bundler'
import { ensureBrowser, openBrowser, renderFrames, selectComposition } from '@remotion/renderer'

const root = path.resolve(import.meta.dirname, '..')
const concurrency = Math.max(1, os.cpus().length - 2)
const { values } = parseArgs({
  options: {
    props: { type: 'string' },
    plan: { type: 'string' }
  }
})

if (!values.props || !values.plan) {
  console.log('ERROR\tНе переданы пути для субтитров')
  process.exit(1)
}

const inputProps = JSON.parse(await readFile(values.props, 'utf8'))
const plan = JSON.parse(await readFile(values.plan, 'utf8'))
const totalFrames = plan.reduce((sum, piece) => sum + piece.to - piece.from + 1, 0)

let downloading = false
await ensureBrowser({
  onBrowserDownload: () => ({
    version: null,
    onProgress: ({ percent }) => {
      if (!downloading) {
        downloading = true
        console.log('STATUS\tСкачиваю браузер для субтитров (один раз)')
      }
      if (percent >= 1) downloading = false
    }
  })
})

const serveUrl = await bundle({
  entryPoint: path.join(root, 'src/captions/index.ts'),
  publicDir: path.join(root, 'pipeline/fonts')
})
const browser = await openBrowser('chrome')
const composition = await selectComposition({ serveUrl, id: 'captions', inputProps, puppeteerInstance: browser })

let done = 0
let shown = -1
for (const piece of plan) {
  const partial = `${piece.dir}.partial`
  await rm(partial, { recursive: true, force: true })
  await renderFrames({
    serveUrl,
    composition,
    inputProps,
    imageFormat: 'png',
    outputDir: partial,
    frameRange: [piece.from, piece.to],
    concurrency,
    puppeteerInstance: browser,
    onStart: () => {},
    onFrameUpdate: (rendered) => {
      const percent = Math.floor(((done + rendered) / totalFrames) * 100)
      if (percent !== shown) {
        shown = percent
        console.log(`PROGRESS\t${((done + rendered) / totalFrames).toFixed(3)}`)
      }
    }
  })
  await rename(partial, piece.dir)
  done += piece.to - piece.from + 1
  console.log(`PIECE\t${piece.index}`)
}

await browser.close({ silent: true })
