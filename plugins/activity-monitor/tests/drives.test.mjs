import test from 'node:test'
import assert from 'node:assert/strict'
import { parseWindowsDrives, driveLabel } from '../src/details.ts'
import { createWindows, powershellPath } from '../src/windows.ts'
import { createSampler } from '../src/sampler.ts'

const CSV = '\uFEFF"DeviceID"\r\n"D:"\r\n"C:"\r\n"E:"\r\n"d:"\r\n"bad"\r\n'

test('Windows fixed drives: system drive first, the rest by letter, no duplicates', () => {
  assert.equal(driveLabel('c:'), 'C 槽')
  assert.deepEqual(parseWindowsDrives(CSV, 'C:'), [
    { path: 'C:\\', name: 'C 槽' },
    { path: 'D:\\', name: 'D 槽' },
    { path: 'E:\\', name: 'E 槽' }
  ])
  assert.deepEqual(parseWindowsDrives('', 'C:'), [])
})

test('Windows lists drives from PowerShell once a minute, and falls back to the system drive', async () => {
  const env = { SystemDrive: 'C:', SystemRoot: 'C:\\Windows' }
  const shell = powershellPath(env)
  const calls = []
  const deps = (out) => ({ run: async (cmd, args) => { calls.push(args.join(' ')); return cmd === shell ? out : null } })
  const win = createWindows(deps(CSV), env)
  assert.equal(win.diskName, 'C 槽')
  assert.deepEqual((await win.drives()).map((d) => d.name), ['C 槽', 'D 槽', 'E 槽'])
  await win.drives()
  assert.equal(calls.filter((c) => c.includes('Win32_LogicalDisk')).length, 1)
  assert.deepEqual(await createWindows(deps(null), env).drives(), [{ path: 'C:\\', name: 'C 槽' }])
})

function provider(over = {}) {
  return {
    diskPath: 'C:\\', diskName: 'C 槽', countIrq: false, procEvery: 0, detailsEvery: 0, protectedNames: /^$/,
    info: async () => ({ performance: [], efficiency: [], model: '' }),
    note: async () => null,
    read: async () => ({ memory: { total: 1, used: 0, app: 0, wired: 0, compressed: 0, cached: 0 }, swap: null, pressure: null, net: null, disk: null, gpu: null }),
    procs: async () => null, details: async () => null, identify: async () => null, quit: async () => ({ ok: true }),
    ...over
  }
}

test('the sampler measures every drive the provider lists and skips the ones it cannot read', async () => {
  const sizes = { 'C:\\': { blocks: 100, bsize: 10, bavail: 40, bfree: 45 }, 'D:\\': { blocks: 200, bsize: 10, bavail: 150, bfree: 150 } }
  const drives = async () => [{ path: 'C:\\', name: 'C 槽' }, { path: 'D:\\', name: 'D 槽' }, { path: 'Z:\\', name: 'Z 槽' }]
  const sampler = createSampler({ provider: provider({ drives }), cpus: () => [], space: async (p) => sizes[p] ?? null, settle: 0, selfPids: [] })
  const { sample } = await sampler.read({ interval: 500 })
  assert.deepEqual(sample.disks, [
    { name: 'C 槽', path: 'C:\\', total: 1000, used: 550, free: 400 },
    { name: 'D 槽', path: 'D:\\', total: 2000, used: 500, free: 1500 }
  ])
  assert.equal(sample.disk.name, 'C 槽')
})

test('mac and linux providers without a drive list keep a single disk', async () => {
  const sampler = createSampler({ provider: provider(), cpus: () => [], space: async () => ({ blocks: 100, bsize: 10, bavail: 40, bfree: 45 }), settle: 0, selfPids: [] })
  const { sample } = await sampler.read({ interval: 500 })
  assert.equal(sample.disks, null)
  assert.equal(sample.disk.total, 1000)
})
