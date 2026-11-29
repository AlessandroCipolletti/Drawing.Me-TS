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

export const autoDrawStepLimits = (pxScale = 1) => {
  const px = Math.max(0.1, pxScale || 1)
  return {
    min: AUTO_DRAW_MIN_CANVAS_STEP * px,
    max: AUTO_DRAW_MAX_CANVAS_STEP * px,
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
}: {
  width: number
  height: number
  seed?: number
  pxScale?: number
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
    angleLeft: number
    distanceLeft: number
  }> = []
  let stepLen = 0
  let speedTarget = 0
  let stepsUntilSpeed = 1
  let forceTarget = 0.45
  let force = 0.45
  let altitudeTarget = 0.9
  let altitudeAngle = 0.9
  let azimuthAngle = rng() * TAU
  let twist = rng() * TAU
  let tangentialTarget = 0
  let tangentialPressure = 0
  let primed = false
  const shorter = Math.min(maxX - minX, maxY - minY)

  const enqueueArc = (turn: number, length: number, maxStep: number) => {
    const minRadius = maxStep * 2.2
    let radius = Math.abs(length / turn)
    if (radius < minRadius) radius = minRadius
    segments.push({
      kind: 'arc',
      sign: turn < 0 ? -1 : 1,
      radius,
      angleLeft: length / radius,
      distanceLeft: 0,
    })
  }

  const enqueueStraight = (length: number) => {
    segments.push({
      kind: 'straight',
      sign: 1,
      radius: 1,
      angleLeft: 0,
      distanceLeft: length,
    })
  }

  const sign = () => (rng() < 0.5 ? -1 : 1)

  const pickPhrase = (maxStep: number) => {
    const roll = rng()
    if (roll < 0.3) {
      enqueueArc(sign() * (0.35 + rng() * 0.85), shorter * (0.16 + rng() * 0.24), maxStep)
    } else if (roll < 0.55) {
      enqueueArc(sign() * (1.05 + rng() * 1.5), shorter * (0.07 + rng() * 0.14), maxStep)
    } else if (roll < 0.78) {
      const bends = 2 + Math.floor(rng() * 4)
      let bendSign = sign()
      for (let i = 0; i < bends; i++) {
        enqueueArc(bendSign * (0.55 + rng() * 1.15), shorter * (0.035 + rng() * 0.07), maxStep)
        bendSign = -bendSign
      }
    } else if (roll < 0.9) {
      const radius = Math.max(shorter * (0.055 + rng() * 0.08), maxStep * 2.2)
      segments.push({
        kind: 'arc',
        sign: sign(),
        radius,
        angleLeft: TAU * (0.7 + rng() * 0.4),
        distanceLeft: 0,
      })
      enqueueArc(sign() * (0.4 + rng() * 0.9), shorter * (0.08 + rng() * 0.12), maxStep)
    } else {
      enqueueStraight(shorter * (0.05 + rng() * 0.12))
    }
  }

  const next = (options?: AutoDrawStepOptions): AutoDrawSample => {
    const limits = autoDrawStepLimits(options?.pxScale ?? pxScale)
    if (!primed) {
      primed = true
      stepLen = (limits.min + limits.max) / 2
      speedTarget = stepLen
    }

    stepsUntilSpeed -= 1
    if (stepsUntilSpeed <= 0) {
      speedTarget = limits.min + (limits.max - limits.min) * rng()
      stepsUntilSpeed = 16 + Math.floor(rng() * 70)
    }
    stepLen = clamp(stepLen + (speedTarget - stepLen) * 0.1, limits.min, limits.max)

    if (segments.length === 0) pickPhrase(limits.max)
    const segment = segments[0]
    if (segment.kind === 'arc') {
      const turn = clamp((segment.sign * stepLen) / segment.radius, -0.42, 0.42)
      heading += turn
      segment.angleLeft -= Math.abs(turn)
      if (segment.angleLeft <= 0) segments.shift()
    } else {
      segment.distanceLeft -= stepLen
      if (segment.distanceLeft <= 0) segments.shift()
    }
    heading += (rng() - 0.5) * 0.01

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

    forceTarget = clamp(
      forceTarget + (rng() - 0.5) * 0.16,
      AUTO_DRAW_FORCE_MIN,
      AUTO_DRAW_FORCE_MAX
    )
    force = clamp(force + (forceTarget - force) * 0.22, AUTO_DRAW_FORCE_MIN, AUTO_DRAW_FORCE_MAX)
    altitudeTarget = clamp(
      altitudeTarget + (rng() - 0.5) * 0.12,
      AUTO_DRAW_ALTITUDE_MIN,
      AUTO_DRAW_ALTITUDE_MAX
    )
    altitudeAngle = clamp(
      altitudeAngle + (altitudeTarget - altitudeAngle) * 0.2,
      AUTO_DRAW_ALTITUDE_MIN,
      AUTO_DRAW_ALTITUDE_MAX
    )
    azimuthAngle = wrapPositive(azimuthAngle + (rng() - 0.5) * 0.18)
    twist = wrapPositive(twist + (rng() - 0.5) * 0.14)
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
