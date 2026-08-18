import { spawn } from 'node:child_process'

const paymentProcesses = [
  { name: 'gateway', command: 'pnpm', args: ['dev:gateway'] },
  { name: 'payment', command: 'pnpm', args: ['dev:payment'] },
  { name: 'stripe', command: 'pnpm', args: ['dev:stripe'] }
]

const allProcesses = [
  { name: 'applications', command: 'pnpm', args: ['dev:apps'] },
  { name: 'stripe', command: 'pnpm', args: ['dev:stripe'] }
]

const processes = process.argv.includes('--all') ? allProcesses : paymentProcesses

const children = new Set()
let stopping = false
let exitCode = 0

for (const processDefinition of processes) {
  const child = spawn(processDefinition.command, processDefinition.args, {
    stdio: 'inherit',
    shell: process.platform === 'win32'
  })

  children.add(child)

  child.on('error', (error) => {
    console.error(`Failed to start ${processDefinition.name}: ${error.message}`)
    stopAll(1)
  })

  child.on('close', (code, signal) => {
    children.delete(child)

    if (!stopping) {
      const reason = signal ? `signal ${signal}` : `exit code ${code ?? 1}`
      console.error(`${processDefinition.name} stopped with ${reason}; stopping the remaining processes.`)
      stopAll(code ?? 1)
    }

    if (stopping && children.size === 0) {
      process.exit(exitCode)
    }
  })
}

process.once('SIGINT', () => stopAll(0))
process.once('SIGTERM', () => stopAll(0))

function stopAll(code) {
  if (stopping) {
    return
  }

  stopping = true
  exitCode = code

  for (const child of children) {
    child.kill('SIGTERM')
  }

  const forceStop = setTimeout(() => {
    for (const child of children) {
      child.kill('SIGKILL')
    }
  }, 5_000)

  forceStop.unref()
}
