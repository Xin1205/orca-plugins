(function (root) {
  var F = root.AMFormat
  var NAME_MIN = 96

  var LIST = [
    { key: 'pid', label: 'PID', width: 50, cls: 'pid' },
    { key: 'name', label: '名稱', width: NAME_MIN, cls: 'nm', fixed: true },
    { key: 'cpu', label: 'CPU', long: '% CPU', width: 54, cls: 'n', show: function (p) { return F.cpu(p.cpu) } },
    { key: 'mem', label: '記憶體', long: '記憶體', width: 58, cls: 'n mut', show: function (p) { return F.memSize(p.mem) } },
    { key: 'time', label: 'CPU 時間', width: 68, cls: 'n', show: function (p) { return F.duration(p.time) } },
    { key: 'threads', label: '執行緒', width: 62, cls: 'n', show: function (p) { return F.count(p.threads) } },
    { key: 'idlew', label: '喚醒次數', long: '閒置喚醒次數', width: 64, cls: 'n', show: function (p) { return F.count(p.idlew) } },
    { key: 'gpu', label: 'GPU', long: '% GPU', width: 46, cls: 'n', show: function (p) { return F.fixed(p.gpu, 1) } },
    { key: 'gpuTime', label: 'GPU 時間', width: 68, cls: 'n', show: function (p) { return F.duration(p.gpuTime) } },
    { key: 'ports', label: '連接埠', width: 54, cls: 'n', show: function (p) { return F.count(p.ports) } },
    { key: 'power', label: '影響', long: '能源影響', width: 54, cls: 'n', show: function (p) { return F.fixed(p.power, 1) } },
    { key: 'sleep', label: '睡眠', long: '阻止睡眠', width: 48, cls: 'n', show: function (p) { return p.sleep === undefined ? '–' : p.sleep ? '是' : '否' } },
    { key: 'diskWrite', label: '寫入', long: '寫入位元組', width: 64, cls: 'n', show: function (p) { return F.bytes(p.diskWrite) } },
    { key: 'diskRead', label: '讀取', long: '讀取位元組', width: 64, cls: 'n', show: function (p) { return F.bytes(p.diskRead) } },
    { key: 'netOut', label: '傳送', long: '傳送位元組', width: 62, cls: 'n', show: function (p) { return F.bytes(p.netOut) } },
    { key: 'netIn', label: '接收', long: '接收位元組', width: 62, cls: 'n', show: function (p) { return F.bytes(p.netIn) } },
    { key: 'user', label: '使用者', width: 84, cls: 'usr', show: function (p) { return p.user ? p.user : '–' } }
  ]
  var BY = {}
  LIST.forEach(function (c) { BY[c.key] = c })
  var DEFAULT = ['pid', 'name', 'cpu', 'mem']
  var EXTRA = ['time', 'threads', 'idlew', 'gpu', 'gpuTime', 'ports', 'power', 'sleep', 'diskWrite', 'diskRead', 'netOut', 'netIn', 'user']

  function clean(order) {
    var seen = {}
    var out = (Array.isArray(order) ? order : DEFAULT).filter(function (k) {
      if (!BY[k] || seen[k]) return false
      seen[k] = true
      return true
    })
    if (!seen.name) out.splice(Math.min(1, out.length), 0, 'name')
    return out
  }

  function fit(order, width) {
    var used = BY.name.width
    var out = []
    var full = false
    order.forEach(function (k) {
      if (k === 'name') { out.push(k); return }
      if (full) return
      var w = BY[k].width
      if (used + w <= width) { out.push(k); used += w } else { full = true }
    })
    if (out.indexOf('name') < 0) out.splice(Math.min(1, out.length), 0, 'name')
    return out
  }

  function needsDetails(order) { return order.some(function (k) { return DEFAULT.indexOf(k) < 0 }) }

  function move(order, key, before) {
    var out = order.filter(function (k) { return k !== key })
    var at = before === null ? out.length : out.indexOf(before)
    out.splice(at < 0 ? out.length : at, 0, key)
    return out
  }

  root.AMColumns = { LIST: LIST, BY: BY, DEFAULT: DEFAULT, EXTRA: EXTRA, clean: clean, fit: fit, move: move, needsDetails: needsDetails }
})(typeof globalThis !== 'undefined' ? globalThis : this)
