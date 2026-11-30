import './autoDrawModal.css'

import Params from 'main/Params'
import { preventDefault } from 'utils/domUtils'
import { mount } from 'ui/mount'
import { addHorizontalDragSliderHandler } from 'utils/uiUtils'
import { editorCalls } from 'pages/Editor/editorCalls'
import {
  getAutoDrawSettings,
  setAutoDrawTraceBelow,
  updateAutoDrawSetting,
  type AutoDrawSliderKey,
} from './autoDrawSettings'
import { refreshTraceSnapshot, traceLayerBelowAvailable } from './autoDrawTrace'
import { AutoDrawModalView, createAutoDrawModalRefs } from './AutoDrawModalView'

const refs = createAutoDrawModalRefs()
let mounted = false
let running = false

const paintSlider = (key: AutoDrawSliderKey, value: number) => {
  const slider = refs.sliders[key]
  const percent = Math.round(value * 100)
  if (slider.cursor) slider.cursor.style.left = `${percent}%`
  if (slider.value) slider.value.textContent = `${percent}`
}

const paint = () => {
  const settings = getAutoDrawSettings()
  const available = traceLayerBelowAvailable()
  ;(Object.keys(refs.sliders) as AutoDrawSliderKey[]).forEach((key) => {
    paintSlider(key, settings[key])
  })
  refs.traceToggle?.classList.toggle('is-disabled', !available)
  refs.traceToggle?.classList.toggle('is-on', available && settings.traceBelow)
  refs.traceToggle?.setAttribute(
    'aria-checked',
    available && settings.traceBelow ? 'true' : 'false'
  )
  refs.traceToggle?.setAttribute('aria-disabled', available ? 'false' : 'true')
  refs.startButton?.classList.toggle('is-disabled', running)
  refs.stopButton?.classList.toggle('is-disabled', !running)
}

const openAutoDrawModal = () => {
  refreshTraceSnapshot()
  paint()
  refs.root?.classList.remove('displayNone')
}

const closeAutoDrawModal = () => {
  refs.root?.classList.add('displayNone')
}

export const toggleAutoDrawModal = () => {
  if (refs.root?.classList.contains('displayNone')) openAutoDrawModal()
  else closeAutoDrawModal()
}

export const syncAutoDrawModalRunning = (active: boolean) => {
  running = active
  refs.startButton?.classList.toggle('is-disabled', active)
  refs.stopButton?.classList.toggle('is-disabled', !active)
}

export const mountAutoDrawModal = (container: HTMLElement) => {
  if (mounted) return
  mounted = true
  mount(container, AutoDrawModalView({ refs }))
  refs.card?.addEventListener(Params.eventStart, (event) => {
    event.stopPropagation()
  })
  refs.closeButton?.addEventListener(Params.eventStart, (event) => {
    preventDefault(event)
    event.stopPropagation()
    closeAutoDrawModal()
  })
  refs.traceToggle?.addEventListener(Params.eventStart, (event) => {
    preventDefault(event)
    event.stopPropagation()
    if (!traceLayerBelowAvailable()) return
    setAutoDrawTraceBelow(!getAutoDrawSettings().traceBelow)
    refreshTraceSnapshot()
    paint()
  })
  refs.startButton?.addEventListener(Params.eventStart, (event) => {
    preventDefault(event)
    event.stopPropagation()
    if (running) return
    editorCalls.toggleAutoDraw()
  })
  refs.stopButton?.addEventListener(Params.eventStart, (event) => {
    preventDefault(event)
    event.stopPropagation()
    if (!running) return
    editorCalls.toggleAutoDraw()
  })
  ;(Object.keys(refs.sliders) as AutoDrawSliderKey[]).forEach((key) => {
    const slider = refs.sliders[key]
    if (!slider.cursor || !slider.slider) return
    addHorizontalDragSliderHandler(
      slider.cursor,
      slider.slider,
      (value: number) => {
        const next = Math.min(1, Math.max(0, value / 100))
        updateAutoDrawSetting(key, next)
        paintSlider(key, next)
      },
      100,
      0,
      false,
      0
    )
  })
  paint()
}
