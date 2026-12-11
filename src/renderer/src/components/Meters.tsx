import { useEffect, useRef } from 'react'
import { engine } from '../engine'
import { getPlayhead } from '../store'

// The level meters next to the timeline: how loud the left and the right channel are right now,
// in dB below the ceiling (0). A thin line holds the latest peak for a moment. The lamp on top
// of a bar turns red when the sound went over the ceiling (it would distort in the export) and
// stays red until you click the meters.
const FLOOR = -60
const MARKS = [0, -6, -12, -18, -24, -36, -48]
const yOf = (db: number, top: number, h: number) => top + ((0 - Math.max(FLOOR, Math.min(0, db))) / (0 - FLOOR)) * h

export function Meters() {
  const ref = useRef<HTMLCanvasElement>(null)
  const st = useRef({ show: [-100, -100], hold: [-100, -100], holdAt: [0, 0], over: [false, false], last: 0 })

  useEffect(() => {
    let raf = 0
    const draw = (now: number) => {
      raf = requestAnimationFrame(draw)
      const cv = ref.current
      if (!cv) return
      const box = cv.parentElement!.getBoundingClientRect()
      const ratio = window.devicePixelRatio || 1
      const W = Math.max(10, Math.round(box.width * ratio))
      const H = Math.max(10, Math.round(box.height * ratio))
      if (cv.width !== W || cv.height !== H) {
        cv.width = W
        cv.height = H
      }
      const s = st.current
      const dt = Math.min(0.25, (now - (s.last || now)) / 1000)
      s.last = now
      const lv = engine.levels()
      const playing = getPlayhead().playing
      const input = [playing ? lv.l : -100, playing ? lv.r : -100]
      for (let i = 0; i < 2; i++) {
        // up at once, down at a steady pace (so the eye can follow it)
        s.show[i] = Math.max(input[i], s.show[i] - 36 * dt)
        if (input[i] >= s.hold[i]) {
          s.hold[i] = input[i]
          s.holdAt[i] = now
        } else if (now - s.holdAt[i] > 1400) s.hold[i] -= 30 * dt
        if (input[i] >= 0) s.over[i] = true
      }
      const c = cv.getContext('2d')!
      c.setTransform(ratio, 0, 0, ratio, 0, 0)
      const w = box.width
      const h = box.height
      c.clearRect(0, 0, w, h)
      const top = 16
      const barH = h - top - 8
      const barW = 9
      const x0 = 5
      for (let i = 0; i < 2; i++) {
        const x = x0 + i * (barW + 2)
        c.fillStyle = '#0b0f15'
        c.fillRect(x, top, barW, barH)
        const y = yOf(s.show[i], top, barH)
        if (s.show[i] > FLOOR) {
          const g = c.createLinearGradient(0, top, 0, top + barH)
          g.addColorStop(0, '#e5484d')
          g.addColorStop(yOf(-6, 0, 1), '#e8c14a')
          g.addColorStop(yOf(-18, 0, 1), '#4cc38a')
          g.addColorStop(1, '#2d8f63')
          c.fillStyle = g
          c.fillRect(x, y, barW, top + barH - y)
        }
        if (s.hold[i] > FLOOR) {
          c.fillStyle = s.hold[i] >= -1 ? '#ff6b6b' : '#fff'
          c.fillRect(x, Math.round(yOf(s.hold[i], top, barH)), barW, 1.5)
        }
        // the "went over" lamp
        c.fillStyle = s.over[i] ? '#ff3b3b' : '#2f3a4c'
        c.fillRect(x, 5, barW, 6)
      }
      c.font = '9px Consolas, monospace'
      c.textBaseline = 'middle'
      for (const m of MARKS) {
        const y = Math.round(yOf(m, top, barH)) + 0.5
        c.fillStyle = '#44546c'
        c.fillRect(x0 + 2 * barW + 4, y, 3, 1)
        c.fillStyle = '#98a7ba'
        c.fillText(String(m), x0 + 2 * barW + 9, y)
      }
    }
    raf = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(raf)
  }, [])

  return (
    <div
      className="meters"
      title="Sound level while playing, left and right, in dB below the ceiling (0). Speech usually sits around -12 to -6. A red lamp on top means it went over the ceiling and would distort: lower the volume. Click to clear the lamps."
      onClick={() => {
        st.current.over = [false, false]
        st.current.hold = [-100, -100]
      }}
    >
      <canvas ref={ref} />
    </div>
  )
}
