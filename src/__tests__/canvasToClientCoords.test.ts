import { describe, expect, it } from 'vitest'
import Params from 'main/Params'
import { editorDefaultConfig } from 'pages/Editor/config'
import { createInitialEditorState } from 'pages/Editor/editorTypes'
import { canvasToClientCoords, getMouseCoords } from 'pages/Editor/editorViewport'

describe('canvasToClientCoords', () => {
  it('round-trips through getMouseCoords with and without zoom and rotation', () => {
    const previousPxScale = Params.pxScale
    Params.pxScale = 2
    try {
      const state = createInitialEditorState(editorDefaultConfig, 0.5)
      const initialCanvas = {
        ...state.canvas,
        scale: 1,
        rotation: 0,
        translateX: 0,
        translateY: 0,
      }
      state.canvas.width = 2400
      state.canvas.height = 1800
      state.canvas.offset = { left: 48, top: 72, right: 0, bottom: 0 }
      state.canvas.originCoordX = 120
      state.canvas.originCoordY = 80
      state.canvas.scale = 1
      state.canvas.rotation = 0
      state.canvas.translateX = 0
      state.canvas.translateY = 0

      const points = [
        [20, 20],
        [400.5, 250.2],
        [1200, 900],
        [2000.4, 1400.6],
      ]
      for (const [x, y] of points) {
        const client = canvasToClientCoords(state, initialCanvas, x, y)
        const [backX, backY] = getMouseCoords(state, initialCanvas, {
          clientX: client.clientX,
          clientY: client.clientY,
          pageX: client.clientX,
          pageY: client.clientY,
        })
        expect(Math.abs(backX - x)).toBeLessThan(0.2)
        expect(Math.abs(backY - y)).toBeLessThan(0.2)
      }

      state.canvas.scale = 2.4
      state.canvas.rotation = 33
      state.canvas.translateX = 40
      for (const [x, y] of points) {
        const client = canvasToClientCoords(state, initialCanvas, x, y)
        const [backX, backY] = getMouseCoords(state, initialCanvas, {
          clientX: client.clientX,
          clientY: client.clientY,
          pageX: client.clientX,
          pageY: client.clientY,
        })
        expect(Math.abs(backX - x)).toBeLessThan(1.5)
        expect(Math.abs(backY - y)).toBeLessThan(1.5)
      }
    } finally {
      Params.pxScale = previousPxScale
    }
  })
})
