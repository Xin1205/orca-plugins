import test from 'node:test'
import assert from 'node:assert/strict'
import '../panel/format.js'
import { linuxPower, parsePowerTelemetry } from '../src/details.ts'
import { createLinux } from '../src/linux.ts'
import { createMac } from '../src/mac.ts'
import { createSampler } from '../src/sampler.ts'

const PLUGGED = `+-o AppleSmartBattery  <class AppleSmartBattery>
    {
      "AdapterDetails" = {"SerialString"="X","Watts"=94,"Description"="pd charger","FamilyCode"=18446744073172697098}
      "ExternalConnected" = Yes
      "Voltage" = 13349
      "PowerTelemetryData" = {"AdapterEfficiencyLoss"=1828,"SystemLoad"=63233,"SystemCurrentIn"=3132,"SystemVoltageIn"=20199,"SystemPowerIn"=63233,"BatteryPower"=0,"AccumulatedBatteryDischarge"=18446744072836829027}
      "Amperage" = 0
    }`

const UNPLUGGED = `      "AdapterDetails" = {"FamilyCode"=0}
      "ExternalConnected" = No
      "PowerTelemetryData" = {"SystemLoad"=11400,"SystemPowerIn"=0,"BatteryPower"=11650}`

function deps(files, commands) {
  const calls = []
  return {
    calls,
    run: async (command, args) => {
      calls.push([command, ...args].join(' '))
      const out = commands[command]
      return out === undefined ? null : typeof out === 'function' ? out(args) : out
    },
    readlink: async () => null,
    read: async (path) => files[path] ?? '',
    list: async (path) => {
      const names = new Set()
      for (const key of Object.keys(files)) if (key.startsWith(path + '/')) names.add(key.slice(path.length + 1).split('/')[0])
      return [...names]
    }
  }
}

const tick = () => new Promise((r) => setTimeout(r, 5))

test('mac power: system load in watts, from the adapter, with the adapter rating', () => {
  assert.deepEqual(parsePowerTelemetry(PLUGGED), { watts: 63.233, source: 'adapter', adapter: 94 })
})

test('mac power: on battery it reports the load and no adapter', () => {
  assert.deepEqual(parsePowerTelemetry(UNPLUGGED), { watts: 11.4, source: 'battery', adapter: null })
})

test('mac power: falls back to battery power, read as a signed number, when load is missing', () => {
  const text = '"PowerTelemetryData" = {"SystemPowerIn"=0,"BatteryPower"=18446744073709540616}'
  assert.deepEqual(parsePowerTelemetry(text), { watts: 11, source: 'battery', adapter: null })
})

test('mac power: no telemetry, as on a desktop Mac, is no reading', () => {
  assert.equal(parsePowerTelemetry(''), null)
  assert.equal(parsePowerTelemetry('"PowerTelemetryData" = {"SystemLoad"=0,"SystemPowerIn"=0,"BatteryPower"=0}'), null)
})

test('linux power: power_now in microwatts while discharging', () => {
  assert.deepEqual(linuxPower('Discharging\n', '11400000\n', '', ''), { watts: 11.4, source: 'battery', adapter: null })
})

test('linux power: current times voltage when power_now is absent', () => {
  assert.deepEqual(linuxPower('Discharging', '', '1000000', '12000000'), { watts: 12, source: 'battery', adapter: null })
})

test('linux power: no reading while charging or full, since the figure is then the charge rate', () => {
  assert.equal(linuxPower('Charging', '30000000', '', ''), null)
  assert.equal(linuxPower('Full', '0', '', ''), null)
  assert.equal(linuxPower('Discharging', '', '', ''), null)
})

test('mac read: one sysctl call covers swap and pressure, and power arrives on the next read', async () => {
  const d = deps({}, {
    sysctl: (args) => (args.length === 2 ? 'vm.swapusage: total = 2048.00M  used = 512.00M  free = 1536.00M\nkern.memorystatus_vm_pressure_level: 2\n' : null),
    ioreg: (args) => (args.includes('AppleSmartBattery') ? PLUGGED : '')
  })
  const mac = createMac(d)
  const first = await mac.read()
  assert.equal(first.swap, 512 * 1024 * 1024)
  assert.equal(first.pressure, 'warning')
  assert.equal(d.calls.filter((c) => c.startsWith('sysctl')).length, 1)
  await tick()
  const second = await mac.read()
  assert.deepEqual(second.power, { watts: 63.233, source: 'adapter', adapter: 94 })
  assert.equal(d.calls.filter((c) => c === 'ioreg -rn AppleSmartBattery').length, 1)
})

test('mac details: per-app network totals are read only when asked for', async () => {
  const d = deps({}, { top: 'Processes: 1 total, 2 threads\n\nPID #TH #PORTS IDLEW POWER\n1 2 3 4 5.0\n', nettop: '' })
  const mac = createMac(d)
  await mac.details(false, false)
  assert.equal(d.calls.some((c) => c.startsWith('nettop')), false)
  await mac.details(false, true)
  assert.equal(d.calls.some((c) => c.startsWith('nettop')), true)
})

test('linux read: a discharging battery reports watts, and plugging in clears it', async () => {
  const files = {
    '/proc/meminfo': 'MemTotal: 1000 kB\nMemAvailable: 500 kB\n',
    '/sys/class/power_supply/BAT0/capacity': '80',
    '/sys/class/power_supply/BAT0/status': 'Discharging',
    '/sys/class/power_supply/BAT0/power_now': '9000000'
  }
  const linux = createLinux(deps(files, {}))
  await linux.read()
  await tick()
  assert.deepEqual((await linux.read()).power, { watts: 9, source: 'battery', adapter: null })
})

test('sampler: each new power reading joins the trail, and a repeat of the same reading does not', async () => {
  let power = { watts: 10, source: 'battery', adapter: null }
  const provider = {
    diskPath: '/', diskName: 'Root', countIrq: true, procEvery: 0, detailsEvery: 0, protectedNames: /^launchd$/,
    info: async () => ({ performance: [], efficiency: [], model: '' }),
    note: async () => null,
    read: async () => ({ memory: { total: 100, used: 25, app: 25, wired: 0, compressed: 0, cached: 0 }, swap: null, pressure: null, net: null, disk: null, gpu: null, power }),
    procs: async () => null, identify: async () => null, quit: async () => ({ ok: true }), details: async () => null,
    cwds: async () => new Map(), args: async () => new Map()
  }
  let now = 1000
  const sampler = createSampler({ provider, cpus: () => [{ user: 1, nice: 0, sys: 1, idle: 8, irq: 0 }], space: async () => null, settle: 0, selfPids: [], clock: () => now })
  const read = async () => { await new Promise((r) => setTimeout(r, 80)); return (await sampler.read({ interval: 100 })).sample.power }
  assert.deepEqual(await read(), { watts: 10, source: 'battery', adapter: null, trail: [10], trailAgo: [0] })
  assert.deepEqual((await read()).trail, [10])
  now += 45 * 1000
  power = { watts: 12, source: 'battery', adapter: null }
  const second = await read()
  assert.deepEqual(second.trail, [10, 12])
  assert.deepEqual(second.trailAgo, [45, 0])
  now += 31 * 60 * 1000
  power = { watts: 14, source: 'battery', adapter: null }
  assert.deepEqual((await read()).trail, [14])
  power = null
  assert.equal(await read(), null)
})

test('watts are shown to one decimal below 100 and whole above', () => {
  const F = globalThis.AMFormat
  assert.equal(F.watts(11.42), '11.4')
  assert.equal(F.watts(58.96), '59.0')
  assert.equal(F.watts(140.4), '140')
  assert.equal(F.watts(null), '–')
})
