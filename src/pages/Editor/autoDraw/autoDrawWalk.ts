import {
  DEFAULT_AUTODRAW_SETTINGS,
  normalizeAutoDrawSettings,
  type AutoDrawSettings,
} from './autoDrawSettings'
import { steerHeadingTowardInk } from './autoDrawTrace'

/** Canvas backing-store pixels per 120 Hz sample, before device pixel ratio. */
const AUTO_DRAW_MIN_CANVAS_STEP = 2.5
const AUTO_DRAW_MAX_CANVAS_STEP = 32

export const AUTO_DRAW_FORCE_MIN = 0.12
export const AUTO_DRAW_FORCE_MAX = 1
export const AUTO_DRAW_ALTITUDE_MIN = 0.35
export const AUTO_DRAW_ALTITUDE_MAX = Math.PI / 2
export const AUTO_DRAW_TANGENTIAL_LIMIT = 0.4

export interface AutoDrawSample {
  x: number
  y: number
  force: number
  altitudeAngle: number
  azimuthAngle: number
  twist: number
  tangentialPressure: number
}

interface AutoDrawStepOptions {
  pxScale?: number
}

export interface AutoDrawWalk {
  next: (options?: AutoDrawStepOptions) => AutoDrawSample
}

const TAU = Math.PI * 2

const clamp = (value: number, min: number, max: number) =>
  value < min ? min : value > max ? max : value

const wrapPositive = (angle: number) => {
  let wrapped = angle % TAU
  if (wrapped <= 0) wrapped += TAU
  return wrapped
}

const steerAngle = (current: number, target: number, amount: number) => {
  let diff = target - current
  while (diff > Math.PI) diff -= TAU
  while (diff < -Math.PI) diff += TAU
  return current + diff * amount
}

export const autoDrawStepLimits = (pxScale = 1, speed = 0.5) => {
  const px = Math.max(0.1, pxScale || 1)
  const factor = 0.35 + clamp(speed, 0, 1) * 1.3
  return {
    min: AUTO_DRAW_MIN_CANVAS_STEP * px * factor,
    max: AUTO_DRAW_MAX_CANVAS_STEP * px * factor,
  }
}

const createMulberry32 = (seed: number) => {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export const createAutoDrawWalk = ({
  width,
  height,
  seed = 1,
  pxScale = 1,
  settings,
  trace,
}: {
  width: number
  height: number
  seed?: number
  pxScale?: number
  settings?: () => AutoDrawSettings
  trace?: () => { alphaAt: (x: number, y: number) => number } | null
}): AutoDrawWalk => {
  const rng = createMulberry32(seed)
  const minX = 0.5
  const maxX = Math.max(minX, width - 0.5)
  const minY = 0.5
  const maxY = Math.max(minY, height - 0.5)
  let x = clamp(width / 2, minX, maxX)
  let y = clamp(height / 2, minY, maxY)
  let heading = rng() * TAU
  const segments: Array<{
    kind: 'arc' | 'straight'
    sign: number
    radius: number
    bend: number
    angleLeft: number
    distanceLeft: number
  }> = []
  let stepLen = 0
  let speedTarget = 0
  let speedUnit = 0.5
  let stepsUntilSpeed = 1
  let forceTarget = 0.22
  let force = 0.22
  let forcePhaseLeft = 1
  let forceBand = 0
  let forceUnit = 0.3
  let altitudeAngle = 0.9
  let azimuthAngle = rng() * TAU
  let twist = rng() * TAU
  let tangentialTarget = 0
  let tangentialPressure = 0
  let primed = false
  let activeTuning: AutoDrawSettings = { ...DEFAULT_AUTODRAW_SETTINGS }
  const shorter = Math.min(maxX - minX, maxY - minY)

  const curveScaleNow = () => 0.25 + clamp(activeTuning.curves, 0, 1) * 1.5

  const enqueueArc = (turn: number, length: number, maxStep: number) => {
    const minRadius = maxStep * 2.2
    let radius = Math.abs(length / Math.max(0.05, Math.abs(turn)))
    if (radius < minRadius) radius = minRadius
    const sign = turn < 0 ? -1 : 1
    const scale = Math.max(0.05, curveScaleNow())
    segments.push({
      kind: 'arc',
      sign,
      radius,
      bend: sign / radius / scale,
      angleLeft: length / radius,
      distanceLeft: 0,
    })
  }

  const enqueueStraight = (length: number) => {
    segments.push({
      kind: 'straight',
      sign: 1,
      radius: 1,
      bend: 0,
      angleLeft: 0,
      distanceLeft: length,
    })
  }

  const signed = () => (rng() < 0.5 ? -1 : 1)

  const pickPhrase = (maxStep: number) => {
    const curveScale = 0.25 + clamp(activeTuning.curves, 0, 1) * 1.5
    const loopChance = clamp(activeTuning.loops, 0, 1)
    const straightChance = clamp(activeTuning.straights, 0, 1)
    const roll = rng()
    if (roll < loopChance) {
      const radius = Math.max(shorter * (0.055 + rng() * 0.08), maxStep * 2.2)
      const scale = Math.max(0.05, curveScaleNow())
      const loopSign = signed()
      segments.push({
        kind: 'arc',
        sign: loopSign,
        radius,
        bend: loopSign / radius / scale,
        angleLeft: TAU * (0.7 + rng() * 0.4),
        distanceLeft: 0,
      })
      enqueueArc(
        signed() * (0.4 + rng() * 0.9) * curveScale,
        shorter * (0.08 + rng() * 0.12),
        maxStep
      )
      return
    }
    const afterLoop = (roll - loopChance) / Math.max(0.001, 1 - loopChance)
    if (afterLoop < straightChance) {
      enqueueStraight(shorter * (0.04 + straightChance * 0.16 + rng() * 0.06))
      return
    }
    const rest = (afterLoop - straightChance) / Math.max(0.001, 1 - straightChance)
    if (rest < 0.4) {
      enqueueArc(
        signed() * (0.35 + rng() * 0.85) * curveScale,
        shorter * (0.16 + rng() * 0.24),
        maxStep
      )
    } else if (rest < 0.72) {
      enqueueArc(
        signed() * (1.05 + rng() * 1.5) * curveScale,
        shorter * (0.07 + rng() * 0.14),
        maxStep
      )
    } else {
      const bends = 2 + Math.floor(rng() * 4)
      let bendSign = signed()
      for (let i = 0; i < bends; i++) {
        enqueueArc(
          bendSign * (0.55 + rng() * 1.15) * curveScale,
          shorter * (0.035 + rng() * 0.07),
          maxStep
        )
        bendSign = -bendSign
      }
    }
  }

  const next = (options?: AutoDrawStepOptions): AutoDrawSample => {
    activeTuning = normalizeAutoDrawSettings(settings?.() ?? DEFAULT_AUTODRAW_SETTINGS)
    const limits = autoDrawStepLimits(options?.pxScale ?? pxScale, activeTuning.speed)
    if (!primed) {
      primed = true
      stepLen = (limits.min + limits.max) / 2
      speedTarget = stepLen
    }

    stepsUntilSpeed -= 1
    if (stepsUntilSpeed <= 0) {
      speedUnit = rng()
      stepsUntilSpeed = 16 + Math.floor(rng() * 70)
    }
    const span = (limits.max - limits.min) * activeTuning.variation
    const low = (limits.min + limits.max) / 2 - span / 2
    speedTarget = low + span * speedUnit
    stepLen = clamp(stepLen + (speedTarget - stepLen) * 0.18, limits.min, limits.max)

    if (segments.length === 0) pickPhrase(limits.max)
    const segment = segments[0]
    if (segment.kind === 'arc') {
      const turn = clamp(segment.bend * curveScaleNow() * stepLen, -0.42, 0.42)
      heading += turn
      segment.angleLeft -= Math.abs(turn)
      if (segment.angleLeft <= 0) segments.shift()
    } else {
      segment.distanceLeft -= stepLen
      if (segment.distanceLeft <= 0) segments.shift()
    }
    heading += (rng() - 0.5) * 0.01
    if (activeTuning.traceBelow) {
      const guide = trace?.()
      if (guide) {
        heading = steerHeadingTowardInk(heading, x, y, stepLen, activeTuning.speed, guide.alphaAt)
      }
    }

    const pad = limits.max * 1.25
    let steerX = 0
    let steerY = 0
    if (x < minX + pad) steerX = 1 - (x - minX) / pad
    else if (x > maxX - pad) steerX = -(1 - (maxX - x) / pad)
    if (y < minY + pad) steerY = 1 - (y - minY) / pad
    else if (y > maxY - pad) steerY = -(1 - (maxY - y) / pad)
    if (steerX !== 0 || steerY !== 0) {
      heading = steerAngle(heading, Math.atan2(steerY, steerX), 0.22)
    }

    let nx = x + Math.cos(heading) * stepLen
    let ny = y + Math.sin(heading) * stepLen
    if (nx < minX || nx > maxX) {
      heading = Math.PI - heading
      nx = x + Math.cos(heading) * stepLen
      ny = y + Math.sin(heading) * stepLen
    }
    if (ny < minY || ny > maxY) {
      heading = -heading
      nx = x + Math.cos(heading) * stepLen
      ny = y + Math.sin(heading) * stepLen
    }
    x = clamp(nx, minX, maxX)
    y = clamp(ny, minY, maxY)

    forcePhaseLeft -= 1
    if (forcePhaseLeft <= 0) {
      const pick = rng()
      forceBand = pick < 0.62 ? 0 : pick < 0.9 ? 1 : 2
      forceUnit = rng()
      forcePhaseLeft = 20 + Math.floor(rng() * 80)
    }
    const light = 0.14 + forceUnit * 0.16
    const mid = 0.28 + forceUnit * 0.2
    const hard = 0.52 + forceUnit * 0.32
    const base = forceBand === 0 ? light : forceBand === 1 ? mid : hard
    forceTarget = clamp(
      base + (activeTuning.pressure - 0.35) * 0.9,
      AUTO_DRAW_FORCE_MIN,
      AUTO_DRAW_FORCE_MAX
    )
    force = clamp(force + (forceTarget - force) * 0.12, AUTO_DRAW_FORCE_MIN, AUTO_DRAW_FORCE_MAX)
    const tiltCenter =
      AUTO_DRAW_ALTITUDE_MIN + (AUTO_DRAW_ALTITUDE_MAX - AUTO_DRAW_ALTITUDE_MIN) * activeTuning.tilt
    altitudeAngle = clamp(
      altitudeAngle + (tiltCenter - altitudeAngle) * 0.08 + (rng() - 0.5) * 0.015,
      AUTO_DRAW_ALTITUDE_MIN,
      AUTO_DRAW_ALTITUDE_MAX
    )
    const spin = 0.02 + activeTuning.twist * 0.28
    azimuthAngle = wrapPositive(azimuthAngle + (rng() - 0.5) * spin)
    twist = wrapPositive(twist + (rng() - 0.5) * spin * 0.75)
    tangentialTarget = clamp(
      tangentialTarget + (rng() - 0.5) * 0.08,
      -AUTO_DRAW_TANGENTIAL_LIMIT,
      AUTO_DRAW_TANGENTIAL_LIMIT
    )
    tangentialPressure = clamp(
      tangentialPressure + (tangentialTarget - tangentialPressure) * 0.25,
      -AUTO_DRAW_TANGENTIAL_LIMIT,
      AUTO_DRAW_TANGENTIAL_LIMIT
    )

    return {
      x,
      y,
      force,
      altitudeAngle,
      azimuthAngle,
      twist,
      tangentialPressure,
    }
  }

  return { next }
}
