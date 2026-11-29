import { describe, expect, it } from 'vitest'
import Params from 'main/Params'
import { TOUCH_TYPE_STYLUS } from 'main/constants'
import { editorDefaultConfig } from 'pages/Editor/config'
import {
  AUTO_DRAW_SAMPLE_MS,
  canRunAutoDraw,
  createAutoDrawController,
  isAutoDrawBrushTool,
} from 'pages/Editor/autoDraw/autoDrawController'
import { createInitialEditorState, type PointerTouchEvent } from 'pages/Editor/editorTypes'
import { updateCurrentTouchType } from 'pages/Editor/editorStrokeSession'
import {
  AUTO_DRAW_ALTITUDE_MAX,
  AUTO_DRAW_ALTITUDE_MIN,
  AUTO_DRAW_FORCE_MAX,
  AUTO_DRAW_FORCE_MIN,
} from 'pages/Editor/autoDraw/autoDrawWalk'

describe('autoDrawController', () => {
  it('streams one stylus stroke at 120 Hz and stops on toggle, invalid tools, and tool changes', () => {
    const previousPxScale = Params.pxScale
    Params.pxScale = 2
    const events: Array<{ type: string; event: PointerTouchEvent }> = []
    let flushed = 0
    const session = {
      onStepTouchStart: (event: PointerTouchEvent) => events.push({ type: 'start', event }),
      onStepTouchMove: (event: PointerTouchEvent) => events.push({ type: 'move', event }),
      onStepTouchEnd: (event: PointerTouchEvent) => events.push({ type: 'end', event }),
      flushPendingStrokeHistory: () => {
        flushed += 1
        return Promise.resolve()
      },
    }
    let pending: ((time: number) => void) | null = null
    const requestFrame = (cb: (time: number) => void) => {
      pending = cb
      return 1
    }
    const cancelFrame = () => {
      pending = null
    }
    const fire = (time: number) => {
      const cb = pending
      pending = null
      cb?.(time)
    }

    const state = createInitialEditorState(editorDefaultConfig, 0.5)
    state.pageOpened = true
    state.currentLayerIsActive = true
    state.currentToolProps.name = 'pencil'
    state.canvas.width = 2000
    state.canvas.height = 1600
    state.canvas.scale = 1
    state.canvas.initialScale = 1
    const initialCanvas = { ...state.canvas }

    try {
      expect(isAutoDrawBrushTool('pencil')).toBe(true)
      expect(isAutoDrawBrushTool('bucket')).toBe(false)
      expect(canRunAutoDraw(state)).toBe(true)

      const activeFlags: boolean[] = []
      const controller = createAutoDrawController({
        state,
        initialCanvas,
        session,
        onActiveChange: (active) => activeFlags.push(active),
        requestFrame,
        cancelFrame,
      })

      state.currentToolProps.name = 'pipette'
      expect(controller.start()).toBe(false)
      expect(events).toHaveLength(0)
      expect(state.autoDrawActive).toBe(false)

      state.currentToolProps.name = 'pencil'
      expect(controller.start()).toBe(true)
      expect(state.autoDrawActive).toBe(true)
      expect(activeFlags).toEqual([true])
      fire(1000)
      expect(events.map((entry) => entry.type)).toEqual(['start'])
      const start = events[0].event
      expect(start.touchType).toBe(TOUCH_TYPE_STYLUS)
      expect(start.pointerType).toBe('pen')
      expect(start.synthetic).toBe(true)
      expect(start.hasTwist).toBe(true)
      expect(start.force).toBeGreaterThanOrEqual(AUTO_DRAW_FORCE_MIN)
      expect(start.force).toBeLessThanOrEqual(AUTO_DRAW_FORCE_MAX)
      expect(start.altitudeAngle).toBeGreaterThanOrEqual(AUTO_DRAW_ALTITUDE_MIN)
      expect(start.altitudeAngle).toBeLessThanOrEqual(AUTO_DRAW_ALTITUDE_MAX)
      expect(typeof start.azimuthAngle).toBe('number')
      expect(typeof start.twist).toBe('number')
      expect(typeof start.tangentialPressure).toBe('number')
      expect(start.timeStamp).toBeCloseTo(AUTO_DRAW_SAMPLE_MS, 5)

      fire(1000 + 40)
      const move = events[events.length - 1]
      expect(move.type).toBe('move')
      expect(move.event.coalescedSamples?.length).toBeGreaterThan(1)
      const stamps = move.event.coalescedSamples || []
      for (let i = 1; i < stamps.length; i++) {
        expect((stamps[i].timeStamp || 0) - (stamps[i - 1].timeStamp || 0)).toBeCloseTo(
          AUTO_DRAW_SAMPLE_MS,
          5
        )
      }

      state.currentToolProps.name = 'marker'
      fire(1100)
      expect(events[events.length - 1].type).toBe('end')
      expect(controller.isActive()).toBe(false)
      expect(state.autoDrawActive).toBe(false)
      expect(flushed).toBe(1)
      expect(activeFlags).toEqual([true, false])

      state.currentToolProps.name = 'eraser'
      expect(controller.toggle()).toBeUndefined()
      expect(controller.isActive()).toBe(true)
      fire(2000)
      controller.toggle()
      expect(events[events.length - 1].type).toBe('end')
      expect(controller.isActive()).toBe(false)
      expect(flushed).toBe(2)
    } finally {
      Params.pxScale = previousPxScale
    }
  })

  it('does not switch the device into stylus pan mode', () => {
    const state = createInitialEditorState(editorDefaultConfig, 0.5)
    updateCurrentTouchType(state, { touchType: TOUCH_TYPE_STYLUS, synthetic: true })
    expect(state.currentDeviceHasStylus).toBe(false)
    updateCurrentTouchType(state, { touchType: TOUCH_TYPE_STYLUS })
    expect(state.currentDeviceHasStylus).toBe(true)
  })
})
