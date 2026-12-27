/** Misure ricavate dai triangoli di una scansione. Pura: niente three.js, così si prova da sola. */
export interface ScanMeasure {
  /** Direzione prevalente dei muri rispetto agli assi, in gradi fra -45 e 45. */
  wallAngle: number
  /** Quota del pavimento: il piano orizzontale più esteso nella metà bassa. */
  floor: number
}

/** `positions` contiene i triangoli in fila: 9 numeri ciascuno (x, y, z per tre vertici). */
export const measureScan = (positions: Float32Array, minY: number, maxY: number): ScanMeasure => {
  let sin = 0
  let cos = 0
  const bin = 0.05
  const levels = new Map<number, number>()
  for (let i = 0; i + 8 < positions.length; i += 9) {
    const ax = positions[i + 3] - positions[i]
    const ay = positions[i + 4] - positions[i + 1]
    const az = positions[i + 5] - positions[i + 2]
    const bx = positions[i + 6] - positions[i]
    const by = positions[i + 7] - positions[i + 1]
    const bz = positions[i + 8] - positions[i + 2]
    const nx = ay * bz - az * by
    const ny = az * bx - ax * bz
    const nz = ax * by - ay * bx
    const area = Math.hypot(nx, ny, nz)
    if (area === 0) continue
    if (Math.abs(ny) < area * 0.2) {
      // I muri sono perpendicolari fra loro: moltiplicando per 4 puntano tutti nella stessa direzione.
      const t = 4 * Math.atan2(nz, nx)
      sin += area * Math.sin(t)
      cos += area * Math.cos(t)
    } else if (Math.abs(ny) > area * 0.95) {
      const level = Math.round((positions[i + 1] + positions[i + 4] + positions[i + 7]) / 3 / bin)
      levels.set(level, (levels.get(level) ?? 0) + area)
    }
  }
  const middle = (minY + maxY) / 2
  const low = [...levels].filter(([l]) => l * bin < middle).sort((a, b) => b[1] - a[1])[0]
  return { wallAngle: sin === 0 && cos === 0 ? 0 : (Math.atan2(sin, cos) / 4) * (180 / Math.PI), floor: low ? low[0] * bin : minY }
}

/** Ingombro nella pianta di un rettangolo largo w e profondo d, ruotato. */
export const turnedBox = (w: number, d: number, degrees: number) => {
  const a = (degrees * Math.PI) / 180
  const c = Math.abs(Math.cos(a))
  const s = Math.abs(Math.sin(a))
  return { w: w * c + d * s, d: w * s + d * c }
}
