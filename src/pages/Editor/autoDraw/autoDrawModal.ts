import './autoDrawModal.css'

import Params from 'main/Params'
import { preventDefault } from 'utils/domUtils'
import { mount } from 'ui/mount'
import { addHorizontalDragSliderHandler } from 'utils/uiUtils'
import { editorCalls } from 'pages/Editor/editorCalls'
import {
  getAutoDrawSettings,
  updateAutoDrawSetting,
  type AutoDrawSettings,
} from './autoDrawSettings'
import { AutoDrawModalView, createAutoDrawModalRefs } from './AutoDrawModalView'

const refs = createAutoDrawModalRefs()
let mounted = false
let running = false

const paintSlider = (key: keyof AutoDrawSettings, value: number) => {
  const slider = refs.sliders[key]
  const percent = Math.round(value * 100)
  if (slider.cursor) slider.cursor.style.left = `${percent}%`
  if (slider.value) slider.value.textContent = `${percent}`
}

const paint = () => {
  const settings = getAutoDrawSettings()
  ;(Object.keys(settings) as Array<keyof AutoDrawSettings>).forEach((key) => {
    paintSlider(key, settings[key])
  })
  if (refs.runButton) refs.runButton.textContent = running ? 'Stop' : 'Start'
}

export const openAutoDrawModal = () => {
  paint()
  refs.root?.classList.remove('displayNone')
}

const closeAutoDrawModal = () => {
  refs.root?.classList.add('displayNone')
}

export const syncAutoDrawModalRunning = (active: boolean) => {
  running = active
  if (refs.runButton) refs.runButton.textContent = active ? 'Stop' : 'Start'
  if (active) openAutoDrawModal()
  else closeAutoDrawModal()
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
  refs.runButton?.addEventListener(Params.eventStart, (event) => {
    preventDefault(event)
    event.stopPropagation()
    editorCalls.toggleAutoDraw()
  })
  ;(Object.keys(refs.sliders) as Array<keyof AutoDrawSettings>).forEach((key) => {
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
