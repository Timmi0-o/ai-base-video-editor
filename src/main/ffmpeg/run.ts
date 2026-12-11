import { spawn } from 'child_process'

export interface ICommandResult {
  code: number
  stdout: string
  stderr: string
}

export function runCommand(command: string, args: string[]): Promise<ICommandResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'] })
    const stdout: Buffer[] = []
    const stderr: Buffer[] = []
    child.stdout.on('data', (chunk: Buffer) => {
      stdout.push(chunk)
    })
    child.stderr.on('data', (chunk: Buffer) => {
      stderr.push(chunk)
    })
    child.on('error', (error) => reject(error))
    child.on('close', (code) => {
      resolve({
        code: code ?? 1,
        stdout: Buffer.concat(stdout).toString('utf8'),
        stderr: Buffer.concat(stderr).toString('utf8')
      })
    })
  })
}

export async function runChecked(command: string, args: string[]): Promise<ICommandResult> {
  const result = await runCommand(command, args)
  if (result.code !== 0) {
    const line = result.stderr.trim().split('\n').filter(Boolean).at(-1)
    throw new Error(line || `ffmpeg завершился с кодом ${result.code}`)
  }
  return result
}
