(function (root) {
  var F = root.AMFormat

  function braille(arr, cols, rows, colorAt) {
    var n = cols * 2
    var a = arr.slice(-n)
    while (a.length < n) a.unshift(0)
    var lv = a.map(function (v) { return Math.round((F.clamp(v, 0, 100) / 100) * rows * 4) })
    var L = [0x40, 0x4, 0x2, 0x1]
    var R = [0x80, 0x20, 0x10, 0x8]
    var out = ''
    for (var row = 0; row < rows; row++) {
      var bottom = (rows - 1 - row) * 4
      var line = ''
      for (var c = 0; c < cols; c++) {
        var bits = 0
        var fa = F.clamp(lv[2 * c] - bottom, 0, 4)
        var fb = F.clamp(lv[2 * c + 1] - bottom, 0, 4)
        for (var q = 0; q < fa; q++) bits |= L[q]
        for (q = 0; q < fb; q++) bits |= R[q]
        line += String.fromCharCode(0x2800 + bits)
      }
      out += '<div style="color:' + colorAt((rows - row - 0.5) / rows) + '">' + line + '</div>'
    }
    return '<div class="br">' + out + '</div>'
  }

  function rgba(hex, a) {
    var m = /^#([0-9a-f]{6})$/i.exec(hex)
    if (!m) return hex
    var n = parseInt(m[1], 16)
    return 'rgba(' + (n >> 16) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')'
  }

  function curveY(r, x) {
    if (x <= r[0][0] || r.length === 1) return r[0][1]
    var last = r[r.length - 1]
    if (x >= last[0]) return last[1]
    var p0 = r[0]
    for (var i = 1; i < r.length - 1; i++) {
      var c = r[i]
      var p1 = [(c[0] + r[i + 1][0]) / 2, (c[1] + r[i + 1][1]) / 2]
      if (x <= p1[0]) {
        var A = p0[0] - 2 * c[0] + p1[0]
        var B = 2 * (c[0] - p0[0])
        var C = p0[0] - x
        var t = Math.abs(A) < 1e-9 ? (B ? -C / B : 0) : (-B + Math.sqrt(Math.max(0, B * B - 4 * A * C))) / (2 * A)
        t = F.clamp(t, 0, 1)
        return (1 - t) * (1 - t) * p0[1] + 2 * (1 - t) * t * c[1] + t * t * p1[1]
      }
      p0 = p1
    }
    return p0[1] + (last[1] - p0[1]) * ((x - p0[0]) / (last[0] - p0[0] || 1))
  }

  function draw(cv, arr, o) {
    var dpr = root.devicePixelRatio || 1
    var w = cv.clientWidth
    var h = cv.clientHeight
    if (!w || !h) return null
    var pw = Math.round(w * dpr)
    var ph = Math.round(h * dpr)
    if (cv.width !== pw || cv.height !== ph) { cv.width = pw; cv.height = ph }
    var g = cv.getContext('2d')
    g.setTransform(dpr, 0, 0, dpr, 0, 0)
    g.clearRect(0, 0, w, h)
    var n = o.n
    var a = arr.slice(-(n + 2))
    var ax = o.axes || null
    if (o.grid) {
      g.strokeStyle = o.rule
      g.lineWidth = 1
      g.setLineDash([2, 3])
      ;(o.spark ? [0.5] : [0.25, 0.5, 0.75]).forEach(function (f) {
        var y = Math.round(h * f) + 0.5
        g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke()
      })
      g.setLineDash([])
    }
    if (a.length < 2) { labels(); return null }
    var marked = typeof o.markX === 'number'
    var markX = marked ? F.clamp(o.markX, 0, w) : 0
    var hit = null
    var e = 1 - Math.pow(1 - F.clamp(o.progress, 0, 1), 3)
    var dx = w / (n - 1)
    var pad = o.big ? 3 : 1.5
    function xAt(i) { return w + (i - (a.length - 1)) * dx + (1 - e) * dx }
    function yAt(v) { return pad + (h - 2 * pad) * (1 - F.clamp(v, 0, 100) / 100) }
    var pts = a.map(function (v, i) { return v === null || v === undefined ? null : [xAt(i), yAt(v)] })
    if (o.line === 'bars') {
      bars()
      labels()
      return hit
    }
    var runs = []
    var run = null
    pts.forEach(function (p, i) {
      if (!p) { run = null; return }
      if (!run) { run = []; run.from = i; runs.push(run) }
      run.push(p)
    })
    var stroke, fillTop, fillBot
    if (o.heat) {
      var hc = F.heatColors()
      stroke = g.createLinearGradient(0, h, 0, 0)
      stroke.addColorStop(0, hc[0]); stroke.addColorStop(0.5, hc[0]); stroke.addColorStop(0.62, hc[1])
      stroke.addColorStop(0.8, hc[1]); stroke.addColorStop(0.92, hc[2])
      fillTop = rgba(hc[1], 0.22); fillBot = rgba(hc[0], 0)
    } else {
      stroke = o.color; fillTop = rgba(o.color, o.big ? 0.28 : 0.22); fillBot = rgba(o.color, 0)
    }
    function path(r) {
      g.moveTo(r[0][0], r[0][1])
      for (var i = 1; i < r.length - 1; i++) {
        g.quadraticCurveTo(r[i][0], r[i][1], (r[i][0] + r[i + 1][0]) / 2, (r[i][1] + r[i + 1][1]) / 2)
      }
      g.lineTo(r[r.length - 1][0], r[r.length - 1][1])
    }
    if (o.line !== 'line') {
      var fill = g.createLinearGradient(0, 0, 0, h)
      fill.addColorStop(0, fillTop); fill.addColorStop(1, fillBot)
      g.beginPath()
      runs.forEach(function (r) { path(r); g.lineTo(r[r.length - 1][0], h); g.lineTo(r[0][0], h); g.closePath() })
      g.fillStyle = fill; g.fill()
    }
    g.beginPath()
    runs.forEach(path)
    g.lineWidth = o.big ? (o.line === 'line' ? 1.8 : 1.6) : 1.25; g.lineJoin = 'round'; g.lineCap = 'round'; g.strokeStyle = stroke; g.stroke()
    var lp = pts[pts.length - 1]
    var pv = pts[pts.length - 2] || lp
    if (o.big && lp) {
      var tx = Math.min(lp[0], w - 3)
      var t = (tx - pv[0]) / (lp[0] - pv[0] || 1)
      var ty = pv[1] + (lp[1] - pv[1]) * F.clamp(t, 0, 1)
      var dot = o.heat ? F.heat(1 - ty / h) : o.color
      g.beginPath(); g.arc(tx, ty, 5, 0, Math.PI * 2); g.fillStyle = rgba(dot, 0.18); g.fill()
      g.beginPath(); g.arc(tx, ty, 2.6, 0, Math.PI * 2); g.fillStyle = dot; g.fill()
    }
    if (marked) {
      var at = null
      runs.forEach(function (r) { if (markX >= r[0][0] - dx / 2 && markX <= r[r.length - 1][0] + dx / 2) at = r })
      if (at) {
        var mx = F.clamp(markX, at[0][0], at[at.length - 1][0])
        var my = curveY(at, mx)
        hit = { back: a.length - 1 - (at.from + F.clamp(Math.round((markX - at[0][0]) / dx), 0, at.length - 1)) }
        cross(mx, my, o.heat ? F.heat(1 - my / h) : o.color)
      } else cross(markX, null)
    }
    labels()
    return hit
    function cross(x, y, color) {
      var lx = F.clamp(Math.round(x) + 0.5, 0.5, w - 0.5)
      g.beginPath(); g.moveTo(lx, 0); g.lineTo(lx, h)
      g.lineWidth = 1; g.strokeStyle = rgba(o.text, 0.7); g.stroke()
      if (y === null) return
      g.beginPath(); g.arc(x, y, o.big ? 4.2 : 3.4, 0, Math.PI * 2); g.fillStyle = o.bg; g.fill()
      g.beginPath(); g.arc(x, y, o.big ? 2.8 : 2.2, 0, Math.PI * 2); g.fillStyle = color; g.fill()
    }
    function bars() {
      var k = dx < 3 ? Math.ceil(3 / dx) : 1
      var end = typeof o.end === 'number' ? o.end : a.length - 1
      var gap = Math.max(1, k * dx * 0.3)
      var group = null
      var want = marked ? Math.round((markX - xAt(0)) / dx) : -1
      var found = null
      function flush() {
        if (!group || group.max === null) return
        var f = F.clamp(group.max, 0, 100) / 100
        var x0 = xAt(group.from) - dx / 2 + gap / 2
        var x1 = xAt(group.to) + dx / 2 - gap / 2
        var top = yAt(group.max)
        g.fillStyle = o.heat ? F.heat(f) : rgba(o.color, 0.35 + 0.65 * f)
        g.fillRect(x0, top, Math.max(0.5, x1 - x0), h - top)
        if (want >= group.from && want <= group.to) found = { at: group.at, top: top, color: o.heat ? F.heat(f) : o.color }
      }
      a.forEach(function (v, i) {
        var id = Math.floor((end - (a.length - 1 - i)) / k)
        if (!group || group.id !== id) { flush(); group = { id: id, from: i, to: i, max: null } }
        group.to = i
        if (v !== null && v !== undefined && (group.max === null || v > group.max)) { group.max = v; group.at = i }
      })
      flush()
      if (!marked) return
      if (found) hit = { back: a.length - 1 - found.at }
      cross(markX, found ? found.top : null, found ? found.color : null)
    }
    function labels() {
      if (!ax || h < 40 || w < 90) return
      var list = [[ax.span, w - 2, h - 6, 'right']]
      if (o.grid) list.push([ax.top, 2, 6, 'left'], [ax.mid, 2, Math.round(h / 2), 'left'])
      g.font = (9 * (o.ts || 1)).toFixed(1) + 'px ui-monospace, "SF Mono", Menlo, monospace'
      g.textBaseline = 'middle'
      list.forEach(function (l) {
        if (!l[0]) return
        g.textAlign = l[3]
        var tw = g.measureText(l[0]).width
        var x0 = l[3] === 'right' ? l[1] - tw - 2 : l[1] - 2
        g.fillStyle = rgba(o.bg, 0.78)
        g.fillRect(x0, l[2] - 6, tw + 4, 12)
        g.fillStyle = o.text
        g.fillText(l[0], l[1], l[2])
      })
    }
  }

  root.AMGraph = { braille: braille, draw: draw, rgba: rgba, curveY: curveY }
})(typeof globalThis !== 'undefined' ? globalThis : this)
