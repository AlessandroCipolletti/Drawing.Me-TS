import { describe, expect, it } from 'vitest'
import {
  AUTO_DRAW_ALTITUDE_MAX,
  AUTO_DRAW_ALTITUDE_MIN,
  AUTO_DRAW_FORCE_MAX,
  AUTO_DRAW_FORCE_MIN,
  AUTO_DRAW_TANGENTIAL_LIMIT,
  autoDrawStepLimits,
  createAutoDrawWalk,
} from 'pages/Editor/autoDraw/autoDrawWalk'

const distance = (ax: number, ay: number, bx: number, by: number) => Math.hypot(bx - ax, by - ay)

describe('autoDrawWalk', () => {
  it('keeps steps inside the sheet, within a hand-like distance, and inside stylus ranges', () => {
    const width = 4000
    const height = 3000
    const pxScale = 2
    const limits = autoDrawStepLimits(pxScale)
    const walk = createAutoDrawWalk({ width, height, seed: 7, pxScale })
    const samples = Array.from({ length: 500 }, () => walk.next())

    for (let i = 0; i < samples.length; i++) {
      const sample = samples[i]
      expect(sample.x).toBeGreaterThan(0)
      expect(sample.y).toBeGreaterThan(0)
      expect(sample.x).toBeLessThanOrEqual(width)
      expect(sample.y).toBeLessThanOrEqual(height)
      expect(sample.force).toBeGreaterThanOrEqual(AUTO_DRAW_FORCE_MIN)
      expect(sample.force).toBeLessThanOrEqual(AUTO_DRAW_FORCE_MAX)
      expect(sample.altitudeAngle).toBeGreaterThanOrEqual(AUTO_DRAW_ALTITUDE_MIN)
      expect(sample.altitudeAngle).toBeLessThanOrEqual(AUTO_DRAW_ALTITUDE_MAX)
      expect(sample.azimuthAngle).toBeGreaterThan(0)
      expect(sample.azimuthAngle).toBeLessThanOrEqual(Math.PI * 2)
      expect(sample.twist).toBeGreaterThan(0)
      expect(sample.twist).toBeLessThanOrEqual(Math.PI * 2)
      expect(Math.abs(sample.tangentialPressure)).toBeLessThanOrEqual(AUTO_DRAW_TANGENTIAL_LIMIT)
      if (i === 0) continue
      const prev = samples[i - 1]
      const step = distance(prev.x, prev.y, sample.x, sample.y)
      expect(step).toBeLessThanOrEqual(limits.max + 1e-6)
      const onBorder =
        sample.x <= 1 || sample.y <= 1 || sample.x >= width - 1 || sample.y >= height - 1
      if (!onBorder) expect(step).toBeGreaterThanOrEqual(limits.min - 1e-6)
    }

    const spread = (
      key: 'force' | 'altitudeAngle' | 'azimuthAngle' | 'twist' | 'tangentialPressure'
    ) => {
      const values = samples.map((sample) => sample[key])
      return Math.max(...values) - Math.min(...values)
    }
    expect(spread('force')).toBeGreaterThan(0.05)
    expect(spread('altitudeAngle')).toBeGreaterThan(0.05)
    expect(spread('azimuthAngle')).toBeGreaterThan(0.2)
    expect(spread('twist')).toBeGreaterThan(0.2)
    expect(spread('tangentialPressure')).toBeGreaterThan(0.02)

    const interiorSteps = []
    for (let i = 1; i < samples.length; i++) {
      const sample = samples[i]
      const inset =
        sample.x > 400 && sample.y > 400 && sample.x < width - 400 && sample.y < height - 400
      if (!inset) continue
      interiorSteps.push(distance(samples[i - 1].x, samples[i - 1].y, sample.x, sample.y))
    }
    const slowest = Math.min(...interiorSteps)
    const fastest = Math.max(...interiorSteps)
    expect(fastest / slowest).toBeGreaterThan(3)
  })

  it('repeats the same path for the same seed and curls inside the sheet', () => {
    const options = { width: 4000, height: 4000, seed: 42, pxScale: 2 }
    const first = createAutoDrawWalk(options)
    const second = createAutoDrawWalk(options)
    const a = Array.from({ length: 40 }, () => first.next())
    const b = Array.from({ length: 40 }, () => second.next())
    expect(a).toEqual(b)

    const walk = createAutoDrawWalk({ width: 4000, height: 4000, seed: 11, pxScale: 2 })
    const samples = Array.from({ length: 1200 }, () => walk.next())
    const stepTurn = (index: number) => {
      const prev = samples[index - 1]
      const current = samples[index]
      const nextSample = samples[index + 1]
      const a0 = Math.atan2(current.y - prev.y, current.x - prev.x)
      const a1 = Math.atan2(nextSample.y - current.y, nextSample.x - current.x)
      let delta = a1 - a0
      while (delta > Math.PI) delta -= Math.PI * 2
      while (delta < -Math.PI) delta += Math.PI * 2
      return delta
    }
    const inset = (index: number) => {
      const sample = samples[index]
      return sample.x > 500 && sample.y > 500 && sample.x < 3500 && sample.y < 3500
    }
    let accumulated = 0
    let strongestCurl = 0
    let gentleWindows = 0
    let bentWindows = 0
    const span = 36
    for (let i = 1; i < samples.length - 1; i++) {
      if (!inset(i) || !inset(i - 1) || !inset(i + 1)) {
        accumulated = 0
        continue
      }
      accumulated += stepTurn(i)
      strongestCurl = Math.max(strongestCurl, Math.abs(accumulated))
      if (i % span !== 0) continue
      let total = 0
      let inside = true
      for (let j = i - span + 1; j <= i; j++) {
        if (!inset(j)) inside = false
        total += stepTurn(j)
      }
      if (!inside) continue
      if (Math.abs(total) < 0.5) gentleWindows += 1
      if (Math.abs(total) > 1.15) bentWindows += 1
    }
    expect(strongestCurl).toBeGreaterThan(Math.PI)
    expect(gentleWindows).toBeGreaterThan(1)
    expect(bentWindows).toBeGreaterThan(1)
  })
})
