import Params from 'main/Params'
import { TOUCH_TYPE_STYLUS } from 'main/constants'
import type { EditorCanvasState, EditorState, PointerTouchEvent } from '../editorTypes'
import { canvasToClientCoords } from '../editorViewport'
import { getAutoDrawSettings } from './autoDrawSettings'
import { createAutoDrawWalk, type AutoDrawSample } from './autoDrawWalk'
import { getTraceGuide, refreshTraceSnapshot } from './autoDrawTrace'

export const AUTO_DRAW_SAMPLE_MS = 1000 / 120
const MAX_FRAME_MS = 50
const MAX_SAMPLES_PER_FRAME = 8

const NON_BRUSH_TOOLS = new Set(['bucket', 'gradient', 'text', 'magicWand', 'pipette'])

export const isAutoDrawBrushTool = (name?: string) =>
  typeof name === 'string' && name.length > 0 && !NON_BRUSH_TOOLS.has(name)

export const canRunAutoDraw = (state: EditorState) =>
  state.pageOpened &&
  state.currentLayerIsActive &&
  !state.resizeMode.active &&
  !state.lassoMode?.active &&
  !state.colorDrop.active &&
  !state.textMode?.active &&
  !state.gradientMode?.active &&
  isAutoDrawBrushTool(state.currentToolProps?.name) &&
  state.canvas.width > 1 &&
  state.canvas.height > 1

export interface AutoDrawStrokeSession {
  onStepTouchStart: (touchEvent: PointerTouchEvent) => void
  onStepTouchMove: (touchEvent: PointerTouchEvent) => void
  onStepTouchEnd: (touchEvent: PointerTouchEvent) => void
  flushPendingStrokeHistory?: () => Promise<void>
  cancelPendingStrokeHistory?: () => void
}

export interface AutoDrawController {
  start: () => boolean
  stop: (options?: { commit?: boolean }) => Promise<void>
  toggle: () => void
  isActive: () => boolean
}

export const createAutoDrawController = ({
  state,
  initialCanvas,
  session,
  onActiveChange = () => {},
  requestFrame = (cb) => requestAnimationFrame(cb),
  cancelFrame = (id) => cancelAnimationFrame(id),
}: {
  state: EditorState
  initialCanvas: EditorCanvasState
  session: AutoDrawStrokeSession
  onActiveChange?: (active: boolean) => void
  requestFrame?: (cb: (time: number) => void) => number
  cancelFrame?: (id: number) => void
}): AutoDrawController => {
  let running = false
  let strokeOpen = false
  let frameId = 0
  let lastFrameTime = 0
  let accumulator = 0
  let virtualTime = 0
  let startedToolName = ''
  let lastEvent: PointerTouchEvent | null = null
  let walk = createAutoDrawWalk({
    width: 1,
    height: 1,
    settings: getAutoDrawSettings,
    trace: getTraceGuide,
  })

  const toPointerEvent = (sample: AutoDrawSample, timeStamp: number): PointerTouchEvent => {
    const { clientX, clientY } = canvasToClientCoords(state, initialCanvas, sample.x, sample.y)
    return {
      touchType: TOUCH_TYPE_STYLUS,
      pointerType: 'pen',
      clientX,
      clientY,
      pageX: clientX,
      pageY: clientY,
      force: sample.force,
      pressure: sample.force,
      tangentialPressure: sample.tangentialPressure,
      altitudeAngle: sample.altitudeAngle,
      azimuthAngle: sample.azimuthAngle,
      twist: sample.twist,
      hasTwist: true,
      synthetic: true,
      timeStamp,
    }
  }

  const emit = (samples: AutoDrawSample[], times: number[]) => {
    const events = samples.map((sample, index) => toPointerEvent(sample, times[index]))
    lastEvent = events[events.length - 1]
    if (!strokeOpen) {
      strokeOpen = true
      session.onStepTouchStart(events[0])
      const rest = events.slice(1)
      if (rest.length === 1) session.onStepTouchMove(rest[0])
      else if (rest.length > 1) {
        const last = rest[rest.length - 1]
        session.onStepTouchMove({ ...last, coalescedSamples: rest })
      }
      return
    }
    if (events.length === 1) {
      session.onStepTouchMove(events[0])
      return
    }
    const last = events[events.length - 1]
    session.onStepTouchMove({ ...last, coalescedSamples: events })
  }

  const stop = (options?: { commit?: boolean }): Promise<void> => {
    if (!running && !strokeOpen) return Promise.resolve()
    const commit = options?.commit !== false
    running = false
    state.autoDrawActive = false
    if (frameId) {
      cancelFrame(frameId)
      frameId = 0
    }
    onActiveChange(false)
    if (!strokeOpen) return Promise.resolve()
    strokeOpen = false
    const liftedForce = Math.max(0.12, Math.min(1, (lastEvent?.force || 0.3) * 0.45))
    const endEvent: PointerTouchEvent = lastEvent
      ? {
          ...lastEvent,
          timeStamp: (lastEvent.timeStamp || 0) + AUTO_DRAW_SAMPLE_MS,
          force: liftedForce,
        }
      : {
          touchType: TOUCH_TYPE_STYLUS,
          pointerType: 'pen',
          timeStamp: virtualTime,
          force: liftedForce,
        }
    session.onStepTouchEnd(endEvent)
    if (!commit) {
      session.cancelPendingStrokeHistory?.()
      return Promise.resolve()
    }
    return (session.flushPendingStrokeHistory?.() ?? Promise.resolve()).then(
      () => undefined,
      () => undefined
    )
  }

  const onFrame = (now: number) => {
    frameId = 0
    if (!running) return
    if (!canRunAutoDraw(state) || state.currentToolProps.name !== startedToolName) {
      void stop()
      return
    }
    const dt =
      lastFrameTime > 0
        ? Math.min(MAX_FRAME_MS, Math.max(0, now - lastFrameTime))
        : AUTO_DRAW_SAMPLE_MS
    lastFrameTime = now
    accumulator += dt
    const samples: AutoDrawSample[] = []
    const times: number[] = []
    let guard = 0
    while (accumulator >= AUTO_DRAW_SAMPLE_MS - 0.001 && guard < MAX_SAMPLES_PER_FRAME) {
      accumulator -= AUTO_DRAW_SAMPLE_MS
      virtualTime += AUTO_DRAW_SAMPLE_MS
      samples.push(
        walk.next({
          pxScale: Params.pxScale || 1,
        })
      )
      times.push(virtualTime)
      guard += 1
    }
    if (accumulator > AUTO_DRAW_SAMPLE_MS) accumulator = AUTO_DRAW_SAMPLE_MS
    if (samples.length) emit(samples, times)
    if (running) frameId = requestFrame(onFrame)
  }

  const start = () => {
    if (running) return true
    if (!canRunAutoDraw(state)) return false
    running = true
    state.autoDrawActive = true
    strokeOpen = false
    lastEvent = null
    startedToolName = state.currentToolProps.name
    accumulator = 0
    lastFrameTime = 0
    virtualTime = 0
    refreshTraceSnapshot()
    walk = createAutoDrawWalk({
      width: state.canvas.width,
      height: state.canvas.height,
      seed: (Date.now() ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0,
      pxScale: Params.pxScale || 1,
      settings: getAutoDrawSettings,
      trace: getTraceGuide,
    })
    onActiveChange(true)
    frameId = requestFrame(onFrame)
    return true
  }

  const toggle = () => {
    if (running) void stop()
    else start()
  }

  return {
    start,
    stop,
    toggle,
    isActive: () => running,
  }
}
