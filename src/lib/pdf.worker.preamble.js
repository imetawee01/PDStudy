/**
 * Prepended to the static pdf.worker.min.mjs served from /pdfjs/.
 * Must stay valid classic-script prelude (no imports) so the ESM worker can
 * parse it before the Mozilla bundle. Covers Electron 35 Chromium gaps.
 */
if (typeof Math !== 'undefined' && typeof Math.sumPrecise !== 'function') {
  Math.sumPrecise = function sumPrecise(values) {
    var sum = 0
    for (var i = 0; i < values.length; i++) sum += Number(values[i])
    return sum
  }
}
if (typeof Uint8Array !== 'undefined' && !Uint8Array.prototype.toHex) {
  Object.defineProperty(Uint8Array.prototype, 'toHex', {
    value: function toHex() {
      let out = ''
      for (let i = 0; i < this.length; i++) {
        out += this[i].toString(16).padStart(2, '0')
      }
      return out
    },
    configurable: true,
  })
}
;(function () {
  function install(proto) {
    if (typeof proto.getOrInsert !== 'function') {
      proto.getOrInsert = function (key, defaultValue) {
        if (this.has(key)) return this.get(key)
        this.set(key, defaultValue)
        return defaultValue
      }
    }
    if (typeof proto.getOrInsertComputed !== 'function') {
      proto.getOrInsertComputed = function (key, callbackFn) {
        if (this.has(key)) return this.get(key)
        var value = callbackFn(key)
        this.set(key, value)
        return value
      }
    }
  }
  if (typeof Map !== 'undefined') install(Map.prototype)
  if (typeof WeakMap !== 'undefined') install(WeakMap.prototype)
})()
