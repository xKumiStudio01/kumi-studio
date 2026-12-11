// How closely the timeline is looked at (store.zoom = pixels per second). One place for every
// way of changing it that has no mouse position of its own: the = / - / \ keys and the buttons
// and slider at the right of the timeline's tools. (Ctrl + wheel keeps the spot under the mouse
// instead: Timeline.tsx `onWheel`.)
import { projectDuration } from '../../shared/project'
import { getPlayhead, getState, setState } from './store'

export const ZOOM_MIN = 0.5
export const ZOOM_MAX = 2000
export const ZOOM_STEP = 1.25 // one press of = or -, one click of + or -
const HEADER_W = 132 // the track names at the left of the timeline (Timeline.tsx)

const scroller = () => document.querySelector('.tl-scroll') as HTMLElement | null
const clamp = (z: number) => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z))

// The slider runs in ratios: every step of it zooms by the same factor, so its middle is the
// middle of what the eye sees (about 32 pixels a second), not 1000.
export const SLIDER_MAX = 1000
export const sliderOf = (zoom: number) => Math.round((SLIDER_MAX * Math.log(clamp(zoom) / ZOOM_MIN)) / Math.log(ZOOM_MAX / ZOOM_MIN))
export const zoomOfSlider = (v: number) => clamp(ZOOM_MIN * Math.pow(ZOOM_MAX / ZOOM_MIN, Math.min(SLIDER_MAX, Math.max(0, v)) / SLIDER_MAX))

// Zoom to `z` and keep one moment where it is on screen: the playhead when it is in view,
// else the middle of what is shown.
export function zoomTo(z: number): void {
  const old = getState().zoom
  const next = clamp(z)
  if (!Number.isFinite(next) || next === old) return
  const el = scroller()
  if (!el) return void setState({ zoom: next })
  const viewW = Math.max(0, el.clientWidth - HEADER_W)
  const t = getPlayhead().time
  const playheadX = t * old - el.scrollLeft
  const anchor = playheadX >= 0 && playheadX <= viewW ? t : (el.scrollLeft + viewW / 2) / old
  const x = anchor * old - el.scrollLeft // where that moment is now, from the left edge of the lanes
  setState({ zoom: next })
  const place = () => (el.scrollLeft = Math.max(0, anchor * next - x))
  place() // (right away when the timeline is already as wide as it needs to be ...)
  requestAnimationFrame(place) // (... and again once it has been drawn at its new width)
}

export const zoomIn = () => zoomTo(getState().zoom * ZOOM_STEP)
export const zoomOut = () => zoomTo(getState().zoom / ZOOM_STEP)

// The whole timeline in view, from its start.
export function fitZoom(): void {
  const el = scroller()
  const d = projectDuration(getState().project)
  const w = (el?.clientWidth || 1200) - HEADER_W - 40
  setState({ zoom: d > 0 ? clamp(w / d) : 40 })
  if (!el) return
  el.scrollLeft = 0
  requestAnimationFrame(() => (el.scrollLeft = 0))
}
