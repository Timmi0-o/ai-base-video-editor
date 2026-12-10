import { mkdir, readdir, readFile, rename, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { parseArgs } from 'node:util'
import { bundle } from '@remotion/bundler'
import { ensureBrowser, openBrowser, renderFrames, selectComposition } from '@remotion/renderer'

const root = path.resolve(import.meta.dirname, '..')
const tabs = Math.max(1, os.cpus().length - 2)
const browserCount = 2
const { values } = parseArgs({
  options: {
    props: { type: 'string' },
    plan: { type: 'string' },
    composition: { type: 'string', default: 'captions' }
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

function unitsOf(piece) {
  const frames = piece.to - piece.from + 1
  const parts = frames >= 900 ? browserCount : 1
  const size = Math.ceil(frames / parts)
  const units = []
  for (let part = 0; part < parts; part += 1) {
    const from = piece.from + part * size
    if (from > piece.to) break
    units.push({
      piece,
      from,
      to: Math.min(piece.to, from + size - 1),
      dir: `${piece.dir}.part-${from}`
    })
  }
  piece.remaining = units.length
  piece.unitDirs = units.map((unit) => unit.dir)
  return units
}

function lanesOf(units, count) {
  const lanes = Array.from({ length: count }, () => [])
  const load = Array(count).fill(0)
  for (const unit of units) {
    const lane = load.indexOf(Math.min(...load))
    lanes[lane].push(unit)
    load[lane] += unit.to - unit.from + 1
  }
  return lanes.filter((lane) => lane.length > 0)
}

const units = plan.flatMap(unitsOf)
const lanes = lanesOf(units, Math.min(browserCount, units.length))

const serveUrl = await bundle({
  entryPoint: path.join(root, 'src/captions/index.ts'),
  publicDir: path.join(root, 'pipeline/fonts')
})
const browsers = []
for (let index = 0; index < lanes.length; index += 1) browsers.push(await openBrowser('chrome'))
const composition = await selectComposition({
  serveUrl,
  id: values.composition || 'captions',
  inputProps,
  puppeteerInstance: browsers[0]
})

let finished = 0
let shown = -1
const current = new Map()

function report() {
  const frames = finished + [...current.values()].reduce((sum, rendered) => sum + rendered, 0)
  const percent = Math.floor((frames / totalFrames) * 100)
  if (percent === shown) return
  shown = percent
  console.log(`PROGRESS\t${(frames / totalFrames).toFixed(3)}`)
}

async function finishPiece(piece) {
  const merged = `${piece.dir}.partial`
  const pad = String(piece.to).length
  await rm(merged, { recursive: true, force: true })
  await mkdir(merged)
  for (const unitDir of piece.unitDirs) {
    for (const file of await readdir(unitDir)) {
      const frame = file.match(/(\d+)/)?.[1]
      if (!frame) continue
      await rename(path.join(unitDir, file), path.join(merged, `element-${frame.padStart(pad, '0')}.png`))
    }
    await rm(unitDir, { recursive: true, force: true })
  }
  await rename(merged, piece.dir)
  console.log(`PIECE\t${piece.index}`)
}

async function renderLane(browser, lane) {
  for (const unit of lane) {
    await rm(unit.dir, { recursive: true, force: true })
    await renderFrames({
      serveUrl,
      composition,
      inputProps,
      imageFormat: 'png',
      outputDir: unit.dir,
      frameRange: [unit.from, unit.to],
      concurrency: tabs,
      puppeteerInstance: browser,
      onStart: () => {},
      onFrameUpdate: (rendered) => {
        current.set(unit, rendered)
        report()
      }
    })
    current.delete(unit)
    finished += unit.to - unit.from + 1
    report()
    unit.piece.remaining -= 1
    if (unit.piece.remaining === 0) await finishPiece(unit.piece)
  }
}

try {
  await Promise.all(lanes.map((lane, index) => renderLane(browsers[index], lane)))
} catch (error) {
  console.log(`ERROR\t${error instanceof Error ? error.message : 'Не получилось нарисовать субтитры'}`)
  process.exitCode = 1
} finally {
  await Promise.all(browsers.map((browser) => browser.close({ silent: true })))
}
