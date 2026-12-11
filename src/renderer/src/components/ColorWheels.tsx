import { useEffect, useRef } from 'react'
import { wheelAt, wheelSpot, wheelText } from '../../../shared/fx'
import { cleanWheels, ClipWheels, ColorWheel, WHEEL_RANGES, WheelRange } from '../../../shared/project'

// The three color wheels of the Clip tab: Shadows, Midtones, Highlights.
// Each wheel pushes a color into one part of the picture: the dark parts, the middle, or the
// bright parts. The dot starts in the middle (no color). Press or drag toward a color: the
// direction is the color, the distance from the middle is how strongly it shows.
// This is how film looks are made (teal in the shadows under warm highlights, say). The maths
// is in shared/fx.ts, the same for the preview, the export and a saved LUT.
//
// How it handles:
//   press / drag     the dot goes where the mouse is
//   Shift + drag     fine steps (the dot moves a fifth as far as the mouse)
//   double-click     that wheel back to the middle (off)
// One press, drag or double-click is one undo step. The owner (GradeControls) is told "live"
// while the mouse is down and "done" a moment after it is let go, so that the two clicks of a
// double-click do not become undo steps of their own.
const SIZE = 84 // the wheel on screen, in pixels
const REACH = SIZE / 2 - 7 // how far the dot goes from the middle
const OFF = 3 // closer to the middle than this = no color
const SETTLE = 320 // ms after letting go before the change is final

const INFO: Record<WheelRange, { label: string; hint: string }> = {
  shadows: { label: 'Shadows', hint: 'Colors the dark parts of the picture; the bright parts stay as they are.' },
  mids: { label: 'Midtones', hint: 'Colors the middle of the picture (faces, most of a scene); pure black and pure white stay as they are.' },
  highlights: { label: 'Highlights', hint: 'Colors the bright parts of the picture; the dark parts stay as they are.' }
}
const HOW = 'Press or drag toward a color: further from the middle is stronger. Hold Shift for fine steps. Double-click to take the color off.'

export function ColorWheels(p: { wheels?: ClipWheels; onLive: (w: ClipWheels | undefined) => void; onDone: () => void }) {
  const now = cleanWheels(p.wheels) || {}
  const settle = useRef<number | undefined>(undefined)
  const done = useRef(p.onDone)
  done.current = p.onDone
  // (a change still waiting to become final does so when the wheels go away: another clip, another tab)
  useEffect(
    () => () => {
      if (settle.current !== undefined) {
        window.clearTimeout(settle.current)
        done.current()
      }
    },
    []
  )
  const hold = () => {
    window.clearTimeout(settle.current)
    settle.current = undefined
  }
  const release = () => {
    hold()
    settle.current = window.setTimeout(() => {
      settle.current = undefined
      done.current()
    }, SETTLE)
  }
  const put = (range: WheelRange, w: ColorWheel | null) => p.onLive(cleanWheels({ ...now, [range]: w }))
  return (
    <>
      <div className="wheels">
        {WHEEL_RANGES.map((range) => (
          <Wheel key={range} range={range} value={now[range]} onHold={hold} onLive={(w) => put(range, w)} onRelease={release} />
        ))}
      </div>
      <p className="muted small wheels-note">
        Each wheel pushes a color into one part of the picture. Drag a dot toward a color; double-click a wheel to take its color off. Film looks are often two of them together, such as teal shadows with orange highlights.
      </p>
    </>
  )
}

function Wheel(p: { range: WheelRange; value?: ColorWheel; onHold: () => void; onLive: (w: ColorWheel | null) => void; onRelease: () => void }) {
  // the dot while the mouse is down: where it is (pixels from the middle) and where the mouse last was
  const drag = useRef<{ x: number; y: number; mx: number; my: number } | null>(null)
  const spot = wheelSpot(p.value, REACH)
  const info = INFO[p.range]
  const at = (x: number, y: number): ColorWheel | null => (Math.hypot(x, y) < OFF ? null : wheelAt(x, y, REACH))
  const down = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    p.onHold()
    const box = e.currentTarget.getBoundingClientRect()
    const here = { x: e.clientX - (box.left + box.width / 2), y: e.clientY - (box.top + box.height / 2) }
    // Shift: the dot stays where it is and moves in fine steps from there. Otherwise it comes to the mouse.
    const start = e.shiftKey ? spot : here
    drag.current = { x: start.x, y: start.y, mx: e.clientX, my: e.clientY }
    if (!e.shiftKey) p.onLive(at(here.x, here.y))
  }
  const move = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (!d) return
    const k = e.shiftKey ? 0.2 : 1
    let x = d.x + (e.clientX - d.mx) * k
    let y = d.y + (e.clientY - d.my) * k
    // (the dot stops at the rim, and turns back as soon as the mouse does)
    const far = Math.hypot(x, y)
    if (far > REACH) {
      x = (x / far) * REACH
      y = (y / far) * REACH
    }
    drag.current = { x, y, mx: e.clientX, my: e.clientY }
    p.onLive(at(x, y))
  }
  const up = () => {
    if (!drag.current) return
    drag.current = null
    p.onRelease()
  }
  return (
    <div className={`wheel-box ${p.value ? 'on' : ''}`} data-wheel={p.range}>
      <div className="wheel-name">{info.label}</div>
      <div
        className="wheel"
        style={{ width: SIZE, height: SIZE }}
        title={`${info.hint}\n${HOW}`}
        data-reach={REACH}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onDoubleClick={() => {
          drag.current = null
          p.onHold()
          p.onLive(null)
          p.onRelease()
        }}
      >
        <div className="wheel-cross" />
        <div className="wheel-dot" style={{ left: `calc(50% + ${spot.x}px)`, top: `calc(50% + ${spot.y}px)` }} data-hue={p.value?.hue ?? ''} data-amount={p.value?.amount ?? 0} />
      </div>
      <div className="wheel-val">{wheelText(p.value)}</div>
    </div>
  )
}
