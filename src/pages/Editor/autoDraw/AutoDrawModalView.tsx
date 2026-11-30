import { h } from 'ui/jsx-runtime'
import type { AutoDrawSliderKey } from './autoDrawSettings'

interface AutoDrawSliderRefs {
  slider: HTMLElement | null
  cursor: HTMLElement | null
  value: HTMLElement | null
}

interface AutoDrawModalRefs {
  root: HTMLElement | null
  card: HTMLElement | null
  closeButton: HTMLElement | null
  startButton: HTMLElement | null
  stopButton: HTMLElement | null
  traceToggle: HTMLElement | null
  sliders: Record<AutoDrawSliderKey, AutoDrawSliderRefs>
}

const LEFT_SLIDERS: Array<{ key: AutoDrawSliderKey; label: string }> = [
  { key: 'speed', label: 'Speed' },
  { key: 'variation', label: 'Variation' },
  { key: 'curves', label: 'Curves' },
  { key: 'loops', label: 'Loops' },
]

const RIGHT_SLIDERS: Array<{ key: AutoDrawSliderKey; label: string }> = [
  { key: 'pressure', label: 'Pressure' },
  { key: 'tilt', label: 'Tilt' },
  { key: 'twist', label: 'Twist' },
  { key: 'straights', label: 'Straights' },
]

const ALL_SLIDERS = [...LEFT_SLIDERS, ...RIGHT_SLIDERS]

const emptySlider = (): AutoDrawSliderRefs => ({ slider: null, cursor: null, value: null })

export const createAutoDrawModalRefs = (): AutoDrawModalRefs => ({
  root: null,
  card: null,
  closeButton: null,
  startButton: null,
  stopButton: null,
  traceToggle: null,
  sliders: Object.fromEntries(ALL_SLIDERS.map(({ key }) => [key, emptySlider()])) as Record<
    AutoDrawSliderKey,
    AutoDrawSliderRefs
  >,
})

const SliderColumn = ({
  refs,
  sliders,
}: {
  refs: AutoDrawModalRefs
  sliders: Array<{ key: AutoDrawSliderKey; label: string }>
}) => (
  <div class="auto-draw-modal__column">
    {sliders.map(({ key, label }) => (
      <div class="auto-draw-modal__row">
        <div class="auto-draw-modal__label">
          <span>{label}</span>
          <span
            ref={(el) => {
              refs.sliders[key].value = el
            }}
          />
        </div>
        <div
          class="horizontal-slider auto-draw-modal__slider"
          ref={(el) => {
            refs.sliders[key].slider = el
          }}
        >
          <div
            ref={(el) => {
              refs.sliders[key].cursor = el
            }}
          />
        </div>
      </div>
    ))}
  </div>
)

export const AutoDrawModalView = ({ refs }: { refs: AutoDrawModalRefs }) => (
  <div
    class="auto-draw-modal displayNone"
    ref={(el) => {
      refs.root = el
    }}
  >
    <div
      class="auto-draw-modal__card"
      ref={(el) => {
        refs.card = el
      }}
    >
      <div class="auto-draw-modal__header">
        <span>Random drawing</span>
        <div
          class="auto-draw-modal__close"
          role="button"
          aria-label="Close"
          ref={(el) => {
            refs.closeButton = el
          }}
        >
          ×
        </div>
      </div>
      <div
        class="auto-draw-modal__trace"
        role="switch"
        aria-checked="false"
        aria-disabled="true"
        ref={(el) => {
          refs.traceToggle = el
        }}
      >
        <span>Trace layer below</span>
        <span class="auto-draw-modal__trace-knob" />
      </div>
      <div class="auto-draw-modal__columns">
        <SliderColumn refs={refs} sliders={LEFT_SLIDERS} />
        <SliderColumn refs={refs} sliders={RIGHT_SLIDERS} />
      </div>
      <div class="auto-draw-modal__actions">
        <div
          class="auto-draw-modal__run"
          role="button"
          ref={(el) => {
            refs.startButton = el
          }}
        >
          Start
        </div>
        <div
          class="auto-draw-modal__run auto-draw-modal__stop"
          role="button"
          ref={(el) => {
            refs.stopButton = el
          }}
        >
          Stop
        </div>
      </div>
    </div>
  </div>
)
