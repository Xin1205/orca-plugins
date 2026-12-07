import test from 'node:test'
import assert from 'node:assert/strict'
import '../panel/format.js'
import '../panel/graph.js'

const G = globalThis.AMGraph

function canvas(w, h) {
  const calls = []
  const ctx = new Proxy({}, {
    get(_, name) {
      if (name === 'createLinearGradient') return () => ({ addColorStop() {} })
      if (name === 'measureText') return (t) => ({ width: String(t).length * 5 })
      return (...args) => { calls.push([name, ...args]) }
    },
    set() { return true }
  })
  return { clientWidth: w, clientHeight: h, width: 0, height: 0, getContext: () => ctx, calls }
}

const base = { n: 11, progress: 1, big: true, heat: false, color: '#00ff00', text: '#aaaaaa', bg: '#000000', line: 'fill', grid: false, rule: '#222222', axes: null }
const ramp = [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100]

test('the smoothed curve passes through the first point, the last point and each midpoint', () => {
  const run = [[0, 10], [10, 30], [20, 10], [30, 50]]
  assert.equal(G.curveY(run, 0), 10)
  assert.equal(G.curveY(run, 30), 50)
  assert.ok(Math.abs(G.curveY(run, 15) - 20) < 1e-6)
  assert.equal(G.curveY(run, -5), 10)
  assert.equal(G.curveY(run, 99), 50)
})

test('the curve at a sample sits between the sample and its neighbours, as it is drawn', () => {
  const y = G.curveY([[0, 0], [10, 0], [20, 80], [30, 0], [40, 0]], 20)
  assert.ok(y > 40 && y < 80, String(y))
})

test('a straight run reads straight', () => {
  assert.equal(G.curveY([[0, 0], [10, 20]], 5), 10)
  assert.ok(Math.abs(G.curveY([[0, 0], [10, 10], [20, 20], [30, 30]], 12) - 12) < 1e-6)
})

test('no hover, no hit', () => {
  assert.equal(G.draw(canvas(100, 50), ramp, base), null)
})

test('hovering reports how many samples back the cursor is', () => {
  assert.deepEqual(G.draw(canvas(100, 50), ramp, { ...base, markX: 100 }), { back: 0 })
  assert.deepEqual(G.draw(canvas(100, 50), ramp, { ...base, markX: 0 }), { back: 10 })
  assert.deepEqual(G.draw(canvas(100, 50), ramp, { ...base, markX: 68 }), { back: 3 })
  assert.deepEqual(G.draw(canvas(100, 50), ramp, { ...base, markX: 500 }), { back: 0 })
})

test('hovering where there is no data yet draws the line and reports nothing', () => {
  const cv = canvas(100, 50)
  assert.equal(G.draw(cv, [50, 60, 70], { ...base, markX: 20 }), null)
  assert.ok(cv.calls.some((c) => c[0] === 'lineTo' && c[1] === 20.5 && c[2] === 50))
})

test('hovering a gap in a history window reports nothing', () => {
  const gappy = [10, 20, null, null, null, null, null, null, null, 90, 100]
  assert.equal(G.draw(canvas(100, 50), gappy, { ...base, markX: 50 }), null)
  assert.deepEqual(G.draw(canvas(100, 50), gappy, { ...base, markX: 92 }), { back: 1 })
})

test('hovering a bar reports the sample that sets its height', () => {
  assert.deepEqual(G.draw(canvas(100, 50), ramp, { ...base, line: 'bars', markX: 68 }), { back: 3 })
  const dense = []
  for (let i = 0; i < 101; i++) dense.push(i === 50 ? 100 : 1)
  const hit = G.draw(canvas(100, 50), dense, { ...base, n: 101, line: 'bars', markX: 48.6 })
  assert.deepEqual(hit, { back: 50 })
})
