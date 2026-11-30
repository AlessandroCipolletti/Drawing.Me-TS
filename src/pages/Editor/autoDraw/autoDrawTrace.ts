import {
  getCurrentSelectedLayerId,
  state,
  type LayerRecord,
} from 'pages/Editor/components/Layers/layersState'
import { getAutoDrawSettings } from './autoDrawSettings'

const STRIDE = 4

interface AlphaGrid {
  layerId: string
  width: number
  height: number
  gridWidth: number
  alpha: Uint8Array
}

let grid: AlphaGrid | null = null

const layerHasInk = (layer: LayerRecord) =>
  Number.isFinite(layer.minX) &&
  Number.isFinite(layer.minY) &&
  Number.isFinite(layer.maxX) &&
  Number.isFinite(layer.maxY) &&
  layer.minX <= layer.maxX &&
  layer.minY <= layer.maxY

const findLayerBelowSelected = (): LayerRecord | null => {
  const current = state.layers[getCurrentSelectedLayerId()]
  if (!current) return null
  let below: LayerRecord | null = null
  for (const layer of Object.values(state.layers)) {
    if (layer.id === current.id || layer.order >= current.order) continue
    if (!below || layer.order > below.order) below = layer
  }
  return below
}

export const traceLayerBelowAvailable = () => {
  const below = findLayerBelowSelected()
  return Boolean(below && layerHasInk(below))
}

export const refreshTraceSnapshot = () => {
  grid = null
  const below = findLayerBelowSelected()
  if (!below || !layerHasInk(below)) return
  const source = below.displayCanvas ?? below.canvas
  const width = source.width
  const height = source.height
  const context = source.context
  if (!context || width < 1 || height < 1) return
  let image: ImageData
  try {
    image = context.getImageData(0, 0, width, height)
  } catch {
    return
  }
  const gridWidth = Math.ceil(width / STRIDE)
  const gridHeight = Math.ceil(height / STRIDE)
  const alpha = new Uint8Array(gridWidth * gridHeight)
  for (let gy = 0; gy < gridHeight; gy++) {
    const y = Math.min(height - 1, gy * STRIDE)
    for (let gx = 0; gx < gridWidth; gx++) {
      const x = Math.min(width - 1, gx * STRIDE)
      alpha[gy * gridWidth + gx] = image.data[(y * width + x) * 4 + 3]
    }
  }
  grid = { layerId: below.id, width, height, gridWidth, alpha }
}

const alphaAtTrace = (x: number, y: number) => {
  if (!grid) return 0
  if (x < 0 || y < 0 || x >= grid.width || y >= grid.height) return 0
  const gx = Math.min(grid.gridWidth - 1, Math.floor(x / STRIDE))
  const gy = Math.floor(y / STRIDE)
  const index = gy * grid.gridWidth + gx
  const value = grid.alpha[index]
  return value ? value / 255 : 0
}

export const getTraceGuide = (): { alphaAt: (x: number, y: number) => number } | null => {
  if (!getAutoDrawSettings().traceBelow || !grid) return null
  const below = findLayerBelowSelected()
  if (!below || !layerHasInk(below) || below.id !== grid.layerId) return null
  return { alphaAt: alphaAtTrace }
}

const TAU = Math.PI * 2

const clamp = (value: number, min: number, max: number) =>
  value < min ? min : value > max ? max : value

/**
 * Sum a gravitational pull from nearby alpha. Each sample contributes
 * mass / distance², so a cluster of opaque pixels pulls harder than one pixel.
 * Slow movement may turn farther toward that pull. Fast movement still feels it,
 * but each long step can carry the stroke farther off the mass.
 */
export const steerHeadingTowardInk = (
  heading: number,
  x: number,
  y: number,
  stepLen: number,
  speed: number,
  alphaAt: (x: number, y: number) => number
) => {
  const pace = clamp(speed, 0, 1)
  const reach = 760 + pace * 220
  const cell = 20
  let fx = 0
  let fy = 0
  for (let sy = y - reach; sy <= y + reach; sy += cell) {
    for (let sx = x - reach; sx <= x + reach; sx += cell) {
      const dx = sx - x
      const dy = sy - y
      const dist2 = dx * dx + dy * dy
      if (dist2 < 144 || dist2 > reach * reach) continue
      const mass = alphaAt(sx, sy)
      if (mass <= 0) continue
      const dist = Math.sqrt(dist2)
      const weight = mass / dist2
      fx += (dx / dist) * weight
      fy += (dy / dist) * weight
    }
  }
  const magnitude = Math.hypot(fx, fy)
  if (magnitude < 1e-8) return heading
  const feel = magnitude / (magnitude + 0.000012)
  let diff = Math.atan2(fy, fx) - heading
  while (diff > Math.PI) diff -= TAU
  while (diff < -Math.PI) diff += TAU
  const paceLimit = 0.24 + (1 - pace) * 0.14
  const stepLimit = clamp(40 / Math.max(8, stepLen), 0.55, 1.2)
  const maxTurn = paceLimit * stepLimit
  const strength = 0.7 + (1 - pace) * 0.2
  return heading + clamp(diff, -maxTurn, maxTurn) * strength * feel
}
