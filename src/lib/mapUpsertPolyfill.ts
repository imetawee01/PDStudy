/**
 * pdf.js 6 uses APIs missing from Electron 35's Chromium (Chrome 134).
 * Without these, Arabic glyph paths fall back to per-character fillText
 * (letters look reversed / disconnected) and text-layer code throws.
 */
if (typeof Math.sumPrecise !== 'function') {
  Math.sumPrecise = function sumPrecise(values: ArrayLike<number>): number {
    let sum = 0
    for (let i = 0; i < values.length; i++) sum += Number(values[i])
    return sum
  }
}

function installGetOrInsert(proto: Map<unknown, unknown> | WeakMap<object, unknown>) {
  const p = proto as unknown as {
    getOrInsert?: (key: unknown, defaultValue: unknown) => unknown
    getOrInsertComputed?: (key: unknown, callbackFn: (key: unknown) => unknown) => unknown
    has: (key: unknown) => boolean
    get: (key: unknown) => unknown
    set: (key: unknown, value: unknown) => unknown
  }

  if (typeof p.getOrInsert !== 'function') {
    p.getOrInsert = function getOrInsert(key, defaultValue) {
      if (this.has(key)) return this.get(key)
      this.set(key, defaultValue)
      return defaultValue
    }
  }

  if (typeof p.getOrInsertComputed !== 'function') {
    p.getOrInsertComputed = function getOrInsertComputed(key, callbackFn) {
      if (this.has(key)) return this.get(key)
      const value = callbackFn(key)
      this.set(key, value)
      return value
    }
  }
}

installGetOrInsert(Map.prototype as unknown as Map<unknown, unknown>)
installGetOrInsert(WeakMap.prototype as unknown as WeakMap<object, unknown>)
