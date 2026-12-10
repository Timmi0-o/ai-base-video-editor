import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const cliDir = join(root, 'scripts/router-cli-env')
const tsrBin = join(cliDir, 'node_modules', '.bin', 'tsr')

if (!existsSync(tsrBin)) {
  console.log('Installing route generator (local, Zod 3)…')
  const install = spawnSync('npm', ['install', '--omit=dev'], { cwd: cliDir, stdio: 'inherit' })
  if (install.status !== 0) process.exit(install.status ?? 1)
}

const result = spawnSync(tsrBin, ['generate'], { cwd: root, stdio: 'inherit' })
process.exit(result.status ?? 1)